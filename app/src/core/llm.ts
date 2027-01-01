/**
 * Cliente de IA. Puerto de voz_llm.py (sin SDK). Un proveedor por vez, elegido por quien usa la app:
 * Anthropic (Claude), OpenAI (ChatGPT), Gemini, OpenRouter, Ollama local y compatible con OpenAI.
 * Por dentro todo va en formato Anthropic Messages; los proveedores OpenAI-compatibles se traducen
 * en el borde (aOpenAI / respuestaDesdeOpenAI), igual que en Linux.
 * El fetch corre solo en el proceso main; el renderer no llama a internet.
 */
import { appendJsonl, leerJson, escribirJson } from './store.js'
import precioTabla from './precios.json'
import { cabeEnTope } from './tope.js'
import { presupuestoMes } from './gasto.js'
import { CLAVE_OPCIONAL, esProveedorIA, detectarProveedor, PROVEEDORES_IA, type ProveedorIA } from '../shared/proveedores.js'

export { CLAVE_OPCIONAL, esProveedorIA, detectarProveedor, PROVEEDORES_IA, type ProveedorIA }

export type ProveedorOpenAI = Exclude<ProveedorIA, 'anthropic'>
/** rapido = frases/redacción; charla = charla y lo difícil; vision = imágenes (como voz_llm). */
export type Clase = 'rapido' | 'charla' | 'vision'

export const API_URL = 'https://api.anthropic.com/v1/messages'
export const ANTHROPIC_VERSION = '2023-06-01'
export const MODELO_HAIKU_DEFAULT = 'claude-haiku-5-5'
export const MODELO_SONNET_DEFAULT = 'claude-sonnet-5-5'
export const WEB_SEARCH_TYPE = 'web_search_20250305'
export const WEB_SEARCH_NAME = 'web_search'
export const WEB_MAX_USES_DEFAULT = 3
export const PAUSE_TURN_MAX = 3

// ── Proveedores de IA (mismos ids y orden que voz_llm.PROVEEDORES) ───────────
export const MODELOS_PROVEEDOR: Record<ProveedorOpenAI, { rapido: string; charla: string }> = {
  openai: { rapido: 'gpt-5-mini', charla: 'gpt-5' },
  gemini: { rapido: 'gemini-flash-latest', charla: 'gemini-pro-latest' },
  openrouter: { rapido: 'openai/gpt-5-mini', charla: 'openai/gpt-5' },
  ollama: { rapido: 'llama3.2', charla: 'llama3.2' },
  compatible: { rapido: 'gpt-5-mini', charla: 'gpt-5' },
}
export const URL_BASE_PROVEEDOR: Record<ProveedorOpenAI, string> = {
  openai: 'https://api.openai.com/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai',
  openrouter: 'https://openrouter.ai/api/v1',
  ollama: 'http://localhost:11434/v1',
  compatible: '',
}
export const SIN_CLAVE = 'sin-clave'

export const MSG_FALTA_KEY =
  'No hay proveedor de IA configurado. Elegí uno en Ajustes → Conexiones ' +
  '(sugerido: Google Gemini, tiene nivel gratis; también Claude, OpenAI, OpenRouter u Ollama). ' +
  'Los comandos locales siguen funcionando.'
export const MSG_TOPE = 'Llegué al presupuesto mensual de la API.'
export const MSG_PRIVACIDAD =
  'Eso parece tener datos personales (mail, clave o número largo). ' +
  'No lo mando a la búsqueda web; reformulá sin esos datos.'

export const PROMPT_PRIVACIDAD_WEB =
  'PRIVACIDAD WEB (obligatorio): NUNCA uses la búsqueda web con datos de ' +
  'calendario, mails, tareas, gastos, notas ni contactos. Nunca pegues emails, ' +
  'claves, tokens ni números largos en la query. Las herramientas locales de ' +
  'agenda/tareas/gasto NO se usan para armar búsquedas. Si el usuario pide ' +
  'buscar algo personal, negáte y pedí que reformule sin datos sensibles.'

const RE_EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/
const RE_CLAVE =
  /(?:sk-ant-|sk-|AIza|ghp_|xox[baprs]-|Bearer\s+[A-Za-z0-9\-._~+/]+=*)\S*/i
const RE_NUM_LARGO = /\b\d{10,}\b/

export class FaltaKey extends Error {
  constructor(message = MSG_FALTA_KEY) {
    super(message)
    this.name = 'FaltaKey'
  }
}

