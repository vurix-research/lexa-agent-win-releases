/**
 * Parse local de evento hablado (sin IA). Puerto acotado de flow_lexa.cal_parse.
 */

export type EventoParseado = {
  ok: boolean
  titulo: string
  inicio: string | null
  fin: string | null
  lugar: string
  todo_el_dia: boolean
  falta_hora: boolean
  ambiguo: boolean
  aviso: string
  texto: string
}

const DIAS: Record<string, number> = {
  domingo: 0,
  lunes: 1,
  martes: 2,
  miercoles: 3,
  jueves: 4,
  viernes: 5,
  sabado: 6,
}

function strip(s: string): string {
  return (s || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function cap(s: string): string {
  if (!s) return 'Evento'
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function addDays(d: Date, n: number): Date {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}

function nextDow(ahora: Date, dow: number): Date {
  const d = new Date(ahora)
  d.setHours(0, 0, 0, 0)
  const cur = d.getDay()
  let delta = (dow - cur + 7) % 7
  if (delta === 0) delta = 7
  return addDays(d, delta)
}

function aplicarHora(dia: Date, h: number, mi: number): Date {
  const x = new Date(dia)
  x.setHours(h, mi, 0, 0)
  return x
}

/** Parse simplificado: hoy/mañana/pasado mañana/día de semana + hora opcional. */
export function parseEvento(texto: string, ahora: Date = new Date()): EventoParseado {
  const frase = texto || ''
  let t = strip(frase)
  if (!t) {
    return {
      ok: false,
      titulo: '',
      inicio: null,
      fin: null,
      lugar: '',
      todo_el_dia: false,
      falta_hora: false,
      ambiguo: false,
      aviso: 'No entendí. Decime título y cuándo.',
      texto: frase,
    }
  }
  // quitar verbos de agendar
  t = t
    .replace(
      /^(?:agend\w*|anot\w*|agreg\w*|pone(?:me|le)?|pon|crear?\s+evento|nuevo\s+evento)\s+/,
      '',
    )
    .replace(/^(?:(?:en|al|a)\s+(?:(?:el|mi|la)\s+)?)?(?:calendario|agenda)\s+/, '')
    .replace(/(?:\s+y)?\s+(?:agendalo|agendala|agendame|anotalo|anotala|agregalo|agregala)$/, '')
    .trim()

  let dia: Date | null = null
  let resto = t

  if (/\bhoy\b/.test(t)) {
    dia = new Date(ahora)
    dia.setHours(0, 0, 0, 0)
    resto = resto.replace(/\bhoy\b/, ' ').trim()
  } else if (/\bpasado\s+manana\b/.test(t)) {
    dia = addDays(ahora, 2)
    dia.setHours(0, 0, 0, 0)
    resto = resto.replace(/\bpasado\s+manana\b/, ' ').trim()
  } else if (/\bmanana\b/.test(t)) {
    dia = addDays(ahora, 1)
    dia.setHours(0, 0, 0, 0)
    resto = resto.replace(/\bmanana\b/, ' ').trim()
  } else {
    for (const [nom, dow] of Object.entries(DIAS)) {
      const re = new RegExp(`\\b(?:el\\s+)?${nom}\\b`)
      if (re.test(t)) {
        dia = nextDow(ahora, dow)
        resto = resto.replace(re, ' ').trim()
        break
      }
    }
  }

  const hm = resto.match(
    /\b(?:a\s+las?\s+)?(\d{1,2})(?:[:h](\d{2}))?\s*(?:hs|horas?)?\b/,
  )
  let hora: number | null = null
  let minutos = 0
  if (hm) {
    hora = Number.parseInt(hm[1] || '0', 10)
    minutos = Number.parseInt(hm[2] || '0', 10)
    if (hora >= 0 && hora <= 23) {
      resto = resto.replace(hm[0], ' ').trim()
    } else {
      hora = null
    }
  }

  resto = resto
    .replace(/\b(?:a\s+las?|en\s+el|en\s+la|del|de\s+la|de|el|la|un|una|al|a)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  const titulo = cap(resto || 'Evento')

  if (!dia) {
    if (titulo && titulo !== 'Evento') {
      return {
        ok: true,
        titulo,
        inicio: null,
        fin: null,
        lugar: '',
        todo_el_dia: false,
        falta_hora: true,
        ambiguo: false,
        aviso: '¿A qué hora?',
        texto: frase,
      }
    }
    return {
      ok: false,
      titulo: '',
      inicio: null,
      fin: null,
      lugar: '',
      todo_el_dia: false,
      falta_hora: false,
      ambiguo: false,
      aviso: "No entendí la fecha. Probá con 'mañana a las 10'.",
      texto: frase,
    }
  }

  if (hora == null) {
    return {
      ok: true,
      titulo,
      inicio: dia.toISOString(),
      fin: null,
      lugar: '',
      todo_el_dia: false,
      falta_hora: true,
      ambiguo: false,
      aviso: '¿A qué hora?',
      texto: frase,
    }
  }

  // 1-6 sin am/pm → tarde (como voz rioplatense informal)
  let h = hora
  if (h >= 1 && h <= 6) h += 12
  const inicio = aplicarHora(dia, h, minutos)
  const fin = new Date(inicio)
  fin.setHours(fin.getHours() + 1)
  return {
    ok: true,
    titulo,
    inicio: inicio.toISOString(),
    fin: fin.toISOString(),
    lugar: '',
    todo_el_dia: false,
    falta_hora: false,
    ambiguo: false,
    aviso: '',
    texto: frase,
  }
}

export function comoHumano(p: EventoParseado): string {
  if (!p.ok) return p.aviso || 'No entendí el evento.'
  if (p.falta_hora) return `${p.titulo} · ¿a qué hora?`
  if (!p.inicio) return p.titulo
  const d = new Date(p.inicio)
  const hora = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  return `${p.titulo} · ${hora}`
}

const DIAS_EN = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const NUMEROS_EN: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 }
const HORA_EN = `(\\d{1,2}|${Object.keys(NUMEROS_EN).join('|')})(?::(\\d{2}))?`

export type CuandoEn = { resto: string; dia: Date | null; hora: number | null; minutos: number }

/**
 * Separa el «cuándo» en inglés (tomorrow, on Friday, at 1 pm) del resto, sin tocar las mayúsculas
 * de lo que queda. Sin am/pm: de 1 a 6 es de tarde, como en español.
 */
export function partirCuandoEn(texto: string, ahora: Date = new Date()): CuandoEn {
  let resto = ` ${texto.replace(/\b([ap])\.\s?m\.?/gi, '$1m')} `
  const sacar = (re: RegExp): RegExpMatchArray | null => {
    const m = resto.match(re)
    if (m) resto = resto.replace(m[0], ' ')
    return m
  }
  const hoy = new Date(ahora)
  hoy.setHours(0, 0, 0, 0)

  let parte = ''
  const franja = sacar(/\s(?:in the|this) (morning|afternoon|evening)(?![\w'’])/i)
  if (franja) parte = franja[1]!.toLowerCase()

  let dia: Date | null = null
  if (sacar(/\s(?:(?:on|for) )?(?:the )?day after tomorrow(?![\w'’])/i)) dia = addDays(hoy, 2)
  else if (sacar(/\s(?:for )?tomorrow(?![\w'’])/i)) dia = addDays(hoy, 1)
  else {
    const h = sacar(/\s(?:for )?(today|tonight)(?![\w'’])/i)
    if (h) {
      dia = hoy
      if (h[1]!.toLowerCase() === 'tonight') parte = 'evening'
    } else {
      const d = sacar(new RegExp(`\\s(?:(?:on|this|next|for) )?(${DIAS_EN.join('|')})(?![\\w'’])`, 'i'))
      if (d) dia = nextDow(ahora, DIAS_EN.indexOf(d[1]!.toLowerCase()))
    }
  }

  let hora: number | null = null
  let minutos = 0
  const medio = sacar(/\s(?:(?:at|for) )?(noon|midnight)(?![\w'’])/i)
  if (medio) hora = medio[1]!.toLowerCase() === 'noon' ? 12 : 0
  else {
    const m =
      sacar(new RegExp(`\\s(?:(?:at|for) )?${HORA_EN}\\s?(am|pm|o'clock)(?![\\w'’])`, 'i')) ??
      sacar(new RegExp(`\\sat ${HORA_EN}()(?![\\w'’])`, 'i')) ??
      sacar(/\s(\d{1,2}):(\d{2})()(?!\w)/)
    if (m) {
      let h = NUMEROS_EN[m[1]!.toLowerCase()] ?? Number(m[1])
      const sufijo = (m[3] || '').toLowerCase()
      minutos = Number(m[2] || 0)
      if (sufijo === 'pm') h = (h % 12) + 12
      else if (sufijo === 'am') h %= 12
      else if (h >= 1 && h <= 11 && (parte === 'afternoon' || parte === 'evening' || (h <= 6 && parte !== 'morning'))) h += 12
      if (h <= 23 && minutos <= 59) hora = h
    }
  }
  resto = resto.replace(/\s+/g, ' ').replace(/^[\s,.:;]+|[\s,.:;]+$/g, '')
  return { resto, dia, hora, minutos }
}

/** Como parseEvento, para frases en inglés: conserva las mayúsculas que dijo la persona. */
export function parseEventoEn(texto: string, ahora: Date = new Date()): EventoParseado {
  const c = partirCuandoEn(texto, ahora)
  const titulo = cap(
    c.resto
      .replace(/^(?:schedule|book|add|create|put|set up|make)\b\s*/i, '')
      .replace(/\s*\b(?:to|on|in) (?:my |the )?(?:google )?(?:calendar|agenda|schedule)\b/i, '')
      .replace(/^(?:(?:an?|the)\s+)?(?:new\s+)?(?:(?:calendar )?event\s+(?:called|named|for)\s+)?/i, '')
      .replace(/^(?:an?|the)\s+/i, '')
      .trim() || 'Event',
  )
  const base = { ok: true, titulo, inicio: null, fin: null, lugar: '', todo_el_dia: false, falta_hora: true, ambiguo: false, aviso: '', texto }
  if (!c.dia && titulo === 'Event') return { ...base, ok: false, falta_hora: false }
  if (!c.dia || c.hora == null) return { ...base, inicio: c.dia ? c.dia.toISOString() : null }
  const inicio = aplicarHora(c.dia, c.hora, c.minutos)
  const fin = new Date(inicio)
  fin.setHours(fin.getHours() + 1)
  return { ...base, inicio: inicio.toISOString(), fin: fin.toISOString(), falta_hora: false }
}
