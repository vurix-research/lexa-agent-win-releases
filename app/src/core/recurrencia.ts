/** Reglas de repetición. Puerto de flow_lexa.recurrencia (RRULE acotado). */

export const DOW_RRULE: Record<number, string> = {
  0: 'MO',
  1: 'TU',
  2: 'WE',
  3: 'TH',
  4: 'FR',
  5: 'SA',
  6: 'SU',
}

export const RRULE_DOW: Record<string, number> = {
  MO: 0,
  TU: 1,
  WE: 2,
  TH: 3,
  FR: 4,
  SA: 5,
  SU: 6,
}

export const DIAS_NOM = [
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
  'domingo',
] as const

export type Regla = {
  freq: 'daily' | 'weekly' | 'monthly'
  interval: number
  byweekday?: number[]
  bymonthday?: number
}

export function parseRrule(s: string): Regla | Record<string, never> {
  const bruto = String(s || '').trim()
  if (!bruto) return {}
  const partes: Record<string, string> = {}
  for (const bit of bruto.split(';')) {
    if (!bit.includes('=')) continue
    const i = bit.indexOf('=')
    const k = bit.slice(0, i).trim().toUpperCase()
    const v = bit.slice(i + 1).trim()
    partes[k] = v
  }
  const freq = (partes.FREQ || '').toUpperCase()
  if (freq !== 'DAILY' && freq !== 'WEEKLY' && freq !== 'MONTHLY') return {}
  let interval = 1
  try {
    interval = Math.max(1, Number.parseInt(partes.INTERVAL || '1', 10) || 1)
  } catch {
    interval = 1
  }
  const out: Regla = {
    freq: freq.toLowerCase() as Regla['freq'],
    interval,
  }
  const byday = partes.BYDAY || ''
  if (byday) {
    const dias: number[] = []
    for (const d of byday.split(',')) {
      const u = d.trim().toUpperCase()
      if (u in RRULE_DOW) dias.push(RRULE_DOW[u]!)
    }
    if (dias.length) out.byweekday = [...new Set(dias)].sort((a, b) => a - b)
  }
  const bymd = partes.BYMONTHDAY
  if (bymd != null && String(bymd).trim() !== '') {
    const n = Number.parseInt(bymd, 10)
    if (Number.isFinite(n)) out.bymonthday = n
  }
  return out
}

export function aRrule(regla: Regla | string | null | undefined): string {
  if (!regla) return ''
  if (typeof regla === 'string') return regla.trim()
  const freq = (regla.freq || '').toUpperCase()
  if (freq !== 'DAILY' && freq !== 'WEEKLY' && freq !== 'MONTHLY') return ''
  const bits = [`FREQ=${freq}`, `INTERVAL=${Number.parseInt(String(regla.interval || 1), 10) || 1}`]
  const wd = regla.byweekday
  if (wd && wd.length) {
    bits.push('BYDAY=' + wd.map((d) => DOW_RRULE[d]).join(','))
  }
  if (regla.bymonthday != null) {
    bits.push(`BYMONTHDAY=${Number.parseInt(String(regla.bymonthday), 10)}`)
  }
  return bits.join(';')
}

export function textoHumano(regla: Regla | string | null | undefined): string {
  const d =
    typeof regla === 'string' ? parseRrule(regla) : { ...(regla || {}) }
  if (!d || !('freq' in d) || !d.freq) return ''
  const freq = d.freq
  const n = Number.parseInt(String(d.interval || 1), 10) || 1
  if (freq === 'daily') {
    if (n === 1) return 'todos los días'
    return `cada ${n} días`
  }
  if (freq === 'weekly') {
    const dias = ((d as Regla).byweekday || [])
      .filter((i) => i >= 0 && i <= 6)
      .map((i) => DIAS_NOM[i]!)
    if (n === 1 && dias.length) {
      if (dias.length === 1) return `todos los ${dias[0]}`
      if (dias.length === 2) return `todos los ${dias[0]} y ${dias[1]}`
      return 'todos los ' + dias.slice(0, -1).join(', ') + ' y ' + dias[dias.length - 1]
    }
    if (n === 1) return 'cada semana'
    if (n === 2) return 'cada 2 semanas'
    return `cada ${n} semanas`
  }
  if (freq === 'monthly') {
    const day = (d as Regla).bymonthday
    if (day === -1) return 'fin de mes'
    if (day) return `cada ${day} del mes`
    return 'cada mes'
  }
  return ''
}

function addMonths(d: Date, n: number, day: number): Date {
  const y0 = d.getFullYear()
  let m = d.getMonth() + n
  let y = y0
  while (m > 11) {
    m -= 12
    y += 1
  }
  while (m < 0) {
    m += 12
    y -= 1
  }
  const last = new Date(y, m + 1, 0).getDate()
  const dd = day === -1 ? last : Math.min(Math.max(1, day), last)
  const out = new Date(d)
  out.setFullYear(y, m, dd)
  return out
}

