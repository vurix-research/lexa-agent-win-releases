/** Tareas locales en JSON (sin SQLite). Puerto acotado de flow_lexa.tareas. */
import { textosDe, type Idioma } from './textos.js'
import { leerJson, escribirJson } from './store.js'
import { isoDia } from './diario.js'
import { siguiente, textoHumano } from './recurrencia.js'

export type Tarea = {
  id: number
  texto: string
  hecha: boolean
  vencimiento: string | null
  prioridad: string
  creada: string
  responsable?: string
  proyecto?: string
  proyecto_id?: number | null
  rrule?: string
  rrule_texto?: string
  recordar_min?: number | null
  notas?: string
  hecha_en?: string | null
  orden?: number
}

export type TareasStore = {
  nextId: number
  items: Tarea[]
}

const VACIO: TareasStore = { nextId: 1, items: [] }

export async function cargar(path: string): Promise<TareasStore> {
  const raw = await leerJson<TareasStore>(path, { ...VACIO, items: [] })
  return {
    nextId: Math.max(1, Number(raw.nextId) || 1),
    items: Array.isArray(raw.items) ? raw.items : [],
  }
}

export async function guardar(path: string, data: TareasStore): Promise<void> {
  await escribirJson(path, data)
}

export type CrearTareaOpts = {
  vencimiento?: string | null
  prioridad?: string
  ahora?: Date
  responsable?: string
  proyecto?: string
  proyecto_id?: number | null
  rrule?: string
  rrule_texto?: string
  recordar_min?: number | null
  notas?: string
  orden?: number
}

export async function crear(
  path: string,
  texto: string,
  opts: CrearTareaOpts = {},
): Promise<Tarea> {
  const t = String(texto || '')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ')
  if (!t) throw new Error('texto vacío')
  const store = await cargar(path)
  const ahora = opts.ahora ?? new Date()
  const item: Tarea = {
    id: store.nextId,
    texto: t,
    hecha: false,
    vencimiento: opts.vencimiento ?? null,
    prioridad: opts.prioridad || 'p2',
    creada: ahora.toISOString(),
    responsable: opts.responsable || '',
    proyecto: opts.proyecto || '',
    proyecto_id: opts.proyecto_id ?? null,
    rrule: opts.rrule || '',
    rrule_texto: opts.rrule_texto || (opts.rrule ? textoHumano(opts.rrule) : ''),
    recordar_min: opts.recordar_min ?? null,
    notas: opts.notas || '',
    hecha_en: null,
    orden: opts.orden ?? store.items.length,
  }
  store.nextId += 1
  store.items.push(item)
  await guardar(path, store)
  return item
}

export async function obtener(path: string, id: number): Promise<Tarea | null> {
  const store = await cargar(path)
  return store.items.find((t) => t.id === id) || null
}

export async function actualizar(
  path: string,
  id: number,
  patch: Partial<Omit<Tarea, 'id' | 'creada'>>,
): Promise<Tarea | null> {
  const store = await cargar(path)
  const t = store.items.find((x) => x.id === id)
  if (!t) return null
  if (patch.texto != null) {
    const s = String(patch.texto)
      .split(/\s+/)
      .filter(Boolean)
      .join(' ')
    if (!s) throw new Error('texto vacío')
    t.texto = s
  }
  if (patch.hecha != null) t.hecha = Boolean(patch.hecha)
  if (patch.vencimiento !== undefined) t.vencimiento = patch.vencimiento
  if (patch.prioridad != null) t.prioridad = patch.prioridad
  if (patch.responsable != null) t.responsable = patch.responsable
  if (patch.proyecto != null) t.proyecto = patch.proyecto
  if (patch.proyecto_id !== undefined) t.proyecto_id = patch.proyecto_id
  if (patch.rrule != null) {
    t.rrule = patch.rrule
    if (patch.rrule_texto == null) t.rrule_texto = textoHumano(patch.rrule)
  }
  if (patch.rrule_texto != null) t.rrule_texto = patch.rrule_texto
  if (patch.recordar_min !== undefined) t.recordar_min = patch.recordar_min
  if (patch.notas != null) t.notas = patch.notas
  if (patch.hecha_en !== undefined) t.hecha_en = patch.hecha_en
  if (patch.orden != null) t.orden = patch.orden
  await guardar(path, store)
  return t
}

export async function borrar(path: string, id: number): Promise<Tarea | null> {
  const store = await cargar(path)
  const i = store.items.findIndex((t) => t.id === id)
  if (i < 0) return null
  const [t] = store.items.splice(i, 1)
  await guardar(path, store)
  return t || null
}

/** Cuántas tareas se completaron hoy. */
export async function hechasHoy(path: string, ahora = new Date()): Promise<number> {
  const hoy = isoDia(ahora)
  return (await cargar(path)).items.filter((t) => t.hecha && t.hecha_en && isoDia(new Date(t.hecha_en)) === hoy).length
}

