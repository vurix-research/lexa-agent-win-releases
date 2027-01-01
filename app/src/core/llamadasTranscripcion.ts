/**
 * Transcripción de grabaciones con marcas de tiempo (Groq Whisper, verbose_json).
 * Reusa la URL y el modelo de transcribir.ts. Audio largo: la renderer lo parte en trozos
 * WAV 16 kHz mono (codificarWav16) y llama a esto una vez por trozo con su offset.
 */
import { GROQ_MODELO_DEFAULT, urlTranscripcionGroq, type Segmento } from './transcribir.js'

export { codificarWav16 } from './llamadasAudio.js'

/** Límite de subida de Groq por pedido (25 MB en el plan gratis). Con margen. */
export const LIMITE_SUBIDA_BYTES = 24 * 1024 * 1024

export function necesitaTrozos(bytes: number): boolean {
  return Number(bytes) > LIMITE_SUBIDA_BYTES
}

/** Segmentos de una respuesta verbose_json, con el tiempo sumado al offset del trozo. */
export function segmentosDeVerbose(data: unknown, offset = 0): Segmento[] {
  const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
  const base = Number(offset) || 0
  const lista = Array.isArray(d.segments) ? (d.segments as Array<Record<string, unknown>>) : []
  if (lista.length) {
    return lista
      .map((s) => ({
        t: base + (Number(s.start) || 0),
        quien: '',
        texto: String(s.text ?? '').split(/\s+/).filter(Boolean).join(' '),
      }))
      .filter((s) => s.texto)
  }
  const texto = String(d.text ?? '').split(/\s+/).filter(Boolean).join(' ')
  return texto ? [{ t: base, quien: '', texto }] : []
}

export type TranscribirTrozoOpts = {
  apiKey: string
  audio: Buffer | Uint8Array
  filename: string
  mime?: string | undefined
  offset?: number
  language?: string | null
  modelo?: string
  fetchImpl?: typeof fetch
}

export async function transcribirTrozoGroq(opts: TranscribirTrozoOpts): Promise<Segmento[]> {
  const key = (opts.apiKey || '').trim()
  if (!key) throw new Error('Falta la clave de Groq. Ponela en Ajustes → Conexiones.')
  const bytes = opts.audio
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  const form = new FormData()
  form.append('file', new Blob([ab], { type: opts.mime || 'audio/webm' }), opts.filename)
  form.append('model', opts.modelo || GROQ_MODELO_DEFAULT)
  form.append('response_format', 'verbose_json')
  if (opts.language && opts.language !== 'auto') form.append('language', opts.language)

  const fetchFn = opts.fetchImpl || fetch
  const resp = await fetchFn(urlTranscripcionGroq(), {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}` },
    body: form,
  })
  const text = await resp.text()
  if (!resp.ok) {
    throw new Error(`Groq devolvió un error (${resp.status}).${text ? ` ${text.slice(0, 160)}` : ''}`)
  }
  let data: unknown = {}
  try {
    data = JSON.parse(text)
  } catch {
    data = {}
  }
  return segmentosDeVerbose(data, opts.offset ?? 0)
}

/** Une segmentos de varios trozos, en orden de tiempo. */
export function unirSegmentos(partes: Segmento[][]): Segmento[] {
  return partes.flat().sort((a, b) => a.t - b.t)
}
