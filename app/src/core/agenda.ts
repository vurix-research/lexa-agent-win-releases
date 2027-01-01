/** Agenda local en JSON (sin Google Calendar). Puerto de flow_lexa.agenda. */
import { leerJson, escribirJson } from './store.js'
import { textosDe, type Idioma } from './textos.js'
import { diaSemana, horaDicha } from './util.js'

export type Evento = {
  id: number
  titulo: string
  inicio: string
  fin: string
  lugar: string
  todo_el_dia: boolean
  creada: string
  rrule?: string
  rrule_texto?: string
  recordar_min?: number | null
  descripcion?: string
  /** Ocurrencia del link iCal (solo lectura, no está en agenda.json). */
  fuente?: 'ical' | 'gcal'
}

export type AgendaStore = {
  nextId: number
  eventos: Evento[]
}

const VACIO: AgendaStore = { nextId: 1, eventos: [] }

export async function cargar(path: string): Promise<AgendaStore> {
  const raw = await leerJson<AgendaStore>(path, { ...VACIO, eventos: [] })
  return {
    nextId: Math.max(1, Number(raw.nextId) || 1),
    eventos: Array.isArray(raw.eventos) ? raw.eventos : [],
  }
}

export async function guardar(path: string, data: AgendaStore): Promise<void> {
  await escribirJson(path, data)
}

export type CrearEventoOpts = {
  titulo: string
  inicio: string
  fin?: string | null
  lugar?: string
  todo_el_dia?: boolean
  ahora?: Date
  rrule?: string
  rrule_texto?: string
  recordar_min?: number | null
  descripcion?: string
}

export async function crear(path: string, opts: CrearEventoOpts): Promise<Evento> {
  const titulo = String(opts.titulo || '')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ')
  if (!titulo) throw new Error('titulo vacío')
  const store = await cargar(path)
  const ahora = opts.ahora ?? new Date()
  const inicio = opts.inicio
  let fin = opts.fin || ''
  if (!fin) {
    const d = new Date(inicio)
    if (opts.todo_el_dia) d.setDate(d.getDate() + 1)
    else d.setHours(d.getHours() + 1)
    fin = d.toISOString()
  }
  const ev: Evento = {
    id: store.nextId,
    titulo,
    inicio,
    fin,
    lugar: opts.lugar || '',
    todo_el_dia: Boolean(opts.todo_el_dia),
    creada: ahora.toISOString(),
    rrule: opts.rrule || '',
    rrule_texto: opts.rrule_texto || '',
    recordar_min: opts.recordar_min ?? null,
    descripcion: opts.descripcion || '',
  }
  store.nextId += 1
  store.eventos.push(ev)
  await guardar(path, store)
  return ev
}

export async function obtener(path: string, id: number): Promise<Evento | null> {
  const store = await cargar(path)
  return store.eventos.find((e) => e.id === id) || null
}

export async function actualizar(
  path: string,
  id: number,
  patch: Partial<Omit<Evento, 'id' | 'creada'>>,
): Promise<Evento | null> {
  const store = await cargar(path)
  const ev = store.eventos.find((e) => e.id === id)
  if (!ev) return null
  if (patch.titulo != null) {
    const t = String(patch.titulo)
      .split(/\s+/)
      .filter(Boolean)
      .join(' ')
    if (!t) throw new Error('titulo vacío')
    ev.titulo = t
  }
  if (patch.inicio != null) ev.inicio = patch.inicio
  if (patch.fin != null) ev.fin = patch.fin
  if (patch.lugar != null) ev.lugar = patch.lugar
  if (patch.todo_el_dia != null) ev.todo_el_dia = Boolean(patch.todo_el_dia)
  if (patch.rrule != null) ev.rrule = patch.rrule
  if (patch.rrule_texto != null) ev.rrule_texto = patch.rrule_texto
  if (patch.recordar_min !== undefined) ev.recordar_min = patch.recordar_min
  if (patch.descripcion != null) ev.descripcion = patch.descripcion
  await guardar(path, store)
  return ev
}

export async function borrar(path: string, id: number): Promise<Evento | null> {
  const store = await cargar(path)
  const i = store.eventos.findIndex((e) => e.id === id)
  if (i < 0) return null
  const [ev] = store.eventos.splice(i, 1)
  await guardar(path, store)
  return ev || null
}

export async function listar(
  path: string,
  vista: 'hoy' | 'manana' | 'semana' = 'hoy',
  ahora: Date = new Date(),
): Promise<Evento[]> {
  const start = new Date(ahora)
  start.setHours(0, 0, 0, 0)
  const end = new Date(start)
  if (vista === 'hoy') {
    end.setDate(end.getDate() + 1)
  } else if (vista === 'manana') {
    start.setDate(start.getDate() + 1)
    // Sumar sobre `start`: a fin de mes, sumar sobre `end` dejaba el rango al revés y no salía nada.
    end.setTime(start.getTime())
    end.setDate(end.getDate() + 1)
  } else {
    end.setDate(end.getDate() + 7)
  }
  return eventosRango(path, start, end)
}

export async function eventosRango(path: string, desde: Date, hasta: Date): Promise<Evento[]> {
  const store = await cargar(path)
  const a = desde.getTime()
  const b = hasta.getTime()
  return store.eventos
    .filter((e) => {
      const t = new Date(e.inicio).getTime()
      return Number.isFinite(t) && t >= a && t < b
    })
    .sort((x, y) => x.inicio.localeCompare(y.inicio))
}

