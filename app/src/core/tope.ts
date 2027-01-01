/**
 * Tope mensual de gasto: se mira antes de cada pedido pago (IA, oído y voz) y falla cerrado.
 * Si no se puede medir lo gastado, lo pago no sale. Lo gratis (órdenes locales, Ollama, voz de Windows) no pasa por acá.
 * Puerto de lexa_bot.gasto.cabe_llamada (Linux).
 */
import { promises as fs } from 'node:fs'

export const USD_OIDO_HORA = { groq: 0.04, openai: 0.27, eleven: 0.22 } as const
export const USD_VOZ_MILLON = { xai: 15, eleven: 40 } as const
/** Groq cobra como mínimo 10 s por pedido. */
export const GROQ_MINIMO_S = 10

export type MotorOido = keyof typeof USD_OIDO_HORA
export type ServicioVoz = keyof typeof USD_VOZ_MILLON

export function usdOido(motor: MotorOido, segundos: number): number {
  const s = Math.max(0, Number(segundos) || 0)
  return ((motor === 'groq' ? Math.max(s, GROQ_MINIMO_S) : s) / 3600) * USD_OIDO_HORA[motor]
}

export function usdVoz(servicio: ServicioVoz, texto: string): number {
  return (Array.from(texto || '').length / 1_000_000) * USD_VOZ_MILLON[servicio]
}

/** USD gastados en el mes. Sin archivo todavía: 0. Si el archivo está y no se puede leer: lanza. */
export async function gastoMesEstricto(usoPath: string, ahora: Date = new Date()): Promise<number> {
  let texto = ''
  try {
    texto = await fs.readFile(usoPath, 'utf8')
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return 0
    throw e
  }
  const mes = ahora.toISOString().slice(0, 7)
  let total = 0
  for (const linea of texto.split('\n')) {
    let d: { ts?: unknown; fecha?: unknown; usd?: unknown }
    try {
      d = JSON.parse(linea) as typeof d
    } catch {
      continue // una línea cortada no invalida el resto
    }
    if (!d || !String(d.ts || d.fecha || '').startsWith(mes)) continue
    const usd = Number(d.usd ?? 0)
    if (Number.isFinite(usd) && usd > 0) total += usd
  }
  return total
}

/** ¿Entra en el tope un pedido que cuesta `usd`? Sin poder medir o sin tope válido: no. */
export async function cabeEnTope(usoPath: string, topeUsd: number, usd = 0, ahora: Date = new Date()): Promise<boolean> {
  try {
    const gastado = await gastoMesEstricto(usoPath, ahora)
    return gastado < topeUsd && gastado + usd <= topeUsd
  } catch {
    return false
  }
}