export class ErrorRed extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ErrorRed'
  }
}

export class ErrorAPI extends Error {
  /** Código HTTP si la API respondió con error (401/403 = clave inválida). */
  readonly status: number | undefined
  constructor(message: string, status?: number) {
    super(message)
    this.name = 'ErrorAPI'
    this.status = status
  }
}

export type EnvMap = Record<string, string>

export function parseEnvFile(texto: string): EnvMap {
  const out: EnvMap = {}
  for (const line of texto.split(/\r?\n/)) {
    const s = line.trim()
    if (!s || s.startsWith('#') || !s.includes('=')) continue
    const i = s.indexOf('=')
    const k = s.slice(0, i).trim()
    let v = s.slice(i + 1).trim()
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1)
    }
    if (k) out[k] = v
  }
  return out
}

export function fusionarEnv(fileEnv: EnvMap, processEnv: NodeJS.ProcessEnv = process.env): EnvMap {
  const merged: EnvMap = { ...fileEnv }
  for (const [k, v] of Object.entries(processEnv)) {
    if (v == null) continue
    if (k.startsWith('LEXA_') || k.startsWith('VOZ_LLM_')) merged[k] = v
  }
  return merged
}

export type ConfigIA = {
  proveedor: ProveedorIA | ''
  key: string
  modelo: string
  url: string
}

/**
 * Proveedor activo (misma regla que voz_llm.config_ia). Sin nada: proveedor ''.
 * LEXA_ANTHROPIC_KEY sola (config vieja) = Claude.
 */
export function configIa(env: EnvMap): ConfigIA {
  let prov = (env.LEXA_IA_PROVEEDOR || '').trim().toLowerCase()
  let key = (env.LEXA_IA_KEY || '').trim()
  if (!esProveedorIA(prov)) prov = key ? detectarProveedor(key) : ''
  const legado = (env.LEXA_ANTHROPIC_KEY || '').trim()
  if (!prov && key) prov = 'anthropic'
  if (!prov && legado) prov = 'anthropic'
  if (prov === 'anthropic' && !key) key = legado
  return {
    proveedor: prov as ProveedorIA | '',
    key,
    modelo: (env.LEXA_IA_MODELO || '').trim(),
    url: (env.LEXA_IA_URL || '').trim(),
  }
}

/** Clave suelta (compat): la del proveedor activo, o la de Anthropic si es lo que hay. */
export function leerKey(env: EnvMap): string {
  return configIa(env).key
}

/** ¿Hay con qué llamar? Proveedor elegido + clave (o un proveedor local que no pide clave). */
export function iaLista(cfg: ConfigIA): boolean {
  if (!cfg.proveedor) return false
  return Boolean(cfg.key) || (CLAVE_OPCIONAL as readonly string[]).includes(cfg.proveedor)
}

/** Opciones de consultar/consultarTexto para la IA configurada. */
export function iaOpciones(cfg: ConfigIA): { key: string; ia: ConfigIA } {
  return { key: cfg.key, ia: cfg }
}

/** Modelo de un proveedor no-Claude: el elegido en Avanzado o el sugerido por clase. null si es Claude. */
export function modeloOtro(cfg: ConfigIA, clase: Clase): string | null {
  if (!cfg.proveedor || cfg.proveedor === 'anthropic') return null
  const tabla = MODELOS_PROVEEDOR[cfg.proveedor as ProveedorOpenAI]
  return cfg.modelo || (clase === 'rapido' ? tabla.rapido : tabla.charla)
}

export function modeloRapido(env: EnvMap = fusionarEnv({})): string {
  return (
    env.VOZ_LLM_MODELO ||
    env.VOZ_LLM_MODELO_HAIKU ||
    env.LEXA_BOT_MODELO_HAIKU ||
    MODELO_HAIKU_DEFAULT
  ).trim() || MODELO_HAIKU_DEFAULT
}

/** Charla con Lexa: Sonnet por defecto (VOZ_LLM_MODELO_CHARLA lo cambia). */
export function modeloCharla(env: EnvMap = fusionarEnv({})): string {
  return (env.VOZ_LLM_MODELO_CHARLA || MODELO_SONNET_DEFAULT).trim() || MODELO_SONNET_DEFAULT
}

