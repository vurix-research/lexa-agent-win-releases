/** Modo charla: historial local + mensajes para Haiku/Sonnet. */
import { leerJson, escribirJson } from './store.js'

export type MensajeCharla = {
  role: 'user' | 'assistant' | 'system'
  content: string
  fecha: string
}

export type CharlaStore = {
  activo: boolean
  mensajes: MensajeCharla[]
  modelo: 'haiku' | 'sonnet'
}

const VACIO: CharlaStore = { activo: false, mensajes: [], modelo: 'haiku' }

export const SYSTEM_CHARLA =
  'Sos Lexa, asistente de voz en español rioplatense. Respondé breve, claro y de vos. ' +
  'No inventes datos de agenda ni tareas. No uses la palabra Copilot. ' +
  'Si pedís buscar en la web, nunca incluyas mails, claves ni datos personales. ' +
  'Contestá siempre en el idioma en que te habla la persona.'

export async function cargar(path: string): Promise<CharlaStore> {
  const raw = await leerJson<Partial<CharlaStore>>(path, VACIO)
  return {
    activo: Boolean(raw.activo),
    mensajes: Array.isArray(raw.mensajes) ? raw.mensajes : [],
    modelo: raw.modelo === 'sonnet' ? 'sonnet' : 'haiku',
  }
}

export async function setActivo(path: string, activo: boolean): Promise<CharlaStore> {
  const s = await cargar(path)
  s.activo = activo
  await escribirJson(path, s)
  return s
}

export async function appendMensaje(
  path: string,
  role: MensajeCharla['role'],
  content: string,
  ahora: Date = new Date(),
): Promise<CharlaStore> {
  const s = await cargar(path)
  s.mensajes.push({
    role,
    content: String(content || '').trim(),
    fecha: ahora.toISOString(),
  })
  // Tope de contexto local
  if (s.mensajes.length > 40) s.mensajes = s.mensajes.slice(-40)
  await escribirJson(path, s)
  return s
}

export async function listar(path: string): Promise<MensajeCharla[]> {
  return (await cargar(path)).mensajes
}

export async function limpiar(path: string): Promise<void> {
  const s = await cargar(path)
  s.mensajes = []
  await escribirJson(path, s)
}

export function armarMensajesParaLlm(
  historial: MensajeCharla[],
  userText: string,
): Array<{ role: 'user' | 'assistant'; content: string }> {
  const out: Array<{ role: 'user' | 'assistant'; content: string }> = []
  for (const m of historial.slice(-12)) {
    if (m.role === 'system') continue
    if (!m.content) continue
    out.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content })
  }
  out.push({ role: 'user', content: userText })
  return out
}
