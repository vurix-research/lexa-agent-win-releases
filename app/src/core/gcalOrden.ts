/**
 * Ordenar el calendario (puerto de flow_lexa.gcal.proponer_orden).
 * Limpiezas locales (duplicados, títulos confusos, choques, sin hora) y, opcional, la propuesta de Claude.
 * Nada se aplica solo: la UI muestra las propuestas y el usuario marca cuáles aplicar.
 */
import { T } from './textos.js'
import type { EventoGcal } from './gcal.js'

export type TipoPropuesta = 'duplicado' | 'titulo' | 'choque' | 'sin_hora' | 'revisar'

export type Propuesta = {
  id: string
  tipo: TipoPropuesta | string
  texto: string
  /** 'borrar' pide confirmación al aplicar; 'revisar' solo avisa. */
  accion: 'borrar' | 'revisar'
  eventId: string
  calendarId: string
  otroId?: string
  ia?: boolean
}

const CONFUSOS = ['evento', 'busy', 'ocupado', 'untitled', 'sin título', 'sin titulo']

function normTitulo(s: string): string {
  return s.replace(/\s+/g, ' ').trim()
}

function hora16(iso: string): string {
  // Igual que Linux: se compara fecha y hora hasta el minuto.
  return iso.slice(0, 16)
}

export function proponerLocal(eventos: EventoGcal[]): Propuesta[] {
  const props: Propuesta[] = []
  const vistos = new Map<string, EventoGcal>()
  for (const e of eventos) {
    const k = `${normTitulo(e.titulo).toLowerCase()}|${hora16(e.inicio)}|${hora16(e.fin)}`
    if (vistos.has(k)) {
      props.push({
        id: `dup:${e.calendarId}:${e.id}`,
        tipo: 'duplicado',
        texto: T.CAL_DUPLICADO.replace('{titulo}', normTitulo(e.titulo)),
        accion: 'borrar',
        eventId: e.id,
        calendarId: e.calendarId,
      })
    } else {
      vistos.set(k, e)
    }
    const tit = normTitulo(e.titulo)
    if (tit.length < 3 || CONFUSOS.includes(tit.toLowerCase())) {
      props.push({
        id: `tit:${e.calendarId}:${e.id}`,
        tipo: 'titulo',
        texto: T.CAL_TITULO_CONFUSO.replace('{titulo}', tit || T.CAL_VACIO_PAREN),
        accion: 'revisar',
        eventId: e.id,
        calendarId: e.calendarId,
      })
    }
    if (e.todoElDia) {
      props.push({
        id: `hora:${e.calendarId}:${e.id}`,
        tipo: 'sin_hora',
        texto: T.CAL_SIN_HORA_EV.replace('{titulo}', tit || T.CAL_VACIO_PAREN),
        accion: 'revisar',
        eventId: e.id,
        calendarId: e.calendarId,
      })
    }
  }
  const conHora = eventos.filter((e) => !e.todoElDia)
  for (let i = 0; i < conHora.length; i++) {
    for (let j = i + 1; j < conHora.length; j++) {
      const a = conHora[i]!
      const b = conHora[j]!
      if (a.inicio < b.fin && b.inicio < a.fin) {
        props.push({
          id: `choque:${a.calendarId}:${a.id}:${b.id}`,
          tipo: 'choque',
          texto: T.CAL_CHOQUE.replace('{a}', normTitulo(a.titulo)).replace('{b}', normTitulo(b.titulo)),
          accion: 'revisar',
          eventId: a.id,
          calendarId: a.calendarId,
          otroId: b.id,
        })
      }
    }
  }
  return props
}

/** Lo que se le manda a Claude: solo títulos y horarios, nunca descripciones ni lugares. */
export function promptOrdenIa(eventos: EventoGcal[]): { system: string; user: string } {
  const lineas = eventos.slice(0, 40).map((e) => {
    const cuando = e.todoElDia ? `${e.inicio.slice(0, 10)} (día completo)` : `${e.inicio} → ${e.fin}`
    return `${cuando} | ${normTitulo(e.titulo)} [${e.id}]`
  })
  const system =
    'Proponé limpiezas de calendario. Respondé solo un JSON lista de objetos ' +
    '{"id","tipo","texto","accion","event_id"}. Tipos: duplicado, titulo, choque, sin_hora. ' +
    'accion: "borrar" o "revisar". No inventes event_id: usá solo los ids entre corchetes.'
  return { system, user: lineas.join('\n') || '(vacío)' }
}

/** Valida la respuesta de Claude: descarta ids que no existen. Nunca confía en el texto crudo. */
export function parsearPropuestasIa(
  bruto: string,
  eventos: EventoGcal[],
): { propuestas: Propuesta[]; error: string } {
  let items: unknown
  try {
    items = JSON.parse(bruto)
  } catch {
    return { propuestas: [], error: T.CAL_IA_NO_JSON }
  }
  if (!Array.isArray(items)) return { propuestas: [], error: T.CAL_IA_NO_LISTA }
  const porId = new Map(eventos.map((e) => [e.id, e]))
  const out: Propuesta[] = []
  for (const it of items) {
    if (!it || typeof it !== 'object') continue
    const r = it as Record<string, unknown>
    const ev = porId.get(String(r.event_id ?? ''))
    if (!ev) continue
    out.push({
      id: `ia:${ev.calendarId}:${ev.id}:${out.length}`,
      tipo: String(r.tipo || 'revisar'),
      texto: String(r.texto || '').slice(0, 200),
      accion: r.accion === 'borrar' ? 'borrar' : 'revisar',
      eventId: ev.id,
      calendarId: ev.calendarId,
      ia: true,
    })
  }
  return { propuestas: out, error: '' }
}

/** Estimación del costo de la llamada (tokens de títulos + respuesta corta), para el aviso antes de pedir. */
export function tokensEstimados(prompt: { system: string; user: string }): { entrada: number; salida: number } {
  const chars = prompt.system.length + prompt.user.length
  return { entrada: Math.ceil(chars / 4), salida: 400 }
}