export function modeloVision(env: EnvMap = fusionarEnv({})): string {
  return (
    env.VOZ_LLM_MODELO_VISION ||
    env.VOZ_LLM_MODELO_SONNET ||
    env.LEXA_BOT_MODELO_SONNET ||
    MODELO_SONNET_DEFAULT
  ).trim() || MODELO_SONNET_DEFAULT
}

/** Modelo para una clase de tarea: el del proveedor elegido o, con Claude, los de siempre. */
export function modeloPara(clase: Clase, cfg?: ConfigIA | null, env: EnvMap = fusionarEnv({})): string {
  const otro = cfg ? modeloOtro(cfg, clase) : null
  if (otro) return otro
  if (clase === 'rapido') return modeloRapido(env)
  if (clase === 'charla') return modeloCharla(env)
  return modeloVision(env)
}

export function webMaxUses(env: EnvMap = fusionarEnv({})): number {
  const raw = (env.LEXA_WEB_MAX_USES || String(WEB_MAX_USES_DEFAULT)).trim()
  const n = Number.parseInt(raw, 10)
  return Number.isFinite(n) && n > 0 ? n : WEB_MAX_USES_DEFAULT
}

export function toolWebSearch(maxUses?: number | null): Record<string, unknown> {
  return {
    type: WEB_SEARCH_TYPE,
    name: WEB_SEARCH_NAME,
    max_uses: maxUses != null ? Math.trunc(maxUses) : webMaxUses(),
  }
}

export function queryParecePersonal(texto: string): boolean {
  const t = texto || ''
  return RE_EMAIL.test(t) || RE_CLAVE.test(t) || RE_NUM_LARGO.test(t)
}

export function bloquearSiPersonal(texto: string): string | null {
  return queryParecePersonal(texto) ? MSG_PRIVACIDAD : null
}

export function preguntaCompleja(texto: string): boolean {
  const t = (texto || '').trim().toLowerCase()
  if (t.split(/\s+/).filter(Boolean).length >= 18) return true
  const marcas = [
    'compar',
    'versus',
    ' vs ',
    'recomend',
    'diferencia',
    'pros y',
    'análisis',
    'analisis',
    'explicame en detalle',
    'explícame en detalle',
    'por qué conviene',
    'porque conviene',
    'ventajas y',
  ]
  return marcas.some((m) => t.includes(m))
}

export type UsoTokens = {
  input_tokens: number
  output_tokens: number
  cache_write_tokens: number
  cache_read_tokens: number
  web_search_requests: number
}

export type ConsultarResultado = {
  texto: string
  uso: UsoTokens
  modelo: string
  proveedor: ProveedorIA
  fuentes: Array<{ url: string; title: string }>
  web_search_requests: number
  raw: Record<string, unknown>
}

export type PrecioModelo = {
  input_per_mtok?: number | null
  output_per_mtok?: number | null
  cache_write_5m_per_mtok?: number | null
  cache_read_per_mtok?: number | null
}

export type Precios = {
  modelos: Record<string, PrecioModelo>
  web_search_usd_cada?: number
  web_search_usd_per_1000?: number
}

/** Tabla de precios de la app (precios.json, mismo archivo de precios que Linux). */
export const PRECIOS: Precios = precioTabla as Precios

/** Precio del modelo más caro (input+output) de la tabla: lo que se cobra a un modelo sin precio (como Linux). */
export function modeloMasCaro(precios: Precios): PrecioModelo | null {
  let mejor: PrecioModelo | null = null
  let mejorSuma = -1
  for (const m of Object.values(precios.modelos)) {
    if (m.input_per_mtok == null || m.output_per_mtok == null) continue
    const suma = Number(m.input_per_mtok) + Number(m.output_per_mtok)
    if (suma > mejorSuma) {
      mejorSuma = suma
      mejor = m
    }
  }
  return mejor
}

