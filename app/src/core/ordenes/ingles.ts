/**
 * Reglas locales para frases en inglés. Solo se prueban cuando la frase es en inglés (idioma.ts),
 * así el español sigue igual. null = siguen las reglas de siempre (abrir, cuentas, mover, borrar…).
 */
import { pedidoCompu } from './compu.js'
import type { IntencionMatch } from './tipos.js'

/** Sin puntuación final ni cortesías, con las contracciones abiertas y las mayúsculas como se dijeron. */
export function limpiarIngles(frase: string): string {
  return (frase || '')
    .replace(/[’]/g, "'")
    .replace(/\b([ap])\.\s?m\./gi, '$1m')
    .replace(/\b(what|where|how|that)'s\b/gi, '$1 is')
    .replace(/\bi've\b/gi, 'I have')
    .replace(/^\s*(?:hey\s+)?lexa\b[\s,]*/i, '')
    .replace(/^\s*(?:please|can you|could you)\b[\s,]*/i, '')
    .replace(/[\s,]*\bplease\b(?=[.!?]*\s*$)/i, '')
    .replace(/[.!?]+\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const DIA = 'today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday'
const LISTA = '(?:tasks?(?: list)?|to[ -]?dos?(?: list)?|list)'

export function clasificarIngles(frase: string): IntencionMatch | null {
  const t = limpiarIngles(frase)
  const n = t.toLowerCase()
  const es = (intent: IntencionMatch['intent'], q = '', extra = ''): IntencionMatch => ({ intent, q, extra, local: true })
  let m: RegExpMatchArray | null

  m = t.match(/^(?:take|make|add|write)(?: down)? (?:a )?note\b(?: saying| that| to)?[\s:,]*(.*)$/i)
  if (m) return es('nota_cerebro', m[1]!.trim())

  // Completar una tarea
  m =
    t.match(/^mark (?:the )?(?:task )?(.+?) (?:as )?(?:done|complete|completed|finished)$/i) ??
    t.match(/^(?:complete|finish|check off|cross off) (?:the )?(?:task )?(.+)$/i) ??
    t.match(/^i (?:have )?(?:already |just )(?:bought|did|sent|called|finished|done|paid|made) (?:the )?(.+)$/i)
  if (m) return es('tarea_completar', m[1]!.trim())

  // Listar tareas
  if (
    /^(?:what tasks do i have|what are my tasks|(?:show|list|read)(?: me)? (?:my )?tasks|my tasks|what do i have to do|what is on my (?:to[ -]?do|task) list)(?: for)?(?: today| tomorrow)?$/.test(n)
  ) {
    return es('tarea_listar', '', n.endsWith('tomorrow') ? 'proximas' : 'hoy')
  }

  // Crear tarea o recordatorio
  m = t.match(new RegExp(`^(?:add|put) (.+?) (?:to|on) (?:(?:my|the) )?${LISTA}$`, 'i'))
  if (m) return es('tarea_crear', m[1]!)
  m = t.match(/^(?:(?:add|create|make) (?:a )?(?:new )?|new )task\b(?: to| for| called)?[\s:,]+(.+)$/i)
  if (m) return es('tarea_crear', m[1]!)
  m = t.match(/^remind me to (.+)$/i)
  if (m) return es('tarea_crear', m[1]!, 'recordar')

  // «Call the accountant tomorrow at 10»: con cuándo, va a la agenda.
  if (new RegExp(`^call (?!it\\b).+?\\b(?:(?:${DIA})\\b|at \\d)`, 'i').test(t)) return es('agenda_crear', t)

  // Clima: la ciudad va después de «in»
  if (/\b(?:weather|forecast|will it (?:rain|snow)|is it (?:going to )?(?:rain|snow)(?:ing)?|how (?:hot|cold|warm) is it|temperature (?:in|outside))\b/.test(n)) {
    const sinCuando = t.replace(/\s+(?:for )?(?:today|tomorrow|tonight|right now|now|this week)\b/gi, '')
    const ciudad = sinCuando.match(/\bin ([\p{L} .,'-]{2,40})$/iu)?.[1]?.replace(/,.*$/, '').trim() ?? ''
    return es('clima', ciudad, /\btomorrow\b/.test(n) ? 'manana' : '')
  }

  if (/^what (?:time is it|is the time)(?: right)?(?: now)?$/.test(n)) return es('hora')
  if (/^what (?:is (?:the |today's )?date|day is (?:it|today)|is today's date)(?: today)?$/.test(n)) return es('fecha')

  if (pedidoCompu(t)) return es('compu', t)

  // Agenda: lo próximo, o un día
  if (/^(?:what|when) is my next (?:meeting|event|appointment)$/.test(n)) return es('agenda_listar', '', 'proximo')
  if (/^(?:what (?:do i have|have i got|is)|do i have (?:anything|any meetings|any events)|show(?: me)? my)\b/.test(n)) {
    const dia = n.match(new RegExp(`\\b(${DIA})\\b`))?.[1]
    const agenda = /\b(?:calendar|agenda|schedule|meetings|events)\b/.test(n)
    // «what is … today» sin hablar de la agenda no es de la agenda.
    if (!n.startsWith('what is') || agenda) {
      if (/\bthis week\b/.test(n)) return es('agenda_listar', '', 'semana')
      if (dia) return es('agenda_listar', '', dia === 'today' ? 'hoy' : dia === 'tomorrow' ? 'manana' : dia)
      if (agenda) return es('agenda_listar', '', 'hoy')
    }
  }

  // Agendar (mover, borrar y deshacer los toma clasificar)
  if (/^(?:schedule|book)\b/.test(n) || /^(?:add|create|put|set up|new)\b.*\b(?:meeting|appointment|event|call|calendar|lunch|dinner)\b/.test(n)) {
    return es('agenda_crear', t)
  }
  return null
}
