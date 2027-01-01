/**
 * Transcripción para Windows: Groq Whisper (MediaRecorder → webm/opus).
 * Helpers de segmentos portados de flow_lexa.transcribir.
 */
import { marcaTiempo } from './util.js'
import { baseE2E } from './e2e.js'

export const YO = 'Yo'
export const OTRA = 'Otra persona'
export const GROQ_TRANSCRIBE_URL = 'https://api.groq.com/openai/v1/audio/transcriptions'
/** Igual que GROQ_TRANSCRIBE_URL salvo en la prueba E2E (LEXA_E2E_GROQ_BASE, ver core/e2e.ts). */
export function urlTranscripcionGroq(): string {
  return baseE2E('LEXA_E2E_GROQ_BASE', 'https://api.groq.com/openai/v1') + '/audio/transcriptions'
}
export const GROQ_MODELO_DEFAULT = 'whisper-large-v3-turbo'

export type Segmento = {
  t: number
  marca?: string
  quien: string
  texto: string
}

function etiquetaQuien(v: unknown): string {
  const s = String(v ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ')
  if (!s) return OTRA
  const low = s.toLowerCase()
  if (['yo', 'vos', 'mic', 'micrófono', 'microfono'].includes(low)) return YO
  if (['otra', 'otra persona', 'monitor', 'sistema'].includes(low)) return OTRA
  return s
}

export function intercalar(segmentos: Segmento[] | null | undefined): Segmento[] {
  const clave = (s: Segmento): [number, number] => {
    let t = 0
    try {
      t = Number(s.t || 0)
      if (!Number.isFinite(t)) t = 0
    } catch {
      t = 0
    }
    const quien = s.quien === YO ? 0 : 1
    return [t, quien]
  }
  const out: Segmento[] = []
  const sorted = [...(segmentos || [])].sort((a, b) => {
    const ca = clave(a)
    const cb = clave(b)
    return ca[0] - cb[0] || ca[1] - cb[1]
  })
  for (const s of sorted) {
    const texto = String(s.texto || '')
      .split(/\s+/)
      .filter(Boolean)
      .join(' ')
    if (!texto) continue
    let t = 0
    try {
      t = Number(s.t || 0)
      if (!Number.isFinite(t)) t = 0
    } catch {
      t = 0
    }
    out.push({
      t,
      marca: marcaTiempo(t),
      quien: etiquetaQuien(s.quien),
      texto,
    })
  }
  return out
}

export function comoTexto(segmentos: Segmento[] | null | undefined): string {
  return intercalar(segmentos)
    .map((s) => `${s.marca} ${s.quien}: ${s.texto}`)
    .join('\n')
}

export function textoProgreso(d: {
  fase?: string
  hecho_min?: number
  total_min?: number
} | null): string {
  if (!d) return ''
  const fase = d.fase || ''
  const hecho = Math.trunc(d.hecho_min || 0)
  const total = Math.trunc(d.total_min || 0)
  if (fase === 'transcribiendo' && total) return `Transcribiendo ${hecho} de ${total} min`
  if (fase === 'resumiendo') return 'Lexa está resumiendo…'
  if (fase === 'transcribiendo') return 'Transcribiendo…'
  return ''
}

export type TranscribirOpts = {
  apiKey: string
  audio: Blob | ArrayBuffer | Buffer | Uint8Array
  filename?: string
  language?: string | null
  modelo?: string
  prompt?: string | null
  fetchImpl?: typeof fetch
}

export async function transcribirGroq(opts: TranscribirOpts): Promise<string> {
  const key = (opts.apiKey || '').trim()
  if (!key) throw new Error('Falta GROQ_API_KEY. Ponela en Ajustes → Conexiones.')

  const form = new FormData()
  const name = opts.filename || 'dictado.webm'
  let blob: Blob
  if (opts.audio instanceof Blob) blob = opts.audio
  else {
    const ab =
      opts.audio instanceof ArrayBuffer
        ? opts.audio.slice(0)
        : opts.audio.buffer.slice(opts.audio.byteOffset, opts.audio.byteOffset + opts.audio.byteLength)
    blob = new Blob([ab as ArrayBuffer], { type: 'audio/webm' })
  }
  form.append('file', blob, name)
  form.append('model', opts.modelo || GROQ_MODELO_DEFAULT)
  form.append('response_format', 'json')
  if (opts.language && opts.language !== 'auto') form.append('language', opts.language)
  if (opts.prompt) form.append('prompt', opts.prompt)

  const fetchFn = opts.fetchImpl || fetch
  const resp = await fetchFn(urlTranscripcionGroq(), {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}` },
    body: form,
  })
  const text = await resp.text()
  let data: Record<string, unknown> = {}
  try {
    data = JSON.parse(text) as Record<string, unknown>
  } catch {
    data = {}
  }
  if (!resp.ok) {
    throw new Error(
      `Groq devolvió un error (${resp.status}).${text ? ` ${text.slice(0, 160)}` : ''}`,
    )
  }
  return String(data.text || '')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ')
    .trim()
}

/** Limpieza opcional con Haiku (post-proceso). Se inyecta consultarTexto. */
export async function limpiarConHaiku(
  texto: string,
  consultar: (system: string, user: string) => Promise<{ texto: string }>,
): Promise<string> {
  const t = (texto || '').trim()
  if (!t) return ''
  const system =
    'Corregí solo ortografía y puntuación de un dictado en español rioplatense. ' +
    'No cambies el sentido ni agregues contenido. Devolvé solo el texto corregido.'
  const r = await consultar(system, t)
  return (r.texto || t).trim()
}
