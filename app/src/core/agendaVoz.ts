/**
 * Órdenes de voz sobre la agenda (puerto de Linux voz-agenda): agendar, mover, borrar, deshacer y
 * «qué tengo». Sirve igual con Google (si hay cuenta) y con la agenda local: el backend hace la
 * escritura. Como en Linux, mover y borrar piden sí/no (sin respuesta = no); agendar guarda directo;
 * si falta la hora se pregunta «¿A qué hora?». Lo pendiente vence a los 90 s.
 */
import * as agenda from './agenda.js'
import { parseEvento, parseEventoEn, partirCuandoEn, comoHumano } from './calParse.js'
import { diaSemana, horaDicha } from './util.js'
import { clasificar } from './ordenes/clasificar.js'
import type { IntencionMatch, OrdenResultado } from './ordenes/tipos.js'
import { textosDe, type Idioma } from './textos.js'

export type EventoNuevo = { titulo: string; inicio: Date; fin: Date | null; todoElDia: boolean; lugar: string }

/** Lo que la orden necesita de la agenda; `id` es el id que muestra la agenda (local o de Google). */
export type BackendAgenda = {
  buscar(desde: Date, hasta: Date): Promise<agenda.Evento[]>
  crear(p: EventoNuevo): Promise<agenda.Evento>
  mover(id: number, inicio: Date): Promise<agenda.Evento>
  borrar(id: number): Promise<void>
}

export type CtxAgenda = {
  backend: () => Promise<BackendAgenda>
  /** Revierte el último lote; devuelve su descripción o null si no hay nada. */
  deshacer: () => Promise<string | null>
  ahora: Date
  ahoraMs?: () => number
}

/** La pregunta y su respuesta siguen en el idioma del pedido. */
type Pendiente = { idioma: Idioma } & (
  | { tipo: 'hora'; accion: 'agregar' | 'mover'; texto: string; base: string; titulo: string; id?: number; creado: number }
  | { tipo: 'confirmar'; accion: 'mover' | 'borrar'; id: number; titulo: string; inicio?: Date; creado: number }
  | { tipo: 'cruce'; accion: 'agregar'; titulo: string; nuevo: EventoNuevo; dicho: string; creado: number }
  | { tipo: 'elegir'; accion: 'mover' | 'borrar'; opciones: agenda.Evento[]; cuando: string; creado: number }
)

type Base = { intent: IntencionMatch['intent']; idioma: Idioma }

const VENCE_MS = 90_000
let pendiente: Pendiente | null = null

/** Solo para pruebas y para cerrar una pregunta a medias. */
export function limpiarPendienteAgenda(): void {
  pendiente = null
}

const SI = new Set(['si', 'yes', 'ok', 'dale', 'confirmo', 'listo', 'hacelo', 'sure', 'yep', 'yeah', 'confirm'])
const NO = new Set(['no', 'nope', 'cancela', 'cancelar', 'cancel', 'nada'])
/** Palabras que describen el tipo de evento y no el nombre; no sirven para encontrarlo. */
const VACIAS = new Set(['evento', 'reunion', 'cita', 'llamada', 'turno', 'calendario', 'agenda', 'event', 'meeting', 'appointment', 'call', 'the', 'del', 'las', 'los', 'una', 'con', 'para', 'mi', 'que', 'with', 'and', 'for'])

