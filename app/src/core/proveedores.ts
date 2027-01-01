/**
 * Reglas de Ajustes › Conexiones para el proveedor de IA (puerto de claves.guardar_ia / probar_ia).
 * Sin Electron: la clave y el guardado se prueban en unit tests.
 */
import {
  ErrorAPI,
  ErrorRed,
  FaltaKey,
  SIN_CLAVE,
  consultarTexto,
} from './llm.js'
import {
  CLAVE_OPCIONAL,
  URL_DEFECTO_LOCAL,
  esProveedorIA,
  type ProveedorIA,
} from '../shared/proveedores.js'
export const URL_GROQ_MODELOS = 'https://api.groq.com/openai/v1/models'

/** Dónde conseguir la clave. Lista fija: el renderer solo pide un id, nunca una URL libre. */
export const URL_CLAVE_IA: Partial<Record<ProveedorIA, string>> = {
  gemini: 'https://aistudio.google.com/apikey',
  anthropic: 'https://console.anthropic.com/settings/keys',
  openai: 'https://platform.openai.com/api-keys',
  openrouter: 'https://openrouter.ai/keys',
}

export const URL_CLAVE_GROQ = 'https://console.groq.com/keys'

export function urlConseguirClave(proveedor: string): string | null {
  if (proveedor === 'groq') return URL_CLAVE_GROQ
  if (!esProveedorIA(proveedor)) return null
  return URL_CLAVE_IA[proveedor] ?? null
}

/** Enmascara la clave: nunca se muestra entera. */
export function enmascarar(clave: string): string {
  const k = (clave || '').trim()
  if (k.length < 8) return '••••'
  return `${k.slice(0, 4)}…${k.slice(-4)}`
}

export type ClavesIaGuardadas = {
  anthropic?: string
  ia?: string
  iaProveedor?: string
  iaModelo?: string
  iaUrl?: string
}

export type EntradaIa = { proveedor: string; clave?: string; modelo?: string; url?: string }

/**
 * Valida y arma lo que se guarda para el proveedor de IA (mismas reglas que guardar_ia):
 * clave vacía + mismo proveedor ya guardado = conserva la clave; Anthropic también deja la clave
 * en el campo de antes (Claude); Ollama y compatible piden URL y la clave es opcional.
 */
export function aplicarGuardadoIa(
  actual: ClavesIaGuardadas,
  entrada: EntradaIa,
): { ok: true; claves: ClavesIaGuardadas } | { ok: false; error: string } {
  const prov = (entrada.proveedor || '').trim().toLowerCase()
  if (!esProveedorIA(prov)) return { ok: false, error: 'Elegí un proveedor de IA.' }
  let clave = (entrada.clave || '').trim()
  if (!clave && actual.iaProveedor === prov) clave = (actual.ia || '').trim()
  const opcional = (CLAVE_OPCIONAL as readonly string[]).includes(prov)
  if (!opcional && clave.length < 8) return { ok: false, error: 'La clave es demasiado corta.' }
  let url = (entrada.url || '').trim()
  if (opcional) {
    url = url || (prov === 'ollama' ? URL_DEFECTO_LOCAL : '')
    if (prov === 'compatible' && !url) {
      return { ok: false, error: 'Falta la dirección (URL) del servicio.' }
    }
  } else {
    url = ''
  }
  const claves: ClavesIaGuardadas = {
    ...actual,
    ia: clave,
    iaProveedor: prov,
    iaModelo: (entrada.modelo || '').trim(),
    iaUrl: url,
  }
  if (prov === 'anthropic') claves.anthropic = clave
  return { ok: true, claves }
}

export type ResultadoProbar = { ok: boolean; mensaje: string }

export const MSG_OK = 'Funciona'
export const MSG_MALA = 'Clave inválida'
export const MSG_SIN_RED = 'Sin conexión'
export const MSG_FALTA = 'Pegá la clave y tocá Probar o Guardar.'

/** Traduce un error de llamada a un texto corto para Ajustes. */
export function mensajeDeError(e: unknown): string {
  if (e instanceof FaltaKey) return MSG_FALTA
  if (e instanceof ErrorRed) return MSG_SIN_RED
  if (e instanceof ErrorAPI) {
    if (e.status === 401 || e.status === 403) return MSG_MALA
    return e.message
  }
  return 'No se pudo probar.'
}

/**
 * Prueba real y mínima: una frase de 16 tokens como máximo al proveedor elegido.
 * Si se pasa usoPath, el gasto de la prueba queda anotado como cualquier llamada.
 */
export async function probarIA(
  entrada: EntradaIa & { modelo?: string; url?: string },
  usoPath: string | null = null,
): Promise<ResultadoProbar> {
  const prov = (entrada.proveedor || '').trim().toLowerCase()
  if (!esProveedorIA(prov)) return { ok: false, mensaje: 'Elegí un proveedor de IA.' }
  const clave = (entrada.clave || '').trim()
  const opcional = (CLAVE_OPCIONAL as readonly string[]).includes(prov)
  if (!clave && !opcional) return { ok: false, mensaje: MSG_FALTA }
  // La URL solo aplica a los proveedores que la piden (la del campo oculto no se manda a otro).
  const url = opcional ? (entrada.url || '').trim() : ''
  try {
    await consultarTexto('', 'Respondé solo: ok', {
      key: clave || (opcional ? SIN_CLAVE : ''),
      ia: {
        proveedor: prov,
        key: clave || (opcional ? SIN_CLAVE : ''),
        modelo: (entrada.modelo || '').trim(),
        url,
      },
      clase: 'rapido',
      max_tokens: 16,
      timeout: 20,
      cache_system: false,
      web_search: false,
      usoPath,
      registrar: Boolean(usoPath),
    })
    return { ok: true, mensaje: MSG_OK }
  } catch (e) {
    return { ok: false, mensaje: mensajeDeError(e) }
  }
}

/** Groq: GET /models (no gasta tokens). Solo para validar la clave de transcripción. */
export async function probarGroq(clave: string, timeoutMs = 15_000): Promise<ResultadoProbar> {
  const k = (clave || '').trim()
  if (!k) return { ok: false, mensaje: MSG_FALTA }
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const resp = await fetch(URL_GROQ_MODELOS, {
      method: 'GET',
      headers: { Authorization: `Bearer ${k}` },
      signal: ctrl.signal,
    })
    await resp.text().catch(() => '')
    if (resp.ok) return { ok: true, mensaje: MSG_OK }
    if (resp.status === 401 || resp.status === 403) return { ok: false, mensaje: MSG_MALA }
    return { ok: false, mensaje: `Groq devolvió un error (${resp.status}).` }
  } catch {
    return { ok: false, mensaje: MSG_SIN_RED }
  } finally {
    clearTimeout(t)
  }
}
