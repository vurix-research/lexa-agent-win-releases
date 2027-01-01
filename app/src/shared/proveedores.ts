/**
 * Proveedores de IA: ids, nombres y reglas de detección. Sin Node: lo usan el proceso main
 * (src/core/llm.ts) y el renderer (Ajustes › Conexiones). Mismos ids y orden que voz_llm.py.
 */
export const PROVEEDORES_IA = [
  'gemini',
  'anthropic',
  'openai',
  'openrouter',
  'ollama',
  'compatible',
] as const
export type ProveedorIA = (typeof PROVEEDORES_IA)[number]

/** Dirección por defecto de Ollama (local). */
export const URL_DEFECTO_LOCAL = 'http://localhost:11434/v1'

/** Piden URL y la clave es opcional (local o compatible). */
export const CLAVE_OPCIONAL: readonly ProveedorIA[] = ['ollama', 'compatible']

/** Texto del desplegable (orden = el de Linux). */
export const ETIQUETA_PROVEEDOR: Record<ProveedorIA, string> = {
  gemini: 'Gemini · Sugerido (nivel gratis)',
  anthropic: 'Claude · simple, muy buena calidad',
  openai: 'ChatGPT',
  openrouter: 'OpenRouter',
  ollama: 'Ollama (local, sin clave)',
  compatible: 'Otro compatible con OpenAI',
}

/** Nombre corto para mensajes ("Gemini configurado"). */
export const NOMBRE_PROVEEDOR: Record<ProveedorIA, string> = {
  gemini: 'Gemini',
  anthropic: 'Claude',
  openai: 'ChatGPT',
  openrouter: 'OpenRouter',
  ollama: 'Ollama (local, sin clave)',
  compatible: 'Otro compatible con OpenAI',
}

export function esProveedorIA(x: string): x is ProveedorIA {
  return (PROVEEDORES_IA as readonly string[]).includes(x)
}

/** Adivina el proveedor por el formato de la clave ('' si vacía o desconocida). Misma regla que Linux. */
export function detectarProveedor(clave: string): ProveedorIA | '' {
  const c = (clave || '').trim()
  if (c.startsWith('sk-ant-')) return 'anthropic'
  if (c.startsWith('sk-or-')) return 'openrouter'
  if (c.startsWith('AIza')) return 'gemini'
  if (c.startsWith('sk-')) return 'openai'
  return ''
}

/** Proveedores con enlace «Conseguir la clave» (la URL real vive en main: lista fija). */
export const CON_LINK_CLAVE: readonly ProveedorIA[] = ['gemini', 'anthropic', 'openai', 'openrouter']
