/**
 * Voz hablada de Lexa en Windows: SAPI (System.Speech) vía powershell.exe, sin instalar nada.
 * Una sola locución a la vez: hablar nuevo corta lo anterior; Esc, una orden nueva y salir de la app la cortan.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import path from 'node:path'
import {
  argsListarVoces,
  argsHablar,
  elegirVoz,
  parsearVoces,
  payloadVoz,
  truncarVoz,
  type VozInstalada,
} from '../core/voz.js'
import { idiomaDeFrase } from '../core/idioma.js'
import { audioEve } from './vozEve.js'

type Registro = (nivel: string, msg: string) => void

let actual: ChildProcess | null = null
let turno = 0
let vocesCache: Promise<VozInstalada[]> | null = null

function powershell(): string {
  const raiz = process.env.SystemRoot || process.env.windir || 'C:\\Windows'
  return path.join(raiz, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
}

/** Corta la locución en curso (Esc, orden nueva, salir de la app). */
export function detenerVoz(): void {
  const p = actual
  actual = null
  if (!p) return
  try {
    p.kill()
  } catch {
    /* ya terminó */
  }
}

function correr(args: string[], entrada: string | null, timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const hijo = spawn(powershell(), args, { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] })
    let salida = ''
    const reloj = setTimeout(() => {
      hijo.kill()
      reject(new Error('timeout'))
    }, timeoutMs)
    hijo.stdout.setEncoding('utf8')
    hijo.stdout.on('data', (d: string) => {
      salida += d
    })
    hijo.on('error', (err) => {
      clearTimeout(reloj)
      reject(err)
    })
    hijo.on('close', (code) => {
      clearTimeout(reloj)
      if (code === 0) resolve(salida)
      else reject(new Error(`código ${code}`))
    })
    hijo.stdin.end(entrada ?? '')
  })
}

/** Voces instaladas, listadas una vez por sesión. Si falla, ninguna (voz por defecto). */
function voces(registro?: Registro): Promise<VozInstalada[]> {
  if (!vocesCache) {
    vocesCache = correr(argsListarVoces(), null, 15_000)
      .then(parsearVoces)
      .catch((err) => {
        registro?.('warn', `voz: no pude listar voces (${String(err instanceof Error ? err.message : err)})`)
        return []
      })
  }
  return vocesCache
}

const SCRIPT_WAV = `
$b64 = [Console]::In.ReadToEnd()
$ms = New-Object System.IO.MemoryStream(,[Convert]::FromBase64String($b64))
$p = New-Object System.Media.SoundPlayer($ms)
$p.PlaySync()
`

/** Reproduce un WAV (voz Eve) con SoundPlayer; el audio entra por stdin en base64, sin archivos. */
function reproducirWav(audio: Buffer, registro?: Registro): boolean {
  try {
    const codigo = Buffer.from(SCRIPT_WAV, 'utf16le').toString('base64')
    const hijo = spawn(powershell(), ['-NoProfile', '-NonInteractive', '-EncodedCommand', codigo], {
      windowsHide: true,
      stdio: ['pipe', 'ignore', 'pipe'],
    })
    actual = hijo
    hijo.on('error', (err) => {
      if (actual === hijo) actual = null
      registro?.('error', `voz Eve: ${err.message}`)
    })
    hijo.on('exit', () => {
      if (actual === hijo) actual = null
    })
    hijo.stdin.on('error', () => {
      /* si se cortó antes, no importa */
    })
    hijo.stdin.end(audio.toString('base64'))
    return true
  } catch (err) {
    registro?.('error', `voz Eve: ${String(err instanceof Error ? err.message : err)}`)
    return false
  }
}

/**
 * Habla `texto` recortado a `max` caracteres. Devuelve false si no hubo nada que decir
 * o si no corre en Windows. Nunca lanza: un fallo de voz no debe frenar la app.
 */
export async function hablar(texto: string, max: number, registro?: Registro): Promise<boolean> {
  if (process.platform !== 'win32') {
    registro?.('info', 'voz: omitida (solo Windows)')
    return false
  }
  const mio = ++turno
  detenerVoz()
  const limpio = truncarVoz(texto, max)
  if (!limpio) return false
  // Voz Eve (xAI) si está activa y hay clave y presupuesto; si no, la voz de Windows.
  const eve = await audioEve(limpio, registro)
  if (mio !== turno) return false
  if (eve && reproducirWav(eve, registro)) return true
  // La voz del idioma del texto: una voz en español lee mal el inglés.
  const voz = elegirVoz(await voces(registro), idiomaDeFrase(limpio))
  // Llegó otra locución mientras se listaban voces: gana la última.
  if (mio !== turno) return false
  try {
    const hijo = spawn(powershell(), argsHablar(), { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] })
    actual = hijo
    hijo.on('error', (err) => {
      if (actual === hijo) actual = null
      registro?.('error', `voz: ${err.message}`)
    })
    hijo.on('exit', () => {
      if (actual === hijo) actual = null
    })
    hijo.stdin.on('error', () => {
      /* si se cortó antes, no importa */
    })
    hijo.stdin.end(payloadVoz(limpio, voz))
    return true
  } catch (err) {
    registro?.('error', `voz: ${String(err instanceof Error ? err.message : err)}`)
    return false
  }
}
