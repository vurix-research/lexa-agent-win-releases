/**
 * Voz premium xAI «Eve» (puerto de voice/bin/voz_xai.py, Linux 1.5.0). Opcional: si falta la clave,
 * está apagada o se agotó el presupuesto mensual, se usa la voz de Windows. Puro, sin Electron.
 */

export const URL_TTS_XAI = 'https://api.x.ai/v1/tts'
export const VOZ_EVE_ID = 'eve'
// xAI Text to Speech: USD 15 per 1M characters (docs.x.ai/developers/pricing, checked 2026-12-14).
export const USD_TTS_XAI_POR_MILLON = 15
export const TASA_EVE = 24000

export type DecisionEve = 'usar' | 'apagada' | 'sin_clave' | 'tope'

export function cuerpoEve(texto: string, tasa = TASA_EVE): Record<string, unknown> {
  return {
    text: texto,
    voice_id: VOZ_EVE_ID,
    language: 'auto',
    output_format: { codec: 'wav', sample_rate: tasa },
  }
}

/** Costo estimado de leer este texto. */
export function usdEve(texto: string): number {
  const chars = Array.from(texto || '').length
  return Math.round((chars / 1_000_000) * USD_TTS_XAI_POR_MILLON * 1e8) / 1e8
}

export function decidirEve(o: {
  activa: boolean
  clave: string
  gastadoMes: number
  presupuestoUsd: number
  /** Lo que costaría este pedido: tampoco puede pasar del tope. */
  usd?: number
}): DecisionEve {
  if (!o.activa) return 'apagada'
  if (!o.clave.trim()) return 'sin_clave'
  if (!(o.gastadoMes < o.presupuestoUsd && o.gastadoMes + (o.usd ?? 0) <= o.presupuestoUsd)) return 'tope'
  return 'usar'
}

/** WAV de Eve, o null si no respondió bien. No loguea el texto ni la clave. */
export async function pedirEve(
  texto: string,
  clave: string,
  fetchFn: typeof fetch = fetch,
  timeoutMs = 20_000,
): Promise<Buffer | null> {
  if (!texto.trim() || !clave.trim()) return null
  try {
    const r = await fetchFn(URL_TTS_XAI, {
      method: 'POST',
      headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpoEve(texto)),
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!r.ok) return null
    const buf = Buffer.from(await r.arrayBuffer())
    if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF') return null
    return buf
  } catch {
    return null
  }
}