export function calcularUsd(
  modelo: string,
  uso: UsoTokens,
  precios: Precios,
  opts: { estimarSiFalta?: boolean } = {},
): number | null {
  let m: PrecioModelo | null = precios.modelos[modelo] || null
  if (!m || m.input_per_mtok == null || m.output_per_mtok == null) {
    m = opts.estimarSiFalta ? modeloMasCaro(precios) : null
  }
  if (!m || m.input_per_mtok == null || m.output_per_mtok == null) return null
  let usd = 0
  usd += (Math.max(0, uso.input_tokens) / 1_000_000) * Number(m.input_per_mtok)
  usd += (Math.max(0, uso.output_tokens) / 1_000_000) * Number(m.output_per_mtok)
  if (m.cache_write_5m_per_mtok != null) {
    usd += (Math.max(0, uso.cache_write_tokens) / 1_000_000) * Number(m.cache_write_5m_per_mtok)
  } else if (uso.cache_write_tokens) {
    usd += (Math.max(0, uso.cache_write_tokens) / 1_000_000) * Number(m.input_per_mtok)
  }
  if (m.cache_read_per_mtok != null) {
    usd += (Math.max(0, uso.cache_read_tokens) / 1_000_000) * Number(m.cache_read_per_mtok)
  } else if (uso.cache_read_tokens) {
    usd += (Math.max(0, uso.cache_read_tokens) / 1_000_000) * Number(m.input_per_mtok) * 0.1
  }
  const nWeb = Math.max(0, uso.web_search_requests || 0)
  if (nWeb) {
    let pWeb = 0.01
    if (precios.web_search_usd_cada != null) pWeb = Number(precios.web_search_usd_cada)
    else if (precios.web_search_usd_per_1000 != null) {
      pWeb = Number(precios.web_search_usd_per_1000) / 1000
    }
    usd += nWeb * pWeb
  }
  return Math.round(usd * 1e8) / 1e8
}

function usoDeRespuesta(data: Record<string, unknown>): UsoTokens {
  const u = (data.usage && typeof data.usage === 'object' ? data.usage : {}) as Record<
    string,
    unknown
  >
  const stu =
    u.server_tool_use && typeof u.server_tool_use === 'object'
      ? (u.server_tool_use as Record<string, unknown>)
      : {}
  return {
    input_tokens: Number(u.input_tokens || 0) || 0,
    output_tokens: Number(u.output_tokens || 0) || 0,
    cache_write_tokens:
      Number(u.cache_creation_input_tokens || u.cache_write_tokens || 0) || 0,
    cache_read_tokens: Number(u.cache_read_input_tokens || u.cache_read_tokens || 0) || 0,
    web_search_requests: Number(stu.web_search_requests || 0) || 0,
  }
}

function sumarUso(a: UsoTokens, b: UsoTokens): UsoTokens {
  return {
    input_tokens: a.input_tokens + b.input_tokens,
    output_tokens: a.output_tokens + b.output_tokens,
    cache_write_tokens: a.cache_write_tokens + b.cache_write_tokens,
    cache_read_tokens: a.cache_read_tokens + b.cache_read_tokens,
    web_search_requests: a.web_search_requests + b.web_search_requests,
  }
}

function textoDeRespuesta(data: Record<string, unknown>): string {
  const content = Array.isArray(data.content) ? data.content : []
  const partes: string[] = []
  for (const b of content) {
    if (b && typeof b === 'object' && (b as { type?: string }).type === 'text') {
      partes.push(String((b as { text?: string }).text || ''))
    }
  }
  return partes.filter(Boolean).join('\n').trim()
}

function fuentesDeRespuesta(data: Record<string, unknown>): Array<{ url: string; title: string }> {
  const vistos = new Set<string>()
  const out: Array<{ url: string; title: string }> = []
  const add = (url: string, title = '') => {
    const u = (url || '').trim()
    if (!u || vistos.has(u)) return
    vistos.add(u)
    out.push({ url: u, title: (title || '').trim() })
  }
  const content = Array.isArray(data.content) ? data.content : []
  for (const b of content) {
    if (!b || typeof b !== 'object') continue
    const block = b as Record<string, unknown>
    if (block.type === 'text') {
      for (const c of Array.isArray(block.citations) ? block.citations : []) {
        if (c && typeof c === 'object') {
          const cit = c as { url?: string; title?: string }
          add(cit.url || '', cit.title || '')
        }
      }
    }
    if (block.type === 'web_search_tool_result' && Array.isArray(block.content)) {
      for (const r of block.content) {
        if (r && typeof r === 'object' && (r as { type?: string }).type === 'web_search_result') {
          const rr = r as { url?: string; title?: string }
          add(rr.url || '', rr.title || '')
        }
      }
    }
  }
  return out
}

function systemBlocks(system: string, cache: boolean): unknown {
  if (!system) return null
  const block: Record<string, unknown> = { type: 'text', text: system }
  if (cache) block.cache_control = { type: 'ephemeral' }
  return [block]
}

