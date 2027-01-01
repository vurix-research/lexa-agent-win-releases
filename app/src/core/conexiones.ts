/**
 * Ajustes › Conexiones: quién te escucha, quién te entiende y quién te contesta.
 * «Conectar» prueba la clave sin gastar (lista de modelos o voces) y solo si anda se guarda.
 * Puro, sin Electron (puerto de flow_lexa.claves y flow_lexa.oido de Linux).
 */
import { T } from './textos.js'
import { detectarProveedor, URL_DEFECTO_LOCAL } from '../shared/proveedores.js'
import { baseE2E } from './e2e.js'

// Sin importar llm.ts: este módulo también va al renderer y llm usa Node.
const BASE = {
  openai: 'https://api.openai.com/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai',
}

export type Rol = 'oido' | 'cerebro' | 'voz'
export type EstadoProbar = 'ok' | 'invalida' | 'saldo' | 'limite' | 'sin_red'

export const SERVICIOS: Record<Rol, readonly string[]> = {
  oido: ['groq', 'openai', 'eleven'],
  cerebro: ['gemini', 'anthropic', 'openai', 'openrouter', 'ollama', 'compatible'],
  voz: ['compu', 'xai', 'eleven'],
}

export const NOMBRE_SERVICIO: Record<string, string> = {
  groq: 'Groq',
  openai: 'ChatGPT',
  eleven: 'ElevenLabs',
  gemini: 'Gemini',
  anthropic: 'Claude',
  openrouter: 'OpenRouter',
  ollama: 'Ollama',
  compatible: 'OpenAI API',
  xai: 'xAI',
}

export function nombreServicio(rol: Rol, servicio: string): string {
  if (servicio === 'compu') return T.CON_COMPU
  // En el Oído la marca conocida es OpenAI (ChatGPT es el Cerebro).
  if (rol === 'oido' && servicio === 'openai') return 'OpenAI'
  return NOMBRE_SERVICIO[servicio] ?? servicio
}

const URL_CLAVE: Record<string, string> = {
  groq: 'https://console.groq.com/keys',
  gemini: 'https://aistudio.google.com/apikey',
  anthropic: 'https://console.anthropic.com/settings/keys',
  openai: 'https://platform.openai.com/api-keys',
  openrouter: 'https://openrouter.ai/keys',
  xai: 'https://console.x.ai',
  eleven: 'https://elevenlabs.io/app/settings/api-keys',
}

/** Página donde se crea la clave. Lista fija: el renderer solo manda un id. */
export function urlClave(servicio: string): string | null {
  return Object.prototype.hasOwnProperty.call(URL_CLAVE, servicio) ? URL_CLAVE[servicio]! : null
}

/** Texto del «?» de cada servicio. */
export function pasosClave(rol: Rol, servicio: string): string {
  const pasos: Record<string, string> = {
    groq: T.CLAVE_PASOS_GROQ,
    gemini: T.CLAVE_PASOS_GEMINI,
    anthropic: T.CLAVE_PASOS_CLAUDE,
    openai: T.CLAVE_PASOS_OPENAI,
    openrouter: T.CLAVE_PASOS_OPENROUTER,
    xai: T.CLAVE_PASOS_XAI,
    eleven: rol === 'oido' ? T.OIDO_PASOS_ELEVEN : T.CLAVE_PASOS_ELEVEN,
  }
  return pasos[servicio] ?? ''
}

/** Antes de salir a internet: lo pegado no parece una clave de ese servicio. null = se puede probar. */
export function revisarClave(servicio: string, clave: string): string | null {
  const c = String(clave || '').trim()
  if (/…|\.\.\.|•|\*{2,}/.test(c)) return T.CON_RECORTADA
  if (c.length < 8 || /\s/.test(c)) return T.CON_NO_PARECE
  const dueno = c.startsWith('gsk_') ? 'groq' : c.startsWith('xai-') ? 'xai' : detectarProveedor(c)
  // Las «sk_…» de ElevenLabs y las «sk-…» de compatibles no se confunden entre sí.
  if (dueno && dueno !== servicio && servicio !== 'compatible') {
    return T.CON_ES_DE_OTRO.replace('{nombre}', NOMBRE_SERVICIO[dueno] ?? dueno).replace(
      '{bloque}',
      dueno === 'groq' ? T.CON_GROQ : dueno === 'xai' ? T.CON_XAI : T.CON_IA,
    )
  }
  return null
}

