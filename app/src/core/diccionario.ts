/** Diccionario personal (mal → bien) para dictado local. */
import { leerJson, escribirJson } from './store.js'

export type DiccionarioStore = {
  pares: Record<string, string>
}

const VACIO: DiccionarioStore = { pares: {} }

export async function leer(path: string): Promise<DiccionarioStore> {
  const raw = await leerJson<DiccionarioStore>(path, { ...VACIO })
  return { pares: raw.pares && typeof raw.pares === 'object' ? { ...raw.pares } : {} }
}

export async function guardar(path: string, data: DiccionarioStore): Promise<void> {
  await escribirJson(path, { pares: data.pares || {} })
}

export async function listarPares(path: string): Promise<Array<[string, string]>> {
  const d = await leer(path)
  return Object.entries(d.pares)
}

export async function setPar(path: string, mal: string, bien: string): Promise<void> {
  const d = await leer(path)
  const k = String(mal || '').trim()
  if (!k) return
  d.pares[k] = String(bien || '').trim()
  await guardar(path, d)
}

export async function borrarPar(path: string, mal: string): Promise<boolean> {
  const d = await leer(path)
  const k = String(mal || '').trim()
  if (!(k in d.pares)) return false
  delete d.pares[k]
  await guardar(path, d)
  return true
}

/** Aplica reemplazos palabra a palabra (case-insensitive keys). */
export function aplicar(texto: string, pares: Record<string, string>): string {
  if (!texto || !pares || !Object.keys(pares).length) return texto
  let out = texto
  for (const [mal, bien] of Object.entries(pares)) {
    if (!mal) continue
    const re = new RegExp(`\\b${escapeRe(mal)}\\b`, 'gi')
    out = out.replace(re, bien)
  }
  return out
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