export async function proximo(path: string, ahora: Date = new Date()): Promise<Evento | null> {
  const store = await cargar(path)
  const t = ahora.getTime()
  const futuros = store.eventos
    .filter((e) => new Date(e.inicio).getTime() >= t)
    .sort((a, b) => a.inicio.localeCompare(b.inicio))
  return futuros[0] || null
}

/** Lunes 00:00 de la semana de `ahora` (ISO: lunes = inicio). */
export function semanaLunes(ahora: Date = new Date()): Date {
  const d = new Date(ahora)
  d.setHours(0, 0, 0, 0)
  const dow = d.getDay() // 0=dom
  const delta = dow === 0 ? -6 : 1 - dow
  d.setDate(d.getDate() + delta)
  return d
}

export function enCuanto(
  inicioIso: string | Date,
  ahora: Date = new Date(),
  finIso?: string | Date | null,
): string {
  if (!inicioIso) return ''
  const start = inicioIso instanceof Date ? inicioIso : new Date(inicioIso)
  if (!Number.isFinite(start.getTime())) return ''
  if (finIso) {
    const fin = finIso instanceof Date ? finIso : new Date(finIso)
    if (Number.isFinite(fin.getTime()) && fin.getTime() <= ahora.getTime()) return 'pasó'
    if (start.getTime() <= ahora.getTime() && Number.isFinite(fin.getTime()) && fin > ahora) {
      return 'ahora'
    }
  } else if (start.getTime() < ahora.getTime()) {
    return 'pasó'
  }
  const delta = (start.getTime() - ahora.getTime()) / 1000
  if (delta < 0) return 'pasó'
  const mins = Math.round(delta / 60)
  if (mins <= 0) return 'en un momento'
  if (mins === 1) return 'en 1 min'
  if (mins < 60) return `en ${mins} min`
  const horas = Math.floor(mins / 60)
  const rest = mins % 60
  if (rest === 0) return horas === 1 ? 'en 1 h' : `en ${horas} h`
  if (horas < 24) return `en ${horas} h ${rest} min`
  const dias = Math.floor(horas / 24)
  return dias === 1 ? 'mañana' : `en ${dias} días`
}

export type EventoVivoIn = {
  titulo: string
  inicio: string
  fin?: string | null
  todo_el_dia?: boolean
}

/** Evento en curso o el próximo con hora (paridad hoy.evento_vivo). */
export function eventoVivo(
  eventos: EventoVivoIn[],
  ahora: Date = new Date(),
): { titulo: string; estado: 'en_curso' | 'proximo'; restante_s: number; frac: number } | null {
  const t = ahora.getTime()
  let prox: { start: number; ev: EventoVivoIn } | null = null
  for (const e of eventos) {
    if (e.todo_el_dia) continue
    const s = new Date(e.inicio).getTime()
    if (!Number.isFinite(s)) continue
    const fin = e.fin ? new Date(e.fin).getTime() : NaN
    if (Number.isFinite(fin) && s <= t && t < fin) {
      const total = Math.max(1, fin - s)
      return {
        titulo: e.titulo || 'Evento',
        estado: 'en_curso',
        restante_s: (fin - t) / 1000,
        frac: Math.min(1, Math.max(0, (t - s) / total)),
      }
    }
    if (s > t && (!prox || s < prox.start)) prox = { start: s, ev: e }
  }
  if (!prox) return null
  return {
    titulo: prox.ev.titulo || 'Evento',
    estado: 'proximo',
    restante_s: (prox.start - t) / 1000,
    frac: 0,
  }
}

export function textoRestante(seg: number): string {
  const mins = Math.floor(seg / 60)
  if (mins <= 0) return 'menos de 1 min'
  const h = Math.floor(mins / 60)
  const m = mins % 60
  if (h && m) return `${h} h ${m} min`
  return h ? `${h} h` : `${m} min`
}

/** `vista`: 'hoy', 'manana', 'semana' o el nombre del día ya en el idioma de la frase. */
export function fraseListar(eventos: Evento[], vista = 'hoy', idioma: Idioma = 'es'): string {
  const t = textosDe(idioma)
  const fija = vista === 'manana' ? t.ORDEN_MANIANA : vista === 'semana' ? t.ORDEN_ESTA_SEMANA : vista === 'hoy' ? t.ORDEN_HOY : null
  const label = fija ?? vista
  if (!eventos.length) {
    const dia = idioma === 'en' ? (fija ? label : `on ${label}`) : label.charAt(0).toUpperCase() + label.slice(1)
    return t.ORDEN_SIN_EVENTOS.replace('{dia}', () => dia)
  }
  const lineas = eventos.slice(0, 8).map((e) => {
    if (e.todo_el_dia) return `· ${t.ORDEN_TODO_EL_DIA} — ${e.titulo}`
    // La hora de la persona: `inicio` viene en UTC y cortarlo mostraba la hora corrida.
    const d = new Date(e.inicio)
    let hora = ''
    if (Number.isFinite(d.getTime())) {
      hora = idioma === 'en' ? horaDicha(d, 'en') : horaDicha(d, 'es').padStart(5, '0')
      if (vista === 'semana' && idioma === 'en') hora = `${diaSemana(d, t)} ${hora}`
    }
    return `· ${hora} ${e.titulo}`.trim()
  })
  return `${t.ORDEN_AGENDA_DE.replace('{dia}', () => label)}\n${lineas.join('\n')}`
}
