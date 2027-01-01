/**
 * Helpers de audio y tiempo para grabaciones que corren en la renderer y en main (sin Node).
 * Trozos de transcripción, WAV 16 kHz mono y marcas de tiempo.
 */

export const TROZO_TRANSCRIPCION_SEG = 600
export const RATE_TRANSCRIPCION = 16000

/** Parte una duración en tramos de hasta trozoSec segundos (offset y duración en segundos). */
export function planTrozos(duracionSec: number, trozoSec = TROZO_TRANSCRIPCION_SEG): Array<{ offset: number; duracion: number }> {
  const total = Number(duracionSec)
  if (!Number.isFinite(total) || total <= 0) return []
  const paso = Math.max(1, Math.floor(trozoSec))
  const out: Array<{ offset: number; duracion: number }> = []
  for (let off = 0; off < total; off += paso) {
    out.push({ offset: off, duracion: Math.min(paso, total - off) })
  }
  return out
}

/** Suma dos pistas mono (la más corta cuenta como silencio al final) y recorta a [-1, 1]. */
export function mezclarMuestras(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(Math.max(a.length, b.length))
  for (let i = 0; i < out.length; i++) {
    const v = (a[i] ?? 0) + (b[i] ?? 0)
    out[i] = v > 1 ? 1 : v < -1 ? -1 : v
  }
  return out
}

/** WAV PCM 16 bits mono. Muestras en [-1, 1]. Devuelve los bytes exactos. */
export function codificarWav16(muestras: Float32Array, rate = RATE_TRANSCRIPCION): Uint8Array {
  const n = muestras.length
  const buf = new ArrayBuffer(44 + n * 2)
  const v = new DataView(buf)
  const ascii = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i))
  }
  ascii(0, 'RIFF')
  v.setUint32(4, 36 + n * 2, true)
  ascii(8, 'WAVE')
  ascii(12, 'fmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, rate, true)
  v.setUint32(28, rate * 2, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  ascii(36, 'data')
  v.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) {
    const x = Math.max(-1, Math.min(1, Number(muestras[i]) || 0))
    v.setInt16(44 + i * 2, Math.round(x < 0 ? x * 0x8000 : x * 0x7fff), true)
  }
  return new Uint8Array(buf)
}

/** Marca de tiempo mm:ss, o h:mm:ss desde una hora. */
export function marcaSeg(seg: number): string {
  const s = Math.max(0, Math.floor(Number(seg) || 0))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`
}
