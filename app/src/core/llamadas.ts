/**
 * Notas de grabaciones (Windows): transcripción, "Mis notas", resumen con Lexa y tareas.
 * Puerto de la parte de notas de flow_lexa.llamadas (sin SQLite: un JSON por usuario).
 * El audio sigue en grabaciones.ts; aquí solo va lo que se escribe o se genera sobre él.
 */
import { leerJson, escribirJson } from './store.js'
import type { Segmento } from './transcribir.js'
import { marcaSeg } from './llamadasAudio.js'

export { marcaSeg, planTrozos, TROZO_TRANSCRIPCION_SEG } from './llamadasAudio.js'

export const MAX_MIS_NOTAS = 20000
export const MAX_RESUMEN = 20000

export type EstadoNotas = 'nueva' | 'transcrita' | 'sin_voz' | 'resumida' | 'error'

export type TareaNotas = {
  id: number
  texto: string
  responsable: string
  hecha: boolean
  /** Ya se agregó a Tareas: no se vuelve a agregar. */
  agregada: boolean
}

export type NotasGrabacion = {
  grabacionId: number
  misNotas: string
  transcripcion: Segmento[] | null
  transcritaEn: string | null
  tipo: '' | 'clase' | 'llamada'
  titulo: string
  resumen: string
  decisiones: string[]
  tareas: TareaNotas[]
  resumidaEn: string | null
  estado: EstadoNotas
  error: string
}

export type LlamadasStore = {
  v: 1
  items: NotasGrabacion[]
}

export function notasVacias(grabacionId: number): NotasGrabacion {
  return {
    grabacionId,
    misNotas: '',
    transcripcion: null,
    transcritaEn: null,
    tipo: '',
    titulo: '',
    resumen: '',
    decisiones: [],
    tareas: [],
    resumidaEn: null,
    estado: 'nueva',
    error: '',
  }
}

function normalizarNotas(raw: unknown): NotasGrabacion | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Partial<NotasGrabacion>
  const id = Number(r.grabacionId)
  if (!Number.isFinite(id) || id <= 0) return null
  const base = notasVacias(id)
  return {
    ...base,
    misNotas: typeof r.misNotas === 'string' ? r.misNotas.slice(0, MAX_MIS_NOTAS) : '',
    transcripcion: Array.isArray(r.transcripcion) ? r.transcripcion : null,
    transcritaEn: typeof r.transcritaEn === 'string' ? r.transcritaEn : null,
    tipo: r.tipo === 'clase' || r.tipo === 'llamada' ? r.tipo : '',
    titulo: typeof r.titulo === 'string' ? r.titulo : '',
    resumen: typeof r.resumen === 'string' ? r.resumen : '',
    decisiones: Array.isArray(r.decisiones) ? r.decisiones.filter((x) => typeof x === 'string') : [],
    tareas: Array.isArray(r.tareas)
      ? r.tareas
          .filter((t) => t && typeof t.texto === 'string')
          .map((t, i) => ({
            id: Number(t.id) || i + 1,
            texto: String(t.texto),
            responsable: typeof t.responsable === 'string' ? t.responsable : '',
            hecha: Boolean(t.hecha),
            agregada: Boolean(t.agregada),
          }))
      : [],
    resumidaEn: typeof r.resumidaEn === 'string' ? r.resumidaEn : null,
    estado: (['nueva', 'transcrita', 'sin_voz', 'resumida', 'error'] as const).includes(r.estado as EstadoNotas)
      ? (r.estado as EstadoNotas)
      : 'nueva',
    error: typeof r.error === 'string' ? r.error : '',
  }
}

export async function cargar(path: string): Promise<LlamadasStore> {
  const raw = await leerJson<Partial<LlamadasStore>>(path, { v: 1, items: [] })
  const items = Array.isArray(raw.items)
    ? raw.items.map(normalizarNotas).filter((x): x is NotasGrabacion => x !== null)
    : []
  return { v: 1, items }
}

async function guardar(path: string, store: LlamadasStore): Promise<void> {
  await escribirJson(path, { v: 1, items: store.items })
}

export async function obtener(path: string, grabacionId: number): Promise<NotasGrabacion | null> {
  const store = await cargar(path)
  return store.items.find((n) => n.grabacionId === grabacionId) ?? null
}

/** Actualiza (o crea) las notas de una grabación con el cambio que pide `fn`. */
async function editar(
  path: string,
  grabacionId: number,
  fn: (n: NotasGrabacion) => void,
): Promise<NotasGrabacion> {
  const store = await cargar(path)
  let n = store.items.find((x) => x.grabacionId === grabacionId)
  if (!n) {
    n = notasVacias(grabacionId)
    store.items.push(n)
  }
  fn(n)
  await guardar(path, store)
  return n
}

