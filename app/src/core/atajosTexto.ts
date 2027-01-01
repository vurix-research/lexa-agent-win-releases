/**
 * Atajos de texto (snippets): disparador → texto largo. Puerto de flow_lexa.export_dictado
 * (normalizar, pares, snippet_exacto, aplicar_snippets). Persistido en JSON local.
 */
import { leerJson, escribirJson } from './store.js'

export type Atajo = { id: number; disparador: string; texto: string }

export type AtajosStore = { nextId: number; items: Atajo[] }

export const MAX_ATAJOS = 50
export const MAX_ATAJO_CHARS = 4000
const PREFIJOS = ['pega', 'inserta'] as const

const VACIO: AtajosStore = { nextId: 1, items: [] }

export async function cargarAtajos(path: string): Promise<AtajosStore> {
  const raw = await leerJson<AtajosStore>(path, { ...VACIO, items: [] })
  const items = Array.isArray(raw.items)
    ? raw.items.filter(
        (x): x is Atajo =>
          typeof x?.id === 'number' && typeof x.disparador === 'string' && typeof x.texto === 'string',
      )
    : []
  const maxId = items.reduce((m, x) => Math.max(m, x.id), 0)
  return { nextId: Math.max(Number(raw.nextId) || 1, maxId + 1), items }
}

export async function listarAtajos(path: string): Promise<Atajo[]> {
  return (await cargarAtajos(path)).items
}

/** Agrega un atajo. El disparador es único (sin importar tildes ni mayúsculas). */
export async function agregarAtajo(path: string, disparador: string, texto: string): Promise<Atajo> {
  const d = String(disparador || '').trim().replace(/\s+/g, ' ')
  const t = String(texto || '')
  if (!d) throw new Error('Falta el disparador.')
  if (!t.trim()) throw new Error('Falta el texto del atajo.')
  if (t.length > MAX_ATAJO_CHARS) throw new Error(`El texto pasa de ${MAX_ATAJO_CHARS} caracteres.`)
  const store = await cargarAtajos(path)
  if (store.items.length >= MAX_ATAJOS) throw new Error(`Hay ${MAX_ATAJOS} atajos: borrá alguno antes.`)
  const n = normalizar(d)
  if (store.items.some((x) => normalizar(x.disparador) === n)) throw new Error('Ya hay un atajo con ese disparador.')
  const nuevo: Atajo = { id: store.nextId, disparador: d, texto: t }
  store.nextId += 1
  store.items.push(nuevo)
  await escribirJson(path, store)
  return nuevo
}

export async function borrarAtajo(path: string, id: number): Promise<boolean> {
  const store = await cargarAtajos(path)
  const antes = store.items.length
  store.items = store.items.filter((x) => x.id !== id)
  if (store.items.length === antes) return false
  await escribirJson(path, store)
  return true
}

/** Minúsculas, sin tildes ni signos, espacios colapsados (como normalizar() de Linux). */
export function normalizar(s: string): string {
  return (s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}_\s]/gu, '')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ')
}

export type ParAtajo = { norm: string; texto: string; original: string }

/** Pares normalizados, con «pega»/«inserta» delante, el más largo primero. */
export function paresAtajos(items: Atajo[]): ParAtajo[] {
  const pares: ParAtajo[] = []
  const vistos = new Set<string>()
  for (const a of items.slice(0, MAX_ATAJOS)) {
    if (!a.disparador.trim() || a.texto.length > MAX_ATAJO_CHARS) continue
    const n = normalizar(a.disparador)
    if (!n || vistos.has(n)) continue
    vistos.add(n)
    pares.push({ norm: n, texto: a.texto, original: a.disparador.trim() })
  }
  const extra: ParAtajo[] = []
  for (const p of pares) {
    for (const pref of PREFIJOS) {
      if (p.norm.split(' ')[0] === pref) continue
      const nn = `${pref} ${p.norm}`
      if (vistos.has(nn)) continue
      vistos.add(nn)
      extra.push({ norm: nn, texto: p.texto, original: `${pref} ${p.original}` })
    }
  }
  return [...pares, ...extra].sort(
    (x, y) => y.norm.split(' ').length - x.norm.split(' ').length || y.norm.length - x.norm.length,
  )
}

/** Si la frase entera es un disparador, devuelve su texto; si no, null. */
export function atajoExacto(frase: string, pares: ParAtajo[]): string | null {
  const n = normalizar(frase)
  if (!n) return null
  const p = pares.find((x) => x.norm === n)
  return p ? p.texto : null
}

/** Disparadores que aparecen dentro de la frase (para el prompt y para reemplazarlos). */
export function atajosEnTexto(frase: string, pares: ParAtajo[]): ParAtajo[] {
  const usados = marcarUsos(frase, pares)
  return usados.map((u) => u.par)
}

type Uso = { par: ParAtajo; ini: number; fin: number }

function marcarUsos(texto: string, pares: ParAtajo[]): Uso[] {
  const tokens: Array<{ n: string; ini: number; fin: number }> = []
  for (const m of texto.matchAll(/\S+/g)) {
    const ini = m.index ?? 0
    tokens.push({ n: normalizar(m[0]), ini, fin: ini + m[0].length })
  }
  const ocupado = new Array<boolean>(tokens.length).fill(false)
  const usos: Uso[] = []
  for (const par of pares) {
    const pal = par.norm.split(' ')
    if (!pal.length) continue
    for (let i = 0; i + pal.length <= tokens.length; ) {
      if (ocupado.slice(i, i + pal.length).some(Boolean)) {
        i += 1
        continue
      }
      const calza = pal.every((p, j) => tokens[i + j]?.n === p)
      if (calza) {
        usos.push({ par, ini: tokens[i]!.ini, fin: tokens[i + pal.length - 1]!.fin })
        for (let j = i; j < i + pal.length; j++) ocupado[j] = true
        i += pal.length
      } else {
        i += 1
      }
    }
  }
  return usos
}

/** Reemplaza disparadores dentro del texto (sin tocar lo que no calza entero). */
export function aplicarAtajos(texto: string, pares: ParAtajo[]): string {
  if (atajoExacto(texto, pares) !== null) return atajoExacto(texto, pares) as string
  const usos = marcarUsos(texto, pares).sort((a, b) => a.ini - b.ini)
  if (!usos.length) return texto
  let out = ''
  let pos = 0
  for (const u of usos) {
    out += texto.slice(pos, u.ini) + u.par.texto
    pos = u.fin
  }
  return out + texto.slice(pos)
}
