/** Papelera local (tareas/eventos) con restaurar y vaciar. */
import { leerJson, escribirJson } from './store.js'

/** Grabación: el payload guarda el registro de grabaciones.ts y las notas (llamadas.ts). */
export type TipoPapelera = 'tarea' | 'evento' | 'grabacion'

export type ItemPapelera = {
  id: number
  tipo: TipoPapelera
  payload: Record<string, unknown>
  borrada: string
}

export type PapeleraStore = {
  nextId: number
  items: ItemPapelera[]
}

const VACIO: PapeleraStore = { nextId: 1, items: [] }

export async function cargar(path: string): Promise<PapeleraStore> {
  const raw = await leerJson<PapeleraStore>(path, { ...VACIO, items: [] })
  return {
    nextId: Math.max(1, Number(raw.nextId) || 1),
    items: Array.isArray(raw.items) ? raw.items : [],
  }
}

export async function tirar(
  path: string,
  tipo: TipoPapelera,
  payload: Record<string, unknown>,
  ahora: Date = new Date(),
): Promise<ItemPapelera> {
  const store = await cargar(path)
  const item: ItemPapelera = {
    id: store.nextId,
    tipo,
    payload: { ...payload },
    borrada: ahora.toISOString(),
  }
  store.nextId += 1
  store.items.unshift(item)
  await escribirJson(path, store)
  return item
}

export async function listar(path: string): Promise<ItemPapelera[]> {
  const store = await cargar(path)
  return store.items
}

export async function restaurar(
  path: string,
  id: number,
): Promise<{ tipo: TipoPapelera; payload: Record<string, unknown> } | null> {
  const store = await cargar(path)
  const i = store.items.findIndex((x) => x.id === id)
  if (i < 0) return null
  const [item] = store.items.splice(i, 1)
  await escribirJson(path, store)
  if (!item) return null
  return { tipo: item.tipo, payload: item.payload }
}

export async function vaciar(path: string): Promise<number> {
  const store = await cargar(path)
  const n = store.items.length
  store.items = []
  await escribirJson(path, store)
  return n
}