// ── Traducción Anthropic Messages ↔ chat/completions (puerto de _a_openai / _de_openai) ──

type Bloque = Record<string, unknown>

/** Texto de un system o de un content (str o lista de bloques). */
export function textoBloques(c: unknown): string {
  if (typeof c === 'string') return c
  if (Array.isArray(c)) {
    return c
      .map((b) => {
        if (!b || typeof b !== 'object') return String(b ?? '')
        const blk = b as Bloque
        return (blk.type ?? 'text') === 'text' ? String(blk.text ?? '') : ''
      })
      .join('\n')
      .trim()
  }
  return c == null ? '' : String(c)
}

/** Cuerpo estilo Anthropic → cuerpo de chat/completions. Sin tool de web_search (solo Claude lo tiene). */
export function aOpenAI(body: Record<string, unknown>, proveedor: ProveedorOpenAI): Record<string, unknown> {
  const msgs: Array<Record<string, unknown>> = []
  const sistema = textoBloques(body.system)
  if (sistema) msgs.push({ role: 'system', content: sistema })
  for (const m of (body.messages as Array<Record<string, unknown>>) || []) {
    const rol = String(m.role ?? '')
    const c = m.content
    if (typeof c === 'string') {
      msgs.push({ role: rol, content: c })
      continue
    }
    const partes: Array<Record<string, unknown>> = []
    const llamadas: Array<Record<string, unknown>> = []
    const resultados: Array<Record<string, unknown>> = []
    for (const b0 of Array.isArray(c) ? c : []) {
      if (!b0 || typeof b0 !== 'object') continue
      const b = b0 as Bloque
      const t = b.type
      if (t === 'text') {
        partes.push({ type: 'text', text: String(b.text ?? '') })
      } else if (t === 'image') {
        const src = (b.source as Bloque) || {}
        const url =
          src.type === 'base64'
            ? `data:${String(src.media_type || 'image/jpeg')};base64,${String(src.data ?? '')}`
            : String(src.url ?? '')
        partes.push({ type: 'image_url', image_url: { url } })
      } else if (t === 'tool_use') {
        llamadas.push({
          id: b.id,
          type: 'function',
          function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) },
        })
      } else if (t === 'tool_result') {
        resultados.push({
          role: 'tool',
          tool_call_id: b.tool_use_id,
          content: textoBloques(b.content),
        })
      }
      // thinking / server_tool_use / web_search_tool_result: solo existen en Claude
    }
    msgs.push(...resultados)
    if (rol === 'assistant') {
      if (partes.length || llamadas.length) {
        const solo = partes.map((p) => String(p.text ?? '')).join('')
        const msg: Record<string, unknown> = { role: 'assistant', content: solo || null }
        if (llamadas.length) msg.tool_calls = llamadas
        msgs.push(msg)
      }
    } else if (partes.length) {
      if (partes.every((p) => p.type === 'text')) {
        msgs.push({ role: rol, content: partes.map((p) => String(p.text ?? '')).join('\n') })
      } else {
        msgs.push({ role: rol, content: partes })
      }
    }
  }
  const out: Record<string, unknown> = { model: body.model, messages: msgs }
  const mt = body.max_tokens
  if (mt) out[proveedor === 'openai' ? 'max_completion_tokens' : 'max_tokens'] = Math.trunc(Number(mt))
  const tools = Array.isArray(body.tools) ? (body.tools as Bloque[]) : []
  const fns = tools
    .filter((t) => t && typeof t.name === 'string' && t.name !== WEB_SEARCH_NAME && String(t.type ?? 'custom') === 'custom')
    .map((t) => ({
      type: 'function',
      function: {
        name: t.name,
        description: String(t.description ?? ''),
        parameters: t.input_schema ?? { type: 'object', properties: {} },
      },
    }))
  if (fns.length) out.tools = fns
  return out
}

