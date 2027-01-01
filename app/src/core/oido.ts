/**
 * Oído: quién pasa la voz a texto (Groq, OpenAI o ElevenLabs). Se elige en Ajustes › Conexiones.
 * Si el elegido falla no se manda el audio a otro: se avisa. Puro, sin Electron.
 */
import { transcribirGroq } from './transcribir.js'
import type { MotorOido } from './tope.js'

export const URL_OIDO = {
  openai: 'https://api.openai.com/v1/audio/transcriptions',
  eleven: 'https://api.elevenlabs.io/v1/speech-to-text',
} as const

export const MODELO_OIDO = { openai: 'gpt-transcribe', eleven: 'scribe_v2' } as const

export function esMotorOido(x: unknown): x is MotorOido {
  return x === 'groq' || x === 'openai' || x === 'eleven'
}

export async function transcribirCon(
  motor: MotorOido,
  opts: { apiKey: string; audio: Buffer | Uint8Array; filename: string; mime?: string; fetchImpl?: typeof fetch },
): Promise<string> {
  if (motor === 'groq') {
    return transcribirGroq({ apiKey: opts.apiKey, audio: opts.audio, filename: opts.filename, ...(opts.fetchImpl ? { fetchImpl: opts.fetchImpl } : {}) })
  }
  const form = new FormData()
  form.append(motor === 'eleven' ? 'model_id' : 'model', MODELO_OIDO[motor])
  if (motor === 'eleven') form.append('tag_audio_events', 'false')
  else form.append('response_format', 'json')
  form.append('file', new Blob([new Uint8Array(opts.audio)], { type: opts.mime || 'audio/webm' }), opts.filename)
  const cab: Record<string, string> = motor === 'eleven' ? { 'xi-api-key': opts.apiKey } : { Authorization: `Bearer ${opts.apiKey}` }
  const r = await (opts.fetchImpl ?? fetch)(URL_OIDO[motor], { method: 'POST', headers: cab, body: form, signal: AbortSignal.timeout(30_000) })
  if (!r.ok) throw new Error(`${motor === 'eleven' ? 'ElevenLabs' : 'OpenAI'} devolvió un error (${r.status}).`)
  const d = (await r.json()) as { text?: unknown }
  return String(d.text ?? '').split(/\s+/).filter(Boolean).join(' ')
}