export async function guardarMisNotas(path: string, grabacionId: number, texto: string): Promise<NotasGrabacion> {
  return editar(path, grabacionId, (n) => {
    n.misNotas = String(texto ?? '').slice(0, MAX_MIS_NOTAS)
  })
}

/** Guarda la transcripción. Sin segmentos con texto = "sin voz" (el audio sigue guardado). */
export async function guardarTranscripcion(
  path: string,
  grabacionId: number,
  segmentos: Segmento[],
  ahora: Date = new Date(),
): Promise<NotasGrabacion> {
  return editar(path, grabacionId, (n) => {
    const utiles = segmentos.filter((s) => s.texto.trim())
    n.transcripcion = utiles
    n.transcritaEn = ahora.toISOString()
    n.error = ''
    n.estado = utiles.length ? 'transcrita' : 'sin_voz'
  })
}

export async function marcarError(path: string, grabacionId: number, error: string): Promise<NotasGrabacion> {
  return editar(path, grabacionId, (n) => {
    n.estado = 'error'
    n.error = String(error || '').slice(0, 300)
  })
}

export type ResumenGuardar = {
  tipo: '' | 'clase' | 'llamada'
  titulo: string
  resumen: string
  decisiones: string[]
  tareas: Array<{ texto: string; responsable: string }>
}

export async function guardarResumen(
  path: string,
  grabacionId: number,
  r: ResumenGuardar,
  ahora: Date = new Date(),
): Promise<NotasGrabacion> {
  return editar(path, grabacionId, (n) => {
    n.tipo = r.tipo
    n.titulo = r.titulo
    n.resumen = r.resumen.slice(0, MAX_RESUMEN)
    n.decisiones = r.decisiones
    // Las tareas nuevas reemplazan las del resumen anterior; si una ya estaba agregada a Tareas
    // (mismo texto), sigue marcada para no duplicarla.
    const previas = new Map(n.tareas.map((t) => [t.texto, t]))
    n.tareas = r.tareas.map((t, i) => {
      const vieja = previas.get(t.texto)
      return {
        id: i + 1,
        texto: t.texto,
        responsable: t.responsable,
        hecha: vieja?.hecha ?? false,
        agregada: vieja?.agregada ?? false,
      }
    })
    n.resumidaEn = ahora.toISOString()
    n.estado = 'resumida'
    n.error = ''
  })
}

export async function marcarTarea(
  path: string,
  grabacionId: number,
  tareaId: number,
  hecha: boolean,
): Promise<NotasGrabacion | null> {
  const store = await cargar(path)
  const n = store.items.find((x) => x.grabacionId === grabacionId)
  const t = n?.tareas.find((x) => x.id === tareaId)
  if (!n || !t) return null
  t.hecha = Boolean(hecha)
  await guardar(path, store)
  return n
}

/** Marca como agregadas a Tareas las tareas indicadas y devuelve las que faltaban. */
export async function marcarAgregadas(
  path: string,
  grabacionId: number,
  tareaIds: number[],
): Promise<NotasGrabacion | null> {
  const store = await cargar(path)
  const n = store.items.find((x) => x.grabacionId === grabacionId)
  if (!n) return null
  for (const t of n.tareas) if (tareaIds.includes(t.id)) t.agregada = true
  await guardar(path, store)
  return n
}

/** Quita las notas de una grabación (al mandarla a la papelera) y las devuelve. */
export async function quitar(path: string, grabacionId: number): Promise<NotasGrabacion | null> {
  const store = await cargar(path)
  const i = store.items.findIndex((n) => n.grabacionId === grabacionId)
  if (i < 0) return null
  const [n] = store.items.splice(i, 1)
  await guardar(path, store)
  return n ?? null
}

/** Pone de vuelta unas notas (al restaurar desde la papelera) con el id nuevo de la grabación. */
export async function reinsertar(path: string, grabacionId: number, notas: NotasGrabacion): Promise<NotasGrabacion> {
  const store = await cargar(path)
  store.items = store.items.filter((n) => n.grabacionId !== grabacionId)
  const nuevo = normalizarNotas({ ...notas, grabacionId }) ?? notasVacias(grabacionId)
  store.items.push(nuevo)
  await guardar(path, store)
  return nuevo
}

/** Texto plano de la transcripción con marcas de tiempo (sin etiqueta de hablante). */
export function transcripcionComoTexto(notas: NotasGrabacion | null): string {
  if (!notas?.transcripcion) return ''
  return notas.transcripcion
    .map((s) => `${marcaSeg(s.t)} ${s.quien ? `${s.quien}: ` : ''}${s.texto}`)
    .join('\n')
}