/** Respuesta de chat/completions → forma Anthropic (content, stop_reason, usage). */
export function respuestaDesdeOpenAI(data: Record<string, unknown>): Record<string, unknown> {
  const choices = Array.isArray(data.choices) ? (data.choices as Bloque[]) : []
  const ch = (choices[0] || {}) as Bloque
  const msg = (ch.message && typeof ch.message === 'object' ? ch.message : {}) as Bloque
  const content: Array<Record<string, unknown>> = []
  if (typeof msg.content === 'string' && msg.content) {
    content.push({ type: 'text', text: msg.content })
  }
  const llamadas = Array.isArray(msg.tool_calls) ? (msg.tool_calls as Bloque[]) : []
  llamadas.forEach((tc, i) => {
    const f = (tc.function && typeof tc.function === 'object' ? tc.function : {}) as Bloque
    let input: unknown = {}
    try {
      const v = typeof f.arguments === 'string' ? JSON.parse(f.arguments || '{}') : f.arguments
      input = v && typeof v === 'object' ? v : {}
    } catch {
      input = {}
    }
    content.push({ type: 'tool_use', id: tc.id || `call_${i}`, name: f.name, input })
  })
  const hayTools = content.some((b) => b.type === 'tool_use')
  const finish = String(ch.finish_reason ?? 'stop')
  let stop = 'end_turn'
  if (hayTools) stop = 'tool_use'
  else if (finish === 'length') stop = 'max_tokens'
  else if (finish === 'tool_calls' || finish === 'function_call') stop = 'tool_use'
  const u = (data.usage && typeof data.usage === 'object' ? data.usage : {}) as Bloque
  return {
    content,
    stop_reason: stop,
    usage: {
      input_tokens: Number(u.prompt_tokens || 0) || 0,
      output_tokens: Number(u.completion_tokens || 0) || 0,
    },
  }
}

/** URL base validada (misma regla que voz_llm._base_url: con clave, http solo en localhost). */
export function baseUrlCompat(cfg: ConfigIA): string {
  const prov = cfg.proveedor as ProveedorOpenAI
  const base = cfg.url || URL_BASE_PROVEEDOR[prov] || ''
  if (!base) throw new ErrorAPI('Falta la dirección (URL) del servicio.')
  let u: URL
  try {
    u = new URL(base)
  } catch {
    throw new ErrorAPI('La dirección (URL) no es válida.')
  }
  const llevaClave = Boolean(cfg.key) && cfg.key !== SIN_CLAVE
  const local = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(u.hostname.toLowerCase())
  const httpsOk = u.protocol === 'https:' || (u.protocol === 'http:' && (!llevaClave || local))
  if (!httpsOk) {
    throw new ErrorAPI(
      'La dirección (URL) tiene que ser https (http solo en localhost): no mando la clave por una conexión sin cifrar.',
    )
  }
  return base.replace(/\/+$/, '')
}

export function cabecerasCompat(key: string): Record<string, string> {
  const cab: Record<string, string> = { 'Content-Type': 'application/json' }
  if (key && key !== SIN_CLAVE) cab.Authorization = `Bearer ${key}`
  return cab
}

export type HttpMessages = (
  body: Record<string, unknown>,
  key: string,
  timeoutMs: number,
) => Promise<Record<string, unknown>>

/** POST a Anthropic Messages (fetch al momento de llamar: se puede stubear en tests). */
export let pedirHttp: HttpMessages = async (body, key, timeoutMs) => {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const resp = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': key,
        'anthropic-version': ANTHROPIC_VERSION,
      },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    })
    const text = await resp.text()
    let data: Record<string, unknown> = {}
    try {
      data = JSON.parse(text) as Record<string, unknown>
    } catch {
      data = { raw: text.slice(0, 200) }
    }
    if (!resp.ok) {
      throw new ErrorAPI(
        `Anthropic devolvió un error (${resp.status}).${text ? ` ${text.slice(0, 200)}` : ''}`,
        resp.status,
      )
    }
    return data
  } catch (e) {
    if (e instanceof ErrorAPI) throw e
    if (e instanceof Error && e.name === 'AbortError') {
      throw new ErrorRed(`Anthropic tardó más de ${Math.trunc(timeoutMs / 1000)} segundos.`)
    }
    throw new ErrorRed('No hay conexión.')
  } finally {
    clearTimeout(t)
  }
}

/** Hook para tests: reemplazar pedirHttp sin tocar la red. */
export function setPedirHttp(fn: HttpMessages): void {
  pedirHttp = fn
}

