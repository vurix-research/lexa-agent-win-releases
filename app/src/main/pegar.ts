/**
 * Pegar en la ventana activa: clipboard + Ctrl+V + restaurar clipboard.
 * En stub (Linux) solo escribe el clipboard (útil para smoke).
 */
import { clipboard } from 'electron'
import type { Teclado } from './teclas.js'

export type PegarResultado = {
  ok: boolean
  tap: boolean
  restaurado: boolean
}

/** Solo al portapapeles, sin Ctrl+V: para cuando no se sabe en qué ventana se está. */
export async function copiarSinPegar(texto: string): Promise<void> {
  const t = String(texto ?? '')
  if (t) await clipboard.writeText(t)
}

/**
 * Espera antes de devolver el portapapeles: SendInput vuelve enseguida y la app destino (Notepad de Win11,
 * apps lentas o una PC cargada) lee el portapapeles después. Con 120 ms Notepad pegaba vacío en la VM del CI.
 */
const RESTAURAR_MS = 800

export async function pegarTexto(texto: string, teclado: Teclado): Promise<PegarResultado> {
  const t = String(texto ?? '')
  if (!t) return { ok: false, tap: false, restaurado: false }

  let previo = ''
  try {
    previo = await clipboard.readText()
  } catch {
    previo = ''
  }

  await clipboard.writeText(t)
  const tap = await teclado.keyTapCtrlV()

  // Restaurar el portapapeles original tras un breve delay (SendInput async).
  const restaurado = await new Promise<boolean>((resolve) => {
    setTimeout(async () => {
      try {
        await clipboard.writeText(previo)
        resolve(true)
      } catch {
        resolve(false)
      }
    }, tap ? RESTAURAR_MS : 0)
  })

  return { ok: true, tap, restaurado }
}