/** Próxima ocurrencia estrictamente después de `desde`. */
export function siguiente(rrule: string, desde: Date): Date | null {
  const d = parseRrule(rrule)
  if (!('freq' in d) || !d.freq) return null
  const base = new Date(desde)
  if (!Number.isFinite(base.getTime())) return null
  const n = Math.max(1, Number(d.interval) || 1)
  if (d.freq === 'daily') {
    const nxt = new Date(base)
    nxt.setDate(nxt.getDate() + n)
    return nxt
  }
  if (d.freq === 'weekly') {
    const wds = d.byweekday || []
    if (!wds.length) {
      const nxt = new Date(base)
      nxt.setDate(nxt.getDate() + 7 * n)
      return nxt
    }
    for (let i = 1; i <= 8 * n + 8; i++) {
      const cand = new Date(base)
      cand.setDate(cand.getDate() + i)
      const wd = (cand.getDay() + 6) % 7 // lunes=0 como Python weekday
      if (!wds.includes(wd)) continue
      if (n <= 1) return cand
      if (wds.length === 1) {
        const days = Math.round((cand.getTime() - base.getTime()) / 86400000)
        if (days % (7 * n) === 0) return cand
        continue
      }
      return cand
    }
    return null
  }
  if (d.freq === 'monthly') {
    let day = d.bymonthday
    if (day == null) day = base.getDate()
    let nxt = addMonths(base, n, day)
    if (nxt.getTime() <= base.getTime()) nxt = addMonths(base, n + 1, day)
    return nxt
  }
  return null
}

const DIAS_RE =
  'lunes|martes|miercoles|miércoles|jueves|viernes|sabado|sábado|domingo'

const DIAS_MAP: Record<string, number> = {
  lunes: 0,
  martes: 1,
  miercoles: 2,
  jueves: 3,
  viernes: 4,
  sabado: 5,
  domingo: 6,
}

function stripAccents(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '')
}

/** Saca la regla del texto. Devuelve rrule, texto humano y resto. */
export function extraer(texto: string): { rrule: string; textoHumano: string; resto: string } {
  const original = texto || ''
  const low = original
  const spans: Array<[number, number]> = []
  let regla: Regla | null = null

  const mark = (m: RegExpExecArray) => {
    spans.push([m.index, m.index + m[0].length])
  }

  let m = /\b(?:a\s+)?fin\s+de\s+mes\b|\búltimo\s+día\s+del\s+mes\b/gi.exec(low)
  if (m) {
    mark(m)
    regla = { freq: 'monthly', interval: 1, bymonthday: -1 }
  }

  if (!regla) {
    m = /\bcada\s+mes\b/gi.exec(low)
    if (m) {
      mark(m)
      regla = { freq: 'monthly', interval: 1 }
    }
  }
  if (!regla) {
    m = /\bcada\s+semana\b|\bsemanal(?:mente)?\b/gi.exec(low)
    if (m) {
      mark(m)
      regla = { freq: 'weekly', interval: 1 }
    }
  }
  if (!regla) {
    m = /\btodos\s+los\s+días\b|\bcada\s+día\b/gi.exec(low)
    if (m) {
      mark(m)
      regla = { freq: 'daily', interval: 1 }
    }
  }
  if (!regla) {
    const re = new RegExp(
      `\\b(?:todos\\s+los|los|cada)\\s+(${DIAS_RE})(?:\\s*(?:,|y)\\s*(?:los\\s+)?(?:${DIAS_RE}))*\\b`,
      'gi',
    )
    m = re.exec(low)
    if (m) {
      mark(m)
      const nombres = m[0].match(new RegExp(DIAS_RE, 'gi')) || []
      const wds: number[] = []
      for (const nom of nombres) {
        const k = stripAccents(nom.toLowerCase())
        if (k in DIAS_MAP) wds.push(DIAS_MAP[k]!)
      }
      if (wds.length) {
        regla = { freq: 'weekly', interval: 1, byweekday: [...new Set(wds)].sort((a, b) => a - b) }
      }
    }
  }

  if (!regla) {
    return { rrule: '', textoHumano: '', resto: original }
  }
  const chars = [...original]
  for (const [a, z] of spans) {
    for (let i = Math.max(0, a); i < Math.min(z, chars.length); i++) chars[i] = ' '
  }
  const resto = chars.join('').replace(/\s+/g, ' ').trim()
  const rr = aRrule(regla)
  return { rrule: rr, textoHumano: textoHumano(regla), resto }
}
