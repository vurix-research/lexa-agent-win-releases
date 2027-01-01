/** Frases aprendidas (Enseñarle): frase → orden local. */
import { leerJson, escribirJson } from './store.js'

export type Aprendida = {
  frase: string
  orden: string
  creada: string
}

export type AprendidasStore = {
  items: Aprendida[]
}

const VACIO: AprendidasStore = { items: [] }

export function normalizarFrase(s: string): string {
  return (s || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export async function cargar(path: string): Promise<AprendidasStore> {
  const raw = await leerJson<AprendidasStore>(path, { ...VACIO })
  return { items: Array.isArray(raw.items) ? raw.items : [] }
}

export async function listar(path: string): Promise<Aprendida[]> {
  return (await cargar(path)).items
}

export async function agregar(
  path: string,
  frase: string,
  orden: string,
  ahora: Date = new Date(),
): Promise<Aprendida> {
  const f = String(frase || '').trim()
  const o = String(orden || '').trim()
  if (!f || !o) throw new Error('frase u orden vacía')
  const store = await cargar(path)
  const key = normalizarFrase(f)
  store.items = store.items.filter((x) => normalizarFrase(x.frase) !== key)
  const item: Aprendida = { frase: f, orden: o, creada: ahora.toISOString() }
  store.items.push(item)
  await escribirJson(path, store)
  return item
}

export async function borrar(path: string, frase: string): Promise<boolean> {
  const store = await cargar(path)
  const key = normalizarFrase(frase)
  const n = store.items.length
  store.items = store.items.filter((x) => normalizarFrase(x.frase) !== key)
  if (store.items.length === n) return false
  await escribirJson(path, store)
  return true
}

export async function buscar(path: string, frase: string): Promise<string | null> {
  const key = normalizarFrase(frase)
  if (!key) return null
  const store = await cargar(path)
  const hit = store.items.find((x) => normalizarFrase(x.frase) === key)
  return hit ? hit.orden : null
}