function norm(s: string): string {
  return (s || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s:]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** El parser de fechas es en español: las palabras en inglés se traducen antes de parsear. */
export function aEspanol(texto: string): string {
  const dias: Array<[RegExp, string]> = [
    [/\bmonday\b/gi, 'lunes'],
    [/\btuesday\b/gi, 'martes'],
    [/\bwednesday\b/gi, 'miercoles'],
    [/\bthursday\b/gi, 'jueves'],
    [/\bfriday\b/gi, 'viernes'],
    [/\bsaturday\b/gi, 'sabado'],
    [/\bsunday\b/gi, 'domingo'],
  ]
  let out = texto.replace(/\btomorrow\b/gi, 'mañana').replace(/\btoday\b/gi, 'hoy').replace(/\bat\s+(\d)/gi, 'a las $1')
  out = out.replace(/\b(?:schedule|book)\b/gi, 'agendá')
  for (const [re, es] of dias) out = out.replace(re, es)
  return out
}

function tieneDia(texto: string): boolean {
  return /\b(hoy|manana|pasado|lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/.test(norm(texto))
}

function esHora(texto: string): boolean {
  return /\d/.test(texto) || /\b(mediodia|medianoche|tarde|noche|noon|midnight)\b/.test(norm(texto))
}

function horaCorta(d: Date, idioma: Idioma): string {
  return idioma === 'en' ? horaDicha(d, 'en') : horaDicha(d, 'es').padStart(5, '0')
}

function fill(texto: string, valores: Record<string, string>): string {
  return Object.entries(valores).reduce((acc, [k, v]) => acc.split(`{${k}}`).join(v), texto)
}

function res(base: Base, ok: boolean, texto: string): OrdenResultado {
  return { intent: base.intent, local: true, ok, texto }
}

/**
 * Nueva hora para un evento: la hora y el día que diga la persona; si no dice día, queda el del evento;
 * si no dice hora, queda la del evento. null si no se entiende.
 */
function nuevoInicio(cuando: string, original: string, ahora: Date, idioma: Idioma): Date | null {
  if (!cuando.trim()) return null
  if (idioma === 'en') {
    // Un número solo («10», «2 pm») es la hora.
    const c = partirCuandoEn(/^\d/.test(cuando.trim()) ? `at ${cuando.trim()}` : cuando, ahora)
    if (!c.dia && c.hora == null) return null
    const ini = new Date(original)
    if (c.dia) ini.setFullYear(c.dia.getFullYear(), c.dia.getMonth(), c.dia.getDate())
    if (c.hora != null) ini.setHours(c.hora, c.minutos, 0, 0)
    return ini
  }
  // El parser pide día y «a las»: «11» pasa a «hoy a las 11»; el día de abajo lo reemplaza el del evento.
  const limpio = cuando.trim()
  const hora = /^\d{1,2}(?::\d{2})?$/.test(limpio) ? `a las ${limpio}` : limpio
  const p = parseEvento(aEspanol(tieneDia(limpio) ? hora : `hoy ${hora}`), ahora)
  if (!p.ok || !p.inicio) return null
  const base = new Date(original)
  const ini = new Date(p.inicio)
  if (!tieneDia(cuando)) ini.setFullYear(base.getFullYear(), base.getMonth(), base.getDate())
  if (p.falta_hora) ini.setHours(base.getHours(), base.getMinutes(), 0, 0)
  return ini
}

/** Eventos cuyo título contiene todas las palabras que dijo la persona (ventana: ayer + 60 días). */
async function candidatos(ctx: CtxAgenda, consulta: string): Promise<agenda.Evento[]> {
  const palabras = norm(consulta)
    .split(' ')
    .filter((w) => w.length >= 3 && !VACIAS.has(w))
  if (palabras.length === 0) return []
  const desde = new Date(ctx.ahora)
  desde.setHours(0, 0, 0, 0)
  desde.setDate(desde.getDate() - 1)
  const hasta = new Date(desde)
  hasta.setDate(hasta.getDate() + 62)
  const evs = await (await ctx.backend()).buscar(desde, hasta)
  return evs.filter((e) => {
    const t = norm(e.titulo)
    return palabras.every((w) => t.includes(w))
  })
}

function listaOpciones(opciones: agenda.Evento[]): string {
  return opciones.map((e, i) => `${i + 1}) ${e.titulo}`).join(' · ')
}

/** Elige entre varias coincidencias por número, orden o nombre (como _pick_ambiguo de Linux). */
function elegirOpcion(frase: string, opciones: agenda.Evento[]): agenda.Evento | null {
  const t = norm(frase)
  const ordinales: Record<string, number> = { primero: 1, primera: 1, uno: 1, '1': 1, first: 1, one: 1, second: 2, two: 2, third: 3, three: 3, segundo: 2, segunda: 2, dos: 2, '2': 2, tercero: 3, tercera: 3, tres: 3, '3': 3 }
  const m = t.match(/\b(\d+)\b/)
  const n = m ? Number(m[1]) : (ordinales[t.split(' ').find((w) => w in ordinales) ?? ''] ?? 0)
  if (n >= 1 && n <= opciones.length) return opciones[n - 1] ?? null
  return opciones.find((e) => {
    const tit = norm(e.titulo)
    return tit.length > 0 && (t.includes(tit) || tit.includes(t))
  }) ?? null
}

/** Lo que ya hay a esa hora: el mismo evento, y los que se cruzan. Los de todo el día no se cruzan con nada. */
export function mirarAntes(nuevo: EventoNuevo, hay: agenda.Evento[]): { igual: agenda.Evento | null; cruces: agenda.Evento[] } {
  const ini = nuevo.inicio.getTime()
  const fin = nuevo.fin ? nuevo.fin.getTime() : ini + 3_600_000
  const nombre = norm(nuevo.titulo)
  let igual: agenda.Evento | null = null
  const cruces: agenda.Evento[] = []
  for (const e of hay) {
    const a = new Date(e.inicio)
    const b = new Date(e.fin).getTime()
    const mismoMomento = e.todo_el_dia ? a.toDateString() === nuevo.inicio.toDateString() : a.getTime() === ini
    if (Boolean(e.todo_el_dia) === nuevo.todoElDia && mismoMomento && norm(e.titulo) === nombre) igual ??= e
    else if (!e.todo_el_dia && !nuevo.todoElDia && a.getTime() < fin && ini < b) cruces.push(e)
  }
  return { igual, cruces }
}

async function crearVoz(q: string, ctx: CtxAgenda, base: Base): Promise<OrdenResultado> {
  const T = textosDe(base.idioma)
  const en = base.idioma === 'en'
  const p = en ? parseEventoEn(q, ctx.ahora) : parseEvento(aEspanol(q), ctx.ahora)
  if (!p.ok) return res(base, false, (!en && p.aviso) || T.AGV_NO_ENTENDI)
  if (p.falta_hora && !p.todo_el_dia) {
    pendiente = { tipo: 'hora', accion: 'agregar', texto: q, base: '', titulo: p.titulo, creado: nowMs(ctx), idioma: base.idioma }
    return res(base, true, (!en && p.aviso) || T.AGV_A_QUE_HORA)
  }
  if (!p.inicio) return res(base, false, T.AGV_FALTA_DIA)
  const b = await ctx.backend()
  const nuevo: EventoNuevo = {
    titulo: p.titulo,
    inicio: new Date(p.inicio),
    fin: p.fin ? new Date(p.fin) : null,
    todoElDia: p.todo_el_dia,
    lugar: p.lugar,
  }
  const dicho = en ? `${p.titulo} · ${horaDicha(nuevo.inicio, 'en')}` : comoHumano(p)
  // Desde el día anterior: un evento que empezó ayer a la noche también se puede cruzar.
  const desde = new Date(nuevo.inicio)
  desde.setHours(0, 0, 0, 0)
  desde.setDate(desde.getDate() - 1)
  const hasta = new Date(nuevo.fin ?? nuevo.inicio)
  hasta.setHours(0, 0, 0, 0)
  hasta.setDate(hasta.getDate() + 1)
  const { igual, cruces } = mirarAntes(nuevo, await b.buscar(desde, hasta))
  if (igual) return res(base, true, fill(T.AGV_YA_ESTABA, { t: igual.titulo }))
  if (cruces.length > 0) {
    pendiente = { tipo: 'cruce', accion: 'agregar', titulo: nuevo.titulo, nuevo, dicho, creado: nowMs(ctx), idioma: base.idioma }
    const otros = cruces.slice(0, 3).map((e) => `«${e.titulo}» (${horaCorta(new Date(e.inicio), base.idioma)})`).join(', ')
    return res(base, true, fill(T.AGV_SE_CRUZA, { otros }))
  }
  await b.crear(nuevo)
  return res(base, true, fill(T.AGV_LISTO, { t: dicho }))
}

const DIAS_EN = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

/** `vista`: 'hoy', 'manana', 'semana', 'proximo' o un día en inglés ('friday'). */
async function listarVoz(vista: string, ctx: CtxAgenda, base: Base): Promise<OrdenResultado> {
  const T = textosDe(base.idioma)
  if (vista === 'proximo') {
    const hasta = new Date(ctx.ahora)
    hasta.setDate(hasta.getDate() + 60)
    const [ev] = await (await ctx.backend()).buscar(ctx.ahora, hasta)
    if (!ev) return res(base, true, T.ORDEN_SIN_PROXIMO)
    const d = new Date(ev.inicio)
    const manana = new Date(ctx.ahora)
    manana.setDate(manana.getDate() + 1)
    const dia =
      d.toDateString() === ctx.ahora.toDateString() ? T.ORDEN_HOY
        : d.toDateString() === manana.toDateString() ? T.ORDEN_MANIANA
          : diaSemana(d, T)
    const cuando = ev.todo_el_dia ? dia : T.ORDEN_A_LAS.replace('{dia}', () => dia).replace('{hora}', () => horaCorta(d, base.idioma))
    return res(base, true, T.ORDEN_PROXIMO.replace('{t}', () => ev.titulo).replace('{cuando}', () => cuando))
  }
  const start = new Date(ctx.ahora)
  start.setHours(0, 0, 0, 0)
  const dow = DIAS_EN.indexOf(vista)
  if (vista === 'manana') start.setDate(start.getDate() + 1)
  else if (dow >= 0) start.setDate(start.getDate() + ((dow - start.getDay() + 7) % 7))
  // El fin se cuenta desde el inicio: a fin de mes, sumarlo aparte dejaba el rango al revés.
  const end = new Date(start)
  end.setDate(end.getDate() + (vista === 'semana' ? 7 : 1))
  const evs = await (await ctx.backend()).buscar(start, end)
  return res(base, true, agenda.fraseListar(evs, dow >= 0 ? diaSemana(start, T) : vista, base.idioma))
}

/** En inglés, si cambia el día se dice antes de confirmar: «Friday at 10:00 AM». */
function cuandoMover(ini: Date, antes: string, idioma: Idioma): string {
  const hora = horaCorta(ini, idioma)
  if (idioma !== 'en' || ini.toDateString() === new Date(antes).toDateString()) return hora
  const T = textosDe(idioma)
  return T.ORDEN_A_LAS.replace('{dia}', () => diaSemana(ini, T)).replace('{hora}', () => hora)
}

async function continuarMover(ev: agenda.Evento, cuando: string, ctx: CtxAgenda, base: Base): Promise<OrdenResultado> {
  const T = textosDe(base.idioma)
  const ini = nuevoInicio(cuando, ev.inicio, ctx.ahora, base.idioma)
  if (!ini) {
    pendiente = { tipo: 'hora', accion: 'mover', texto: cuando, base: ev.inicio, titulo: ev.titulo, id: ev.id, creado: nowMs(ctx), idioma: base.idioma }
    return res(base, true, T.AGV_A_QUE_HORA)
  }
  pendiente = { tipo: 'confirmar', accion: 'mover', id: ev.id, titulo: ev.titulo, inicio: ini, creado: nowMs(ctx), idioma: base.idioma }
  return res(base, true, fill(T.AGV_MUEVO, { t: ev.titulo, h: cuandoMover(ini, ev.inicio, base.idioma) }))
}

async function moverVoz(target: string, cuando: string, ctx: CtxAgenda, base: Base): Promise<OrdenResultado> {
  const T = textosDe(base.idioma)
  if (!norm(target)) return res(base, false, T.AGV_QUE_EVENTO_MOVER)
  const cands = await candidatos(ctx, target)
  if (cands.length === 0) return res(base, false, fill(T.AGV_NO_ENCONTRE, { q: target }))
  if (cands.length > 1) {
    pendiente = { tipo: 'elegir', accion: 'mover', opciones: cands.slice(0, 5), cuando, creado: nowMs(ctx), idioma: base.idioma }
    return res(base, true, fill(T.AGV_HAY_VARIOS, { lista: listaOpciones(cands.slice(0, 5)) }))
  }
  return continuarMover(cands[0]!, cuando, ctx, base)
}

async function borrarVoz(target: string, ctx: CtxAgenda, base: Base): Promise<OrdenResultado> {
  const T = textosDe(base.idioma)
  if (!norm(target)) return res(base, false, T.AGV_QUE_EVENTO_BORRAR)
  const cands = await candidatos(ctx, target)
  if (cands.length === 0) return res(base, false, fill(T.AGV_NO_ENCONTRE, { q: target }))
  if (cands.length > 1) {
    pendiente = { tipo: 'elegir', accion: 'borrar', opciones: cands.slice(0, 5), cuando: '', creado: nowMs(ctx), idioma: base.idioma }
    return res(base, true, fill(T.AGV_HAY_VARIOS, { lista: listaOpciones(cands.slice(0, 5)) }))
  }
  const ev = cands[0]!
  pendiente = { tipo: 'confirmar', accion: 'borrar', id: ev.id, titulo: ev.titulo, creado: nowMs(ctx), idioma: base.idioma }
  return res(base, true, fill(T.AGV_CANCELO, { t: ev.titulo }))
}

function nowMs(ctx: CtxAgenda): number {
  return ctx.ahoraMs ? ctx.ahoraMs() : Date.now()
}

/** Entrada de una orden de agenda (intención agenda_*). */
export async function procesarAgendaVoz(match: IntencionMatch, ctx: CtxAgenda, idioma: Idioma = 'es'): Promise<OrdenResultado> {
  const base = { intent: match.intent, idioma }
  const T = textosDe(idioma)
  switch (match.intent) {
    case 'agenda_crear':
      return crearVoz(match.q, ctx, base)
    case 'agenda_listar':
      return listarVoz(match.extra || 'hoy', ctx, base)
    case 'agenda_mover':
      return moverVoz(match.q, match.extra || '', ctx, base)
    case 'agenda_borrar':
      return borrarVoz(match.q, ctx, base)
    case 'agenda_deshacer': {
      const hecho = await ctx.deshacer()
      return hecho ? res(base, true, T.DESHECHO) : res(base, false, T.CAL_NADA_DESHACER)
    }
    default:
      return res(base, false, T.AGV_NO_ENTENDI)
  }
}

async function ejecutarConfirmada(p: Extract<Pendiente, { tipo: 'confirmar' }>, ctx: CtxAgenda, base: Base): Promise<OrdenResultado> {
  const T = textosDe(base.idioma)
  const b = await ctx.backend()
  if (p.accion === 'borrar') {
    await b.borrar(p.id)
    return res(base, true, fill(T.AGV_CANCELE, { t: p.titulo }))
  }
  const ini = p.inicio ?? new Date()
  await b.mover(p.id, ini)
  return res(base, true, fill(T.AGV_MOVIDO, { t: p.titulo, h: horaCorta(ini, base.idioma) }))
}

function intencionDe(p: Pendiente): IntencionMatch['intent'] {
  if (p.accion === 'agregar') return 'agenda_crear'
  return p.accion === 'borrar' ? 'agenda_borrar' : 'agenda_mover'
}

/**
 * Si hay una pregunta pendiente (sí/no, hora, cuál), esta frase la contesta. null = no era respuesta
 * y la orden sigue su curso normal (una orden nueva cancela lo pendiente).
 */
export async function resolverPendienteAgenda(frase: string, ctx: CtxAgenda): Promise<OrdenResultado | null> {
  const p = pendiente
  if (!p) return null
  if (nowMs(ctx) - p.creado > VENCE_MS) {
    pendiente = null
    return null
  }
  const base = { intent: intencionDe(p), idioma: p.idioma }
  const T = textosDe(p.idioma)
  const palabra = norm(frase).split(' ')[0] ?? ''
  const si = SI.has(palabra)
  const no = NO.has(palabra)
  const nueva = clasificar(frase).intent !== 'desconocido'
  const cancelar = (texto: string): OrdenResultado => {
    pendiente = null
    return res(base, true, texto)
  }

  if (p.tipo === 'confirmar') {
    if (si) {
      pendiente = null
      return ejecutarConfirmada(p, ctx, base)
    }
    if (no) return cancelar(T.AGV_CANCELADO)
    if (nueva) {
      pendiente = null
      return null
    }
    return cancelar(T.AGV_CANCELADO)
  }

  if (p.tipo === 'cruce') {
    pendiente = null
    if (si) {
      await (await ctx.backend()).crear(p.nuevo)
      return res(base, true, fill(T.AGV_LISTO, { t: p.dicho }))
    }
    if (nueva && !no) return null
    return res(base, true, T.AGV_NO_AGENDE)
  }

  if (p.tipo === 'elegir') {
    const ev = elegirOpcion(frase, p.opciones)
    if (ev) {
      pendiente = null
      if (p.accion === 'borrar') return borrarVozConfirmada(ev, ctx, base)
      return continuarMover(ev, p.cuando, ctx, base)
    }
    if (no) return cancelar(T.AGV_CANCELADO)
    if (nueva) {
      pendiente = null
      return null
    }
    return res(base, true, T.AGV_CUAL)
  }

  // tipo 'hora': falta la hora de un alta o de un movimiento
  if (no) return cancelar(T.AGV_NO_AGENDE)
  if (!esHora(frase)) {
    if (nueva) {
      pendiente = null
      return null
    }
    return cancelar(T.AGV_NO_AGENDE)
  }
  pendiente = null
  // «3» solo, en inglés, es «at 3».
  const hora = p.idioma === 'en' && /^\d/.test(frase.trim()) ? `at ${frase}` : frase
  if (p.accion === 'agregar') return crearVoz(`${p.texto} ${hora}`, ctx, base)
  const ini = nuevoInicio(frase, p.base, ctx.ahora, p.idioma)
  if (!ini) return res(base, false, T.AGV_NO_AGENDE)
  pendiente = { tipo: 'confirmar', accion: 'mover', id: p.id ?? 0, titulo: p.titulo, inicio: ini, creado: nowMs(ctx), idioma: p.idioma }
  return res(base, true, fill(T.AGV_MUEVO, { t: p.titulo, h: horaCorta(ini, p.idioma) }))
}

function borrarVozConfirmada(ev: agenda.Evento, ctx: CtxAgenda, base: Base): OrdenResultado {
  const T = textosDe(base.idioma)
  pendiente = { tipo: 'confirmar', accion: 'borrar', id: ev.id, titulo: ev.titulo, creado: nowMs(ctx), idioma: base.idioma }
  return res(base, true, fill(T.AGV_CANCELO, { t: ev.titulo }))
}
