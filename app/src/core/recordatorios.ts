/** Recordatorios locales a partir de eventos/tareas con recordar_min. */
import type { Evento } from './agenda.js'
import type { Tarea } from './tareas.js'
import { T } from './textos.js'

export type AvisoRecordatorio = {
  id: string
  titulo: string
  cuerpo: string
  cuando: string
  origen: 'evento' | 'tarea'
}

function avisoDe(
  inicioIso: string,
  recordarMin: number | null | undefined,
  _ahora: Date,
): Date | null {
  if (recordarMin == null || Number.isNaN(Number(recordarMin))) return null
  const start = new Date(inicioIso)
  if (!Number.isFinite(start.getTime())) return null
  const ms = Number(recordarMin) * 60_000
  return new Date(start.getTime() - ms)
}

/** Todos los avisos con hora, vengan de agenda o de tareas (sin filtrar por ventana). */
export function todosLosAvisos(opts: { eventos?: Evento[]; tareas?: Tarea[] }): Array<AvisoRecordatorio & { tw: number }> {
  const out: Array<AvisoRecordatorio & { tw: number }> = []
  for (const e of opts.eventos || []) {
    const when = avisoDe(e.inicio, e.recordar_min, new Date())
    if (!when) continue
    out.push({
      id: `e:${e.id}:${e.inicio}`,
      titulo: e.titulo,
      cuerpo: e.lugar ? `${e.lugar}` : T.AVISO_EVENTO,
      cuando: when.toISOString(),
      origen: 'evento',
      tw: when.getTime(),
    })
  }
  for (const t of opts.tareas || []) {
    if (t.hecha || !t.vencimiento) continue
    const when = avisoDe(t.vencimiento, t.recordar_min, new Date())
    if (!when) continue
    out.push({
      id: `t:${t.id}:${t.vencimiento}`,
      titulo: t.texto,
      cuerpo: t.responsable ? T.AVISO_ASIGNADO.replace('{quien}', t.responsable) : T.AVISO_TAREA,
      cuando: when.toISOString(),
      origen: 'tarea',
      tw: when.getTime(),
    })
  }
  return out
}

/** Ítems cuyo aviso cae en la ventana [ahora - grace, ahora + horizon]. */
export function vencidos(opts: {
  eventos?: Evento[]
  tareas?: Tarea[]
  ahora?: Date
  graceMs?: number
  horizonMs?: number
}): AvisoRecordatorio[] {
  const ahora = opts.ahora ?? new Date()
  const grace = opts.graceMs ?? 60_000
  const horizon = opts.horizonMs ?? 60_000
  const t0 = ahora.getTime() - grace
  const t1 = ahora.getTime() + horizon
  return todosLosAvisos(opts)
    .filter((a) => a.tw >= t0 && a.tw <= t1)
    .map(({ tw: _tw, ...a }) => a)
}

/**
 * Avisos que vencieron entre `desde` (última vez que Lexa corría) y la gracia, sin marca: la PC
 * estuvo dormida o apagada. Los marca para no contarlos dos veces. Los que caen dentro de la gracia
 * los dispara avisosParaMostrar.
 */
export function perdidosDesde(opts: {
  eventos?: Evento[]
  tareas?: Tarea[]
  ahora: Date
  desde: Date
  marcas: MarcasRecordatorios
  graciaMs?: number
}): { perdidos: AvisoRecordatorio[]; marcas: MarcasRecordatorios } {
  const limite = opts.ahora.getTime() - (opts.graciaMs ?? GRACIA_RECORDATORIO_MS)
  const marcas: MarcasRecordatorios = { ...opts.marcas }
  const perdidos: AvisoRecordatorio[] = []
  for (const { tw, ...a } of todosLosAvisos(opts)) {
    if (tw < opts.desde.getTime() || tw >= limite) continue
    if (marcas[a.id]) continue
    marcas[a.id] = a.cuando
    perdidos.push(a)
  }
  return { perdidos, marcas }
}

/** Marcas de avisos ya mostrados: id del aviso -> hora en que debía sonar. */
export type MarcasRecordatorios = Record<string, string>

/** Gracia: un aviso que venció hace más que esto (app cerrada, dormida u ocupada) no se muestra. */
export const GRACIA_RECORDATORIO_MS = 10 * 60_000

/**
 * Avisos que hay que mostrar ahora: vencidos dentro de la gracia y sin marca.
 * Cada uno sale una sola vez: se marca antes de mostrarlo (persistir la marca = reclamarlo).
 * Las marcas de avisos fuera de la gracia se descartan para que el archivo no crezca.
 */
export function avisosParaMostrar(opts: {
  eventos?: Evento[]
  tareas?: Tarea[]
  ahora: Date
  marcas: MarcasRecordatorios
  graciaMs?: number
}): { disparar: AvisoRecordatorio[]; marcas: MarcasRecordatorios } {
  const grace = opts.graciaMs ?? GRACIA_RECORDATORIO_MS
  const ahora = opts.ahora.getTime()
  const ini = ahora - grace
  const marcas: MarcasRecordatorios = {}
  for (const [id, cuando] of Object.entries(opts.marcas)) {
    const t = new Date(cuando).getTime()
    if (Number.isFinite(t) && t >= ini) marcas[id] = cuando
  }
  const disparar: AvisoRecordatorio[] = []
  for (const { tw, ...a } of todosLosAvisos(opts)) {
    if (tw > ahora || tw < ini) continue
    if (marcas[a.id]) continue
    marcas[a.id] = a.cuando
    disparar.push(a)
  }
  return { disparar, marcas }
}