export async function listar(
  path: string,
  filtro: 'hoy' | 'proximas' | 'hechas' | 'todas' = 'hoy',
  ahora = new Date(),
): Promise<Tarea[]> {
  const store = await cargar(path)
  // En hora local: en UTC, de noche ya sería mañana.
  const hoy = isoDia(ahora)
  // Con hora (un recordatorio a las 20), el día es el de la persona, no el de UTC.
  const dia = (v: string) => (v.length > 10 ? isoDia(new Date(v)) : v)
  return store.items.filter((t) => {
    if (filtro === 'hechas') return t.hecha
    if (t.hecha) return false
    if (filtro === 'todas') return true
    if (filtro === 'proximas') {
      return !t.vencimiento || dia(t.vencimiento) > hoy
    }
    if (!t.vencimiento) return true
    return dia(t.vencimiento) <= hoy
  })
}

export function esVencida(t: Tarea, hoyDateStr: string): boolean {
  if (t.hecha || !t.vencimiento) return false
  return t.vencimiento.slice(0, 10) < hoyDateStr
}

export function etiquetaVencimiento(vencimiento: string | null | undefined, hoyDateStr: string): string {
  if (!vencimiento) return ''
  const dia = vencimiento.slice(0, 10)
  if (dia === hoyDateStr) return 'hoy'
  const manana = new Date(hoyDateStr + 'T12:00:00')
  manana.setDate(manana.getDate() + 1)
  if (dia === manana.toISOString().slice(0, 10)) return 'mañana'
  if (dia < hoyDateStr) {
    const a = new Date(hoyDateStr + 'T12:00:00')
    const b = new Date(dia + 'T12:00:00')
    const dias = Math.round((a.getTime() - b.getTime()) / 86400000)
    if (dias === 1) return 'vencida'
    return `vencida hace ${dias} días`
  }
  return dia
}

export async function vistaHoy(
  path: string,
  ahora: Date = new Date(),
): Promise<{ vencidas: Tarea[]; hoy: Tarea[]; sinFecha: Tarea[] }> {
  const store = await cargar(path)
  const hoy = ahora.toISOString().slice(0, 10)
  const vencidas: Tarea[] = []
  const hoyArr: Tarea[] = []
  const sinFecha: Tarea[] = []
  for (const t of store.items) {
    if (t.hecha) continue
    if (!t.vencimiento) {
      sinFecha.push(t)
      continue
    }
    const d = t.vencimiento.slice(0, 10)
    if (d < hoy) vencidas.push(t)
    else if (d === hoy) hoyArr.push(t)
  }
  return { vencidas, hoy: hoyArr, sinFecha }
}

export async function marcar(
  path: string,
  id: number,
  hecha: boolean,
  ahora: Date = new Date(),
): Promise<Tarea | null> {
  const store = await cargar(path)
  const t = store.items.find((x) => x.id === id)
  if (!t) return null
  // Solo al pasar de pendiente a hecha: marcar dos veces no crea otra repetición.
  const yaEstaba = t.hecha
  t.hecha = hecha
  t.hecha_en = hecha ? ahora.toISOString() : null
  if (hecha && !yaEstaba && t.rrule) {
    const base = t.vencimiento ? new Date(t.vencimiento) : ahora
    const next = siguiente(t.rrule, Number.isFinite(base.getTime()) ? base : ahora)
    if (next) {
      const clone: Tarea = {
        ...t,
        id: store.nextId,
        hecha: false,
        hecha_en: null,
        vencimiento: next.toISOString(),
        creada: ahora.toISOString(),
      }
      store.nextId += 1
      store.items.push(clone)
    }
  }
  await guardar(path, store)
  return t
}

export async function completar(path: string, query: string): Promise<Tarea | null> {
  const store = await cargar(path)
  const q = normalizar(query)
  if (!q) return null
  const cand = store.items
    .filter((t) => !t.hecha)
    .find((t) => normalizar(t.texto).includes(q) || q.includes(normalizar(t.texto)))
  if (!cand) return null
  return marcar(path, cand.id, true)
}

export async function buscarTexto(path: string, q: string): Promise<Tarea[]> {
  const n = normalizar(q)
  if (!n) return []
  const store = await cargar(path)
  const partes = n.split(/\s+/).filter(Boolean)
  return store.items.filter((t) => {
    const blob = normalizar(`${t.texto} ${t.responsable || ''} ${t.proyecto || ''} ${t.notas || ''}`)
    return partes.every((p) => blob.includes(p))
  })
}

export function fraseListar(tareas: Tarea[], filtro = 'hoy', idioma: Idioma = 'es'): string {
  const t = textosDe(idioma)
  if (!tareas.length) {
    if (filtro === 'hechas') return t.ORDEN_SIN_HECHAS
    return t.ORDEN_SIN_PENDIENTES
  }
  const tope = tareas.slice(0, 8)
  const lineas = tope.map((x, i) => `${i + 1}. ${x.texto}`)
  const extra = tareas.length > 8 ? t.ORDEN_TAREAS_MAS.replace('{n}', String(tareas.length - 8)) : ''
  return t.ORDEN_TAREAS.replace('{lista}', () => `${lineas.join('; ')}${extra}`)
}

function normalizar(s: string): string {
  return (s || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
