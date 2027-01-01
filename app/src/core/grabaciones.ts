/** Índice de grabaciones de dictado locales (audio en disco). */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { leerJson, escribirJson } from './store.js'

export type Grabacion = {
  id: number
  titulo: string
  fecha: string
  pathRel: string
  /** Grabación de llamada en dos pistas: audio de la otra persona (pathRel es el micrófono). */
  pistaOtraRel?: string
  duracionSec?: number
  bytes?: number
  mime?: string
}

export type GrabacionesStore = {
  nextId: number
  items: Grabacion[]
}

const VACIO: GrabacionesStore = { nextId: 1, items: [] }

export async function cargar(indexPath: string): Promise<GrabacionesStore> {
  const raw = await leerJson<GrabacionesStore>(indexPath, { ...VACIO })
  return {
    nextId: Math.max(1, Number(raw.nextId) || 1),
    items: Array.isArray(raw.items) ? raw.items : [],
  }
}

export async function listar(indexPath: string): Promise<Grabacion[]> {
  const store = await cargar(indexPath)
  return [...store.items].sort((a, b) => b.fecha.localeCompare(a.fecha))
}

export async function obtener(indexPath: string, id: number): Promise<Grabacion | null> {
  const store = await cargar(indexPath)
  return store.items.find((g) => g.id === id) || null
}

export async function crear(
  indexPath: string,
  opts: {
    titulo: string
    pathRel: string
    pistaOtraRel?: string | undefined
    fecha?: string
    duracionSec?: number | undefined
    bytes?: number | undefined
    mime?: string | undefined
  },
): Promise<Grabacion> {
  const store = await cargar(indexPath)
  const item: Grabacion = {
    id: store.nextId,
    titulo: String(opts.titulo || 'Dictado').trim() || 'Dictado',
    fecha: opts.fecha || new Date().toISOString(),
    pathRel: opts.pathRel,
    mime: opts.mime || 'audio/webm',
  }
  if (opts.pistaOtraRel) item.pistaOtraRel = opts.pistaOtraRel
  if (opts.duracionSec != null) item.duracionSec = opts.duracionSec
  if (opts.bytes != null) item.bytes = opts.bytes
  store.nextId += 1
  store.items.unshift(item)
  await escribirJson(indexPath, store)
  return item
}

export async function renombrar(indexPath: string, id: number, titulo: string): Promise<Grabacion | null> {
  const store = await cargar(indexPath)
  const g = store.items.find((x) => x.id === id)
  if (!g) return null
  g.titulo = String(titulo || '').trim() || g.titulo
  await escribirJson(indexPath, store)
  return g
}

export async function borrar(
  indexPath: string,
  rootDir: string,
  id: number,
): Promise<boolean> {
  const store = await cargar(indexPath)
  const i = store.items.findIndex((x) => x.id === id)
  if (i < 0) return false
  const [g] = store.items.splice(i, 1)
  await escribirJson(indexPath, store)
  for (const rel of [g?.pathRel, g?.pistaOtraRel]) {
    if (!rel) continue
    try {
      await fs.unlink(path.join(rootDir, rel))
    } catch {
      /* archivo ya no está */
    }
  }
  return true
}

/**
 * Saca la grabación del índice sin borrar el audio (la papelera lo conserva para restaurar).
 * Devuelve el registro quitado.
 */
export async function quitarDelIndice(indexPath: string, id: number): Promise<Grabacion | null> {
  const store = await cargar(indexPath)
  const i = store.items.findIndex((x) => x.id === id)
  if (i < 0) return null
  const [g] = store.items.splice(i, 1)
  await escribirJson(indexPath, store)
  return g ?? null
}

export async function guardarAudio(
  grabacionesDir: string,
  nombre: string,
  bytes: Buffer,
): Promise<string> {
  await fs.mkdir(grabacionesDir, { recursive: true })
  const dest = path.join(grabacionesDir, nombre)
  await fs.writeFile(dest, bytes)
  return nombre
}