export type ProbarOpts = { url?: string; fetchImpl?: typeof fetch; timeoutMs?: number }

function pedidoDePrueba(servicio: string, clave: string, url: string): { url: string; headers: Record<string, string> } | null {
  const bearer = (u: string) => ({ url: u, headers: clave ? { Authorization: `Bearer ${clave}` } : ({} as Record<string, string>) })
  switch (servicio) {
    case 'groq':
      return bearer(baseE2E('LEXA_E2E_GROQ_BASE', 'https://api.groq.com/openai/v1') + '/models')
    case 'xai':
      return bearer('https://api.x.ai/v1/models')
    case 'eleven':
      return { url: 'https://api.elevenlabs.io/v2/voices?page_size=1', headers: { 'xi-api-key': clave } }
    case 'anthropic':
      return { url: 'https://api.anthropic.com/v1/models', headers: { 'x-api-key': clave, 'anthropic-version': '2023-06-01' } }
    // La lista de modelos de OpenRouter la ve cualquiera: con /models hasta una clave inventada «anda».
    case 'openrouter':
      return bearer(`${BASE.openrouter}/key`)
    case 'openai':
      return bearer(`${BASE.openai}/models`)
    case 'gemini':
      return bearer(`${BASE.gemini}/models`)
    case 'ollama':
    case 'compatible': {
      const base = url.trim() || (servicio === 'ollama' ? URL_DEFECTO_LOCAL : '')
      return /^https?:\/\//i.test(base) ? bearer(`${base.replace(/\/+$/, '')}/models`) : null
    }
    default:
      return null
  }
}

/** Prueba la clave contra el servicio, sin generar nada (no gasta). */
export async function probarServicio(servicio: string, clave: string, opts: ProbarOpts = {}): Promise<EstadoProbar> {
  const p = pedidoDePrueba(servicio, clave.trim(), opts.url ?? '')
  if (!p) return 'invalida'
  try {
    const r = await (opts.fetchImpl ?? fetch)(p.url, { headers: p.headers, signal: AbortSignal.timeout(opts.timeoutMs ?? 12_000) })
    const cuerpo = (await r.text().catch(() => '')).slice(0, 600).toLowerCase()
    if (r.ok) return 'ok'
    // Una clave con permisos recortados no puede ver la lista de modelos, pero sirve para pedir.
    if (r.status === 403 && cuerpo.includes('missing scopes')) return 'ok'
    if (r.status === 402) return 'saldo'
    if (r.status === 429) return /quota|billing|balance|credit/.test(cuerpo) ? 'saldo' : 'limite'
    if (r.status >= 500) return 'sin_red'
    return 'invalida'
  } catch {
    return 'sin_red'
  }
}

/** Qué se le dice a la persona. `ok` y `saldo` guardan la clave (la clave sirve); el resto no. */
export function mensajeProbar(estado: EstadoProbar, rol: Rol, servicio: string): string {
  const n = nombreServicio(rol, servicio)
  if (servicio === 'ollama' && estado !== 'ok') return T.OLLAMA_CERRADO
  if (servicio === 'compatible' && estado === 'sin_red') return T.IA_LOCAL_CERRADA
  const texto = {
    ok: T.CON_LISTO,
    saldo: T.CON_LISTO_SALDO,
    invalida: T.CON_PROB_CLAVE,
    limite: T.CON_PROB_LIMITE,
    sin_red: T.CLAVES_SIN_RED,
  }[estado]
  return texto.replace('{nombre}', n)
}

/** Modelos instalados en Ollama, o null si no está abierto. */
export async function modelosOllama(fetchImpl: typeof fetch = fetch, base = URL_DEFECTO_LOCAL): Promise<string[] | null> {
  try {
    const r = await fetchImpl(`${base}/models`, { signal: AbortSignal.timeout(2500) })
    if (!r.ok) return null
    const d = (await r.json()) as { data?: Array<{ id?: unknown }> }
    return (d.data ?? []).map((m) => String(m?.id ?? '')).filter(Boolean)
  } catch {
    return null
  }
}
