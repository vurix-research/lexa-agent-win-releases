/**
 * Ventana activa (proceso y título) para elegir el estilo del dictado, como hyprctl en Linux.
 * En Windows se pregunta a user32 con PowerShell. El sondeo arranca al empezar a dictar, en
 * paralelo a la grabación, así no suma demora al pegar. Fuera de Windows: vacío.
 * El mismo PowerShell queda esperando: antes de pegar se le pregunta otra vez y contesta en milésimas (lo lento es
 * arrancarlo y compilar Add-Type). Si la ventana ya no es la misma, el dictado no se pega.
 */
import { spawn } from 'node:child_process'
import type { VentanaDictado } from '../core/dictadoPost.js'

const SCRIPT = `
Add-Type -TypeDefinition @"
using System; using System.Text; using System.Runtime.InteropServices;
public static class LexaVentana {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
}
"@
do {
  $h = [LexaVentana]::GetForegroundWindow()
  $procId = 0
  [void][LexaVentana]::GetWindowThreadProcessId($h, [ref]$procId)
  $sb = New-Object System.Text.StringBuilder 512
  [void][LexaVentana]::GetWindowText($h, $sb, 512)
  $p = Get-Process -Id $procId -ErrorAction SilentlyContinue
  [Console]::Out.WriteLine($p.ProcessName + [char]9 + $sb.ToString().Replace([string][char]9, ' ') + [char]9 + 'h' + $h.ToInt64())
  [Console]::Out.Flush()
} while ($null -ne [Console]::In.ReadLine())
`

const VACIA: VentanaDictado = { clase: '', titulo: '' }
/**
 * El sondeo falló o tardó de más (PowerShell compila Add-Type en frío: en una PC lenta pasa los segundos).
 * No es «no hay ventana»: se pega igual, como antes de 0.2.0, en vez de dejar el dictado solo en el portapapeles.
 */
export const DESCONOCIDA: VentanaDictado = { clase: 'desconocida', titulo: '' }
const TOPE_MS = 8000
/** Lo que se espera la segunda respuesta, justo antes de pegar. Si no llega, se pega como siempre. */
const TOPE_PEGAR_MS = 700
/** Un dictado no dura más que esto: después el proceso se cierra solo. */
const VIDA_MS = 15 * 60_000

let pendiente: Promise<VentanaDictado> | null = null
/** Captura de la sesión de dictado en curso (la misma que consume ventanaDelDictado). */
let deSesion: Promise<VentanaDictado> | null = null

/** Interpreta la salida «proceso<TAB>título<TAB>h123» (el último es la ventana). Vacío si no hay nada útil. */
export function parsearVentana(salida: string): VentanaDictado {
  const linea = (salida || '').split(/\r?\n/).find((l) => l.trim()) || ''
  const i = linea.indexOf('\t')
  if (i < 0) return VACIA
  const clase = linea.slice(0, i).trim().toLowerCase()
  const resto = linea.slice(i + 1)
  const m = /\t(h-?\d+)\s*$/.exec(resto)
  const titulo = (m ? resto.slice(0, m.index) : resto).trim()
  const id = m?.[1]
  return id && id !== 'h0' ? { clase, titulo, id } : { clase, titulo }
}

/** true solo si se sabe dónde empezó el dictado y ahora hay otra ventana. Ante la duda, false (se pega). */
export function esOtraVentana(inicio: VentanaDictado, ahora: VentanaDictado): boolean {
  return Boolean(inicio.id && ahora.id && inicio.id !== ahora.id)
}

type Sonda = { primera: Promise<VentanaDictado>; otraVez: () => Promise<VentanaDictado>; cerrar: () => void }
let sonda: Sonda | null = null

function abrirSonda(): Sonda {
  const codigo = Buffer.from(SCRIPT, 'utf16le').toString('base64')
  const hijo = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', codigo], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
  })
  let cola = ''
  const listas: string[] = []
  let espera: ((v: VentanaDictado) => void) | null = null
  let viva = true
  const entregar = (v: VentanaDictado) => {
    const f = espera
    espera = null
    f?.(v)
  }
  const morir = () => {
    viva = false
    entregar(DESCONOCIDA)
  }
  hijo.on('error', morir)
  hijo.on('exit', morir)
  hijo.stdin.on('error', () => undefined)
  hijo.stdout.on('data', (d: Buffer) => {
    cola += d.toString()
    const partes = cola.split(/\r?\n/)
    cola = partes.pop() ?? ''
    for (const l of partes) {
      if (espera) entregar(parsearVentana(l))
      else listas.push(l)
    }
  })
  const leer = (tope: number) =>
    new Promise<VentanaDictado>((resolve) => {
      const lista = listas.shift()
      if (lista !== undefined) return resolve(parsearVentana(lista))
      if (!viva) return resolve(DESCONOCIDA)
      const reloj = setTimeout(() => {
        espera = null
        resolve(DESCONOCIDA)
      }, tope)
      espera = (v) => {
        clearTimeout(reloj)
        resolve(v)
      }
    })
  const vida = setTimeout(() => hijo.kill(), VIDA_MS)
  vida.unref()
  const primera = leer(TOPE_MS)
  return {
    primera,
    otraVez: async () => {
      await primera
      if (!viva) return DESCONOCIDA
      hijo.stdin.write('\n')
      return leer(TOPE_PEGAR_MS)
    },
    cerrar: () => {
      clearTimeout(vida)
      hijo.kill()
    },
  }
}

/** Cierra el sondeo del dictado que terminó. */
export function cerrarCapturaVentana(): void {
  sonda?.cerrar()
  sonda = null
}

/** Justo antes de pegar: ¿sigue en la ventana donde empezó a dictar? */
export async function cambioDeVentana(): Promise<boolean> {
  const s = sonda
  if (!s) return false
  return esOtraVentana(await s.primera, await s.otraVez())
}

/** Una sola pregunta, sin dejar el proceso abierto. */
async function sondear(): Promise<VentanaDictado> {
  if (process.platform !== 'win32') return VACIA
  const s = abrirSonda()
  const v = await s.primera
  s.cerrar()
  return v
}

/** Llamar al empezar a dictar: el sondeo corre mientras se graba. */
export function iniciarCapturaVentana(): void {
  cerrarCapturaVentana()
  if (process.platform === 'win32') {
    sonda = abrirSonda()
    pendiente = sonda.primera
  } else pendiente = Promise.resolve(VACIA)
  deSesion = pendiente
}

/** Ventana con la que se empezó a dictar (no consume la captura). */
export function ventanaDeSesionDictado(): Promise<VentanaDictado> {
  return deSesion ?? sondear()
}

/** Ventana capturada al empezar (o una nueva si no hubo captura). */
export async function ventanaDelDictado(): Promise<VentanaDictado> {
  const p = pendiente ?? sondear()
  pendiente = null
  return p
}
