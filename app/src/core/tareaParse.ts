/**
 * Parse de tarea hablada (voice-first). Puerto acotado de flow_lexa.tarea_parse.
 * Defaults: hoy todo el día, p2, sin responsable.
 */

export type TareaParseada = {
  ok: boolean
  texto: string
  aviso: string
  prioridad: string
  inicio: string | null
  todo_el_dia: boolean
  falta_hora: boolean
  frase: string
}

const RE_PREFIJO =
  /^(?:(?:agreg[\wáéíóú]+|anot[\wáéíóú]+|sum[\wáéíóú]+|pon[\wáéíóú]+|cre[\wáéíóú]+|apunt[\wáéíóú]+|arm[\wáéíóú]+|hac[\wáéíóú]+)\s+)?(?:(?:me|le)\s+)?(?:una\s+|la\s+|nueva\s+)*tarea(?:\s+(?:de|para|que))?\s*/i

const RE_VARIAS =
  /^(?:(?:agreg[\wáéíóú]+|anot[\wáéíóú]+|sum[\wáéíóú]+|pon[\wáéíóú]+|cre[\wáéíóú]+)\s+)?(?:(?:me|le)\s+)?(\d+|dos|tres|cuatro|cinco)\s+tareas\b[\s:,]*(.+)$/i

const NUM: Record<string, number> = {
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
}

function cap(s: string): string {
  if (!s) return s
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function hoyInicio(ahora: Date): string {
  const d = new Date(ahora)
  d.setHours(0, 0, 0, 0)
  return d.toISOString()
}

export function parseTarea(texto: string, ahora: Date = new Date()): TareaParseada {
  const frase = texto || ''
  let bruto = frase.trim()
  if (!bruto) {
    return {
      ok: false,
      texto: '',
      aviso: 'No entendí la tarea.',
      prioridad: 'p2',
      inicio: null,
      todo_el_dia: false,
      falta_hora: false,
      frase,
    }
  }
  bruto = bruto.replace(RE_PREFIJO, '').trim()
  bruto = bruto.replace(/^(?:de|para|que)\s+/i, '').trim()
  if (!bruto) {
    return {
      ok: false,
      texto: '',
      aviso: 'No entendí la tarea.',
      prioridad: 'p2',
      inicio: null,
      todo_el_dia: false,
      falta_hora: false,
      frase,
    }
  }
  const tit = cap(bruto.replace(/^./, (c) => c.toLowerCase()) === bruto.toLowerCase() ? bruto : bruto)
  const textoFinal = /[a-záéíóúñ]/i.test(tit.charAt(0)) ? cap(tit) : tit
  return {
    ok: true,
    texto: textoFinal,
    aviso: '',
    prioridad: 'p2',
    inicio: hoyInicio(ahora),
    todo_el_dia: true,
    falta_hora: true,
    frase,
  }
}

export function parseTareas(
  texto: string,
  ahora: Date = new Date(),
): {
  ok: boolean
  varias: boolean
  tareas: TareaParseada[]
  aviso: string
  texto: string
  n: number
} {
  const bruto = (texto || '').trim()
  if (!bruto) {
    return {
      ok: false,
      varias: false,
      tareas: [],
      aviso: 'No entendí la tarea.',
      texto: texto || '',
      n: 0,
    }
  }
  const m = bruto.match(RE_VARIAS)
  if (m) {
    const nRaw = (m[1] || '').toLowerCase()
    const nEsp = NUM[nRaw] ?? ( /^\d+$/.test(nRaw) ? Number.parseInt(nRaw, 10) : null)
    const resto = (m[2] || '').trim()
    const items = resto
      .split(/\s*(?:,| y )\s*/i)
      .map((x) => x.trim())
      .filter(Boolean)
    const tareas = items.map((it) => parseTarea(it, ahora)).filter((t) => t.ok)
    let aviso = ''
    if (nEsp != null && nEsp !== tareas.length && tareas.length) {
      aviso = `Dijiste ${nEsp} y anoté ${tareas.length}.`
    }
    return {
      ok: tareas.length > 0,
      varias: tareas.length > 1,
      tareas,
      aviso: tareas.length ? aviso : 'No entendí las tareas.',
      texto: texto || '',
      n: tareas.length,
    }
  }
  const una = parseTarea(bruto, ahora)
  return {
    ok: una.ok,
    varias: false,
    tareas: una.ok ? [una] : [],
    aviso: una.aviso || (una.ok ? '' : 'No entendí la tarea.'),
    texto: texto || '',
    n: una.ok ? 1 : 0,
  }
}

/** Extrae el cuerpo de "agregá una tarea de comprar pan". */
export function cuerpoTarea(texto: string): string {
  let t = (texto || '').trim()
  t = t.replace(RE_PREFIJO, '').trim()
  t = t.replace(/^(?:de|para|que)\s+/i, '').trim()
  t = t.replace(/^nueva\s+tarea\b[\s:,]*/i, '').trim()
  const tengo = t.match(/(?:que\s+)?tengo que\s+(.+)$/i)
  if (tengo) return (tengo[1] || '').trim()
  return t
}