/** POST a chat/completions de un proveedor OpenAI-compatible. Devuelve forma Anthropic. */
export async function pedirCompat(
  cfg: ConfigIA,
  body: Record<string, unknown>,
  timeoutMs: number,
): Promise<Record<string, unknown>> {
  const prov = cfg.proveedor as ProveedorOpenAI
  const url = `${baseUrlCompat(cfg)}/chat/completions`
  const payload = aOpenAI(body, prov)
  // Temperature no se manda: los modelos nuevos la rechazan (igual que Linux).
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: cabecerasCompat(cfg.key),
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    })
    const text = await resp.text()
    if (!resp.ok) {
      throw new ErrorAPI(
        `${prov} devolvió un error (${resp.status}).${text ? ` ${text.slice(0, 200)}` : ''}`,
        resp.status,
      )
    }
    let data: Record<string, unknown> = {}
    try {
      data = JSON.parse(text) as Record<string, unknown>
    } catch {
      throw new ErrorAPI(`${prov} devolvió una respuesta que no se entiende.`)
    }
    return respuestaDesdeOpenAI(data)
  } catch (e) {
    if (e instanceof ErrorAPI) throw e
    if (e instanceof Error && e.name === 'AbortError') {
      throw new ErrorRed(`${prov} tardó más de ${Math.trunc(timeoutMs / 1000)} segundos.`)
    }
    throw new ErrorRed('No hay conexión.')
  } finally {
    clearTimeout(t)
  }
}

export type ConsultarOpts = {
  /** Modelo explícito. Solo aplica a Claude; con otro proveedor se usa el de su tabla (como Linux). */
  modelo?: string | null
  /** Tarea: rapido (frases), charla (lo difícil), vision. Default rapido. */
  clase?: Clase
  /** Proveedor, clave, URL y modelo elegidos. Sin esto y sin key: lo de Ajustes (env). Sin nada = Claude. */
  ia?: Partial<ConfigIA> | null
  max_tokens?: number
  temperature?: number | null
  timeout?: number
  nivel?: number | null
  cache_system?: boolean
  key?: string | null
  registrar?: boolean
  web_search?: boolean
  max_uses?: number | null
  tools?: Array<Record<string, unknown>> | null
  privacidad_web?: boolean
  usoPath?: string | null
  precios?: Precios | null
  presupuestoUsd?: number | null
  estadoPath?: string | null
}

export async function consultar(
  system: string,
  messages: Array<Record<string, unknown>>,
  opts: ConsultarOpts = {},
): Promise<ConsultarResultado> {
  const ia = opts.ia ?? (opts.key == null ? configIa(fusionarEnv({})) : null)
  const prov: ProveedorIA = ia?.proveedor || 'anthropic'
  let apiKey = (opts.key ?? ia?.key ?? '').trim()
  if (!apiKey && (CLAVE_OPCIONAL as readonly string[]).includes(prov)) apiKey = SIN_CLAVE
  if (!apiKey) throw new FaltaKey(MSG_FALTA_KEY)
  const cfg: ConfigIA = {
    proveedor: prov,
    key: apiKey,
    modelo: ia?.modelo ?? '',
    url: ia?.url ?? '',
  }
  const claude = prov === 'anthropic'

  if (opts.web_search && (opts.privacidad_web ?? true)) {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]!
      if (m.role === 'user') {
        const c = m.content
        let textoUser = typeof c === 'string' ? c : ''
        if (Array.isArray(c)) {
          textoUser = c
            .filter((b) => b && typeof b === 'object' && (b as { type?: string }).type === 'text')
            .map((b) => String((b as { text?: string }).text || ''))
            .join(' ')
        }
        const aviso = bloquearSiPersonal(textoUser)
        if (aviso) throw new ErrorAPI(aviso)
        break
      }
    }
  }

  // Tope del mes antes de cada pedido pago; Ollama corre en la compu y no cuesta.
  if (prov !== 'ollama' && opts.usoPath && !(await cabeEnTope(opts.usoPath, opts.presupuestoUsd ?? presupuestoMes()))) {
    throw new ErrorAPI(MSG_TOPE)
  }

  const clase = opts.clase ?? 'rapido'
  const model = claude
    ? (opts.modelo || modeloPara(clase, null)).trim()
    : modeloPara(clase, cfg)
  let sysText = system || ''
  if (opts.web_search && claude && !sysText.includes(PROMPT_PRIVACIDAD_WEB)) {
    sysText = `${sysText}\n\n${PROMPT_PRIVACIDAD_WEB}`.trim()
  }

  const body: Record<string, unknown> = {
    model,
    max_tokens: Math.trunc(opts.max_tokens ?? 1024),
    messages: [...messages],
  }
  const sys = systemBlocks(sysText, (opts.cache_system ?? true) && claude)
  if (sys != null) body.system = sys
  if (claude && opts.temperature != null) body.temperature = Number(opts.temperature)

  let toolsBody: Array<Record<string, unknown>> = opts.tools ? [...opts.tools] : []
  if (opts.web_search && claude) {
    toolsBody = [
      toolWebSearch(opts.max_uses),
      ...toolsBody.filter((t) => !(t && typeof t === 'object' && t.name === WEB_SEARCH_NAME)),
    ]
  }
  if (toolsBody.length) body.tools = toolsBody

  let usoTotal: UsoTokens = {
    input_tokens: 0,
    output_tokens: 0,
    cache_write_tokens: 0,
    cache_read_tokens: 0,
    web_search_requests: 0,
  }
  let data: Record<string, unknown> = {}
  let msgs = [...messages]
  const timeoutMs = Math.trunc((opts.timeout ?? 30) * 1000)
  for (let i = 0; i < PAUSE_TURN_MAX; i++) {
    body.messages = msgs
    data = claude
      ? await pedirHttp(body, apiKey, timeoutMs)
      : await pedirCompat(cfg, body, timeoutMs)
    usoTotal = sumarUso(usoTotal, usoDeRespuesta(data))
    if (!claude || data.stop_reason !== 'pause_turn') break
    const content = data.content
    if (Array.isArray(content) && content.length) {
      msgs = [...msgs, { role: 'assistant', content }]
    } else break
  }

  if (opts.registrar ?? true) {
    await registrarUso({
      modelo: model,
      proveedor: prov,
      uso: usoTotal,
      nivel: opts.nivel ?? null,
      usoPath: opts.usoPath ?? null,
      precios: opts.precios ?? PRECIOS,
      estadoPath: opts.estadoPath ?? null,
    })
  }

  return {
    texto: textoDeRespuesta(data),
    uso: usoTotal,
    modelo: model,
    proveedor: prov,
    fuentes: fuentesDeRespuesta(data),
    web_search_requests: usoTotal.web_search_requests,
    raw: data,
  }
}

