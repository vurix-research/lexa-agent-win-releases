/**
 * Gasto de Groq (transcripción) en el mismo log mensual que Claude (uso.jsonl), para que cuente
 * para el presupuesto. Precio y segundos como Linux: USD por hora de audio (gasto.groq_usd_hora,
 * 0,04 por defecto); en dictado, los segundos salen de las palabras a 150 ppm (segundos_dictado).
 * Si el costo estimado pasa de USD 0,05, se pide confirmación antes de transcribir (como el resumen de Linux).
 */
import { estimarGroqUsd, groqUsdHora, PPM_HABLA } from './gasto.js'
import { appendJsonl } from './store.js'
import { GROQ_MODELO_DEFAULT } from './transcribir.js'

/** Umbral de confirmación de Linux (resumen.USD_AVISO). */
export const USD_AVISO_GROQ = 0.05

/** Segundos de un texto dictado (Linux: palabras / 150 ppm). */
export function segundosDeTexto(texto: string): number {
  const palabras = String(texto ?? '').split(/\s+/).filter(Boolean).length
  return (palabras / PPM_HABLA) * 60
}

/** Segundos de un WAV 16 kHz mono 16 bits (44 bytes de cabecera): lo que manda la renderer en trozos. */
export function segundosDeWav16(bytes: number): number {
  return Math.max(0, (Number(bytes) - 44) / 32000)
}

/** Costo estimado en USD para `segundos` de audio. */
export function costoGroqUsd(segundos: number, usdHora = groqUsdHora()): number {
  return estimarGroqUsd(Math.max(0, Number(segundos) || 0), usdHora)
}

/** ¿Hay que preguntar antes de gastar? Solo si pasa del umbral (no hace falta en dictados cortos). */
export function pideConfirmarGroq(usd: number): boolean {
  return usd > USD_AVISO_GROQ + 1e-12
}

/** Anota una transcripción en uso.jsonl con su costo estimado. Devuelve el USD anotado. */
export async function registrarGroq(usoPath: string, segundos: number, ahora: Date = new Date()): Promise<number> {
  const usd = costoGroqUsd(segundos)
  await appendJsonl(usoPath, {
    ts: ahora.toISOString(),
    fecha: ahora.toISOString().slice(0, 10),
    modelo: GROQ_MODELO_DEFAULT,
    proveedor: 'groq',
    segundos: Math.round(Math.max(0, segundos) * 10) / 10,
    usd,
    llamadas: 0,
    nivel: null,
  })
  return usd
}