export async function consultarTexto(
  system: string,
  user: string,
  opts: ConsultarOpts & { historial?: Array<Record<string, unknown>> | null } = {},
): Promise<ConsultarResultado> {
  const msgs: Array<Record<string, unknown>> = []
  for (const t of opts.historial || []) {
    const rol = String(t.rol || t.role || '')
    const texto = String(t.texto || t.text || t.content || '')
    if ((rol === 'user' || rol === 'assistant') && texto.trim()) {
      msgs.push({ role: rol, content: texto })
    } else if (rol === 'model' && texto.trim()) {
      msgs.push({ role: 'assistant', content: texto })
    }
  }
  msgs.push({ role: 'user', content: user })
  const { historial: _h, ...rest } = opts
  return consultar(system, msgs, rest)
}

async function registrarUso(args: {
  modelo: string
  proveedor: ProveedorIA
  uso: UsoTokens
  nivel: number | null
  usoPath: string | null
  precios: Precios | null
  estadoPath: string | null
}): Promise<void> {
  if (!args.usoPath) return
  // Ollama corre en la propia compu: no cuesta, y no se estima al modelo más caro (como Linux).
  const gratis = args.proveedor === 'ollama'
  const precios = args.precios || { modelos: {} }
  const pm = precios.modelos[args.modelo]
  const sinPrecio = !pm || pm.input_per_mtok == null || pm.output_per_mtok == null
  const usd = calcularUsd(args.modelo, args.uso, precios, { estimarSiFalta: !gratis })
  const row = {
    ts: new Date().toISOString(),
    fecha: new Date().toISOString().slice(0, 10),
    modelo: args.modelo,
    proveedor: args.proveedor,
    ...args.uso,
    usd: usd ?? 0,
    precio_estimado: !gratis && sinPrecio,
    llamadas: 1,
    nivel: args.nivel,
  }
  await appendJsonl(args.usoPath, row)
  if (args.estadoPath && usd != null) {
    const estado = await leerJson<{ mes?: string; gastado?: number }>(args.estadoPath, {})
    const mes = new Date().toISOString().slice(0, 7)
    const gastado = estado.mes === mes ? Number(estado.gastado || 0) + usd : usd
    await escribirJson(args.estadoPath, { mes, gastado })
  }
}

export async function permitir(
  presupuestoUsd: number,
  gastadoMes: number,
): Promise<boolean> {
  return gastadoMes < presupuestoUsd
}
