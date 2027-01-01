/**
 * Agenda por link iCal (secreto de Google, Outlook o iCloud). Solo lectura.
 * Puerto de flow_lexa.calendario (parsear_ics, expandir_evento, ocurrencias) y de
 * flow_lexa.agenda (reglas de host, webcal, tamaño y caché). Sin red acá: la descarga
 * vive en src/main/calendarioIcal.ts.
 */

import { icalLocalE2E } from './e2e.js'

export const HOSTS_DEFAULT = [
  'calendar.google.com',
  'outlook.live.com',
  'outlook.office365.com',
  'outlook.office.com',
] as const
/** iCloud reparte los calendarios públicos en pNN-caldav.icloud.com: cualquier subdominio. */
export const SUFIJOS_DEFAULT = ['.icloud.com'] as const
export const TIMEOUT_MS = 10_000
export const CACHE_MAX_MS = 30 * 60 * 1000
export const MAX_ICS_BYTES = 2 * 1024 * 1024
export const MAX_OCURRENCIAS = 400
const MAX_URL_CHARS = 2048
const MAX_PASOS = 20_000

export type VEvento = {
  titulo: string
  inicio: number
  fin: number
  lugar: string
  enlace: string
  uid: string
  rrule: string
  exdates: number[]
  todoElDia: boolean
}

export type Ocurrencia = {
  titulo: string
  inicio: number
  fin: number
  lugar: string
  enlace: string
  uid: string
  todoElDia: boolean
}

type Params = Record<string, string>

function desplegar(texto: string): string[] {
  const lineas = (texto || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')
  const out: string[] = []
  for (const linea of lineas) {
    if (linea.startsWith(' ') || linea.startsWith('\t')) {
      if (out.length) out[out.length - 1] += linea.slice(1)
      continue
    }
    out.push(linea)
  }
  return out
}

function leerNombre(izq: string): { clave: string; params: Params } {
  const partes = izq.split(';')
  const params: Params = {}
  for (const x of partes.slice(1)) {
    const i = x.indexOf('=')
    if (i > 0) params[x.slice(0, i).toUpperCase()] = x.slice(i + 1).trim().replace(/^"|"$/g, '')
  }
  return { clave: (partes[0] || '').toUpperCase(), params }
}

function desescapar(s: string): string {
  return (s || '')
    .replace(/\\n/gi, ' ')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim()
}

/** Hora de pared (año, mes, día, h, mi, s) en la zona IANA `tzid`. Sin zona válida: hora local. */
function paredAEpoch(y: number, mo: number, d: number, h: number, mi: number, s: number, tzid?: string): number {
  if (tzid) {
    try {
      const guess = Date.UTC(y, mo, d, h, mi, s)
      const offset = offsetZona(guess, tzid)
      const primero = guess - offset
      const offset2 = offsetZona(primero, tzid)
      return guess - offset2
    } catch {
      /* zona desconocida: cae a local */
    }
  }
  return new Date(y, mo, d, h, mi, s).getTime()
}

/** Desfase (ms) de la zona `tzid` en el instante `epoch`: pared - UTC. */
function offsetZona(epoch: number, tzid: string): number {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: tzid,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
  const p: Record<string, number> = {}
  for (const parte of fmt.formatToParts(new Date(epoch))) {
    if (parte.type !== 'literal') p[parte.type] = Number(parte.value)
  }
  const g = (k: string): number => p[k] ?? 0
  const comoUtc = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute'), g('second'))
  return comoUtc - Math.floor(epoch / 1000) * 1000
}

const RE_FECHA = /^(\d{4})(\d{2})(\d{2})$/
const RE_FECHA_HORA = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/

/** Valor DTSTART/DTEND/EXDATE/UNTIL → { epoch, todoElDia } o null. */
export function parseFecha(valor: string, params: Params = {}): { epoch: number; todoElDia: boolean } | null {
  const v = (valor || '').trim().toUpperCase()
  if (!v) return null
  const esFecha = params.VALUE === 'DATE' || (!v.includes('T') && RE_FECHA.test(v))
  if (esFecha) {
    const m = v.slice(0, 8).match(RE_FECHA)
    if (!m) return null
    return { epoch: new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime(), todoElDia: true }
  }
  const m = v.match(RE_FECHA_HORA)
  if (!m) return null
  const [, y, mo, d, h, mi, s, z] = m
  const hh = Number(h)
  const mm = Number(mi)
  const ss = Number(s || 0)
  if (z) return { epoch: Date.UTC(Number(y), Number(mo) - 1, Number(d), hh, mm, ss), todoElDia: false }
  const epoch = paredAEpoch(Number(y), Number(mo) - 1, Number(d), hh, mm, ss, params.TZID)
  return Number.isFinite(epoch) ? { epoch, todoElDia: false } : null
}

/** PT1H30M / P1DT2H → milisegundos. 1 hora si no se entiende (como Linux). */
export function parseDuracion(valor: string): number {
  const s = (valor || '').trim().toUpperCase()
  if (!s.startsWith('P')) return 0
  const m = s.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/)
  if (!m) return 60 * 60 * 1000
  const dias = Number(m[1] || 0)
  const horas = Number(m[2] || 0)
  const mins = Number(m[3] || 0)
  const segs = Number(m[4] || 0)
  return ((dias * 24 + horas) * 60 + mins) * 60_000 + segs * 1000
}

/** VEVENT de un .ics (sin expandir RRULE). */
export function parsearIcal(texto: string): VEvento[] {
  const eventos: VEvento[] = []
  let cur: (Partial<VEvento> & { duracion?: number; todo?: boolean }) | null = null
  for (const linea of desplegar(texto)) {
    if (!linea || !linea.includes(':')) continue
    const i = linea.indexOf(':')
    const { clave, params } = leerNombre(linea.slice(0, i))
    const valor = linea.slice(i + 1)
    if (clave === 'BEGIN' && valor.trim().toUpperCase() === 'VEVENT') {
      cur = { exdates: [], lugar: '', enlace: '', uid: '', rrule: '', todo: false }
      continue
    }
    if (clave === 'END' && valor.trim().toUpperCase() === 'VEVENT') {
      if (cur && cur.inicio !== undefined) {
        const inicio = cur.inicio
        let fin = cur.fin
        if (fin === undefined) {
          fin = cur.todo ? inicio + 86_400_000 : inicio + (cur.duracion ?? 60 * 60 * 1000)
        }
        eventos.push({
          titulo: cur.titulo || 'Evento',
          inicio,
          fin,
          lugar: cur.lugar || '',
          enlace: cur.enlace || '',
          uid: cur.uid || '',
          rrule: cur.rrule || '',
          exdates: cur.exdates || [],
          todoElDia: Boolean(cur.todo),
        })
      }
      cur = null
      continue
    }
    if (!cur) continue
    if (clave === 'SUMMARY') cur.titulo = desescapar(valor)
    else if (clave === 'DTSTART') {
      const f = parseFecha(valor, params)
      if (f) {
        cur.inicio = f.epoch
        cur.todo = f.todoElDia
      }
    } else if (clave === 'DTEND') {
      const f = parseFecha(valor, params)
      if (f) cur.fin = f.epoch
    } else if (clave === 'DURATION') cur.duracion = parseDuracion(valor)
    else if (clave === 'LOCATION') cur.lugar = desescapar(valor)
    else if (clave === 'URL') cur.enlace = desescapar(valor)
    else if (clave === 'UID') cur.uid = desescapar(valor)
    else if (clave === 'RRULE') cur.rrule = valor.trim()
    else if (clave === 'EXDATE') {
      for (const pedazo of valor.split(',')) {
        const f = parseFecha(pedazo.trim(), params)
        if (f) cur.exdates = [...(cur.exdates || []), f.epoch]
      }
    }
  }
  return eventos
}

function parseRrule(s: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const parte of (s || '').split(';')) {
    const i = parte.indexOf('=')
    if (i > 0) out[parte.slice(0, i).trim().toUpperCase()] = parte.slice(i + 1).trim()
  }
  return out
}

const DIA_RRULE: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 }

function diasBy(bruto: string): number[] {
  const out: number[] = []
  for (const p of (bruto || '').split(',')) {
    const k = p.trim().toUpperCase().slice(-2)
    if (k in DIA_RRULE) out.push(DIA_RRULE[k] as number)
  }
  return out
}

function claveExdate(epoch: number, todo: boolean): string {
  const d = new Date(epoch)
  if (todo) return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
  return String(epoch)
}

const DIA_MS = 86_400_000

/**
 * Paso (de tamaño `unidadMs * interval`) desde el que hay que empezar a expandir para llegar a `desde`.
 * Deja un paso de margen para que el solape con el rango visible no se pierda. Nunca negativo.
 */
function pasoInicial(desde: number, inicio: number, unidadMs: number, interval: number): number {
  const pasos = Math.floor((desde - inicio) / unidadMs / interval) - 1
  return Math.max(0, pasos)
}

function pasoInicialMeses(desde: number, inicioDate: Date, interval: number): number {
  const d = new Date(desde)
  const meses = (d.getFullYear() - inicioDate.getFullYear()) * 12 + (d.getMonth() - inicioDate.getMonth())
  return Math.max(0, Math.floor(meses / interval) - 1)
}

function sumarMeses(base: Date, n: number): Date {
  // Anclado al día original: si el mes no lo tiene, el mes se salta (RFC 5545), no se corre.
  const y = base.getFullYear()
  const mo = base.getMonth() + n
  const destino = new Date(y, mo, 1, base.getHours(), base.getMinutes(), base.getSeconds())
  const ultimo = new Date(destino.getFullYear(), destino.getMonth() + 1, 0).getDate()
  if (base.getDate() > ultimo) return new Date(NaN)
  destino.setDate(base.getDate())
  return destino
}

/** Ocurrencias de un VEVENT entre `desde` y `hasta` (ms). RRULE DAILY/WEEKLY/MONTHLY, EXDATE, UNTIL y COUNT. */
export function expandirEvento(ev: VEvento, desde: number, hasta: number, maxN = MAX_OCURRENCIAS): Ocurrencia[] {
  const dur = Math.max(0, ev.fin - ev.inicio)
  const base = {
    titulo: ev.titulo || 'Evento',
    lugar: ev.lugar,
    enlace: ev.enlace,
    uid: ev.uid,
    todoElDia: ev.todoElDia,
  }
  const solapa = (ini: number) => ini + dur > desde && ini < hasta
  const unica = (ini: number): Ocurrencia[] => (solapa(ini) ? [{ ...base, inicio: ini, fin: ini + dur }] : [])

  if (!ev.rrule) return unica(ev.inicio)
  const r = parseRrule(ev.rrule)
  const freq = (r.FREQ || '').toUpperCase()
  if (freq !== 'DAILY' && freq !== 'WEEKLY' && freq !== 'MONTHLY') return unica(ev.inicio)

  const interval = Math.max(1, Number.parseInt(r.INTERVAL || '1', 10) || 1)
  const count = Number.parseInt(r.COUNT || '0', 10) || 0
  const until = r.UNTIL ? parseFecha(r.UNTIL, r.UNTIL.includes('T') ? {} : { VALUE: 'DATE' }) : null
  const untilEpoch = until ? (until.todoElDia ? until.epoch + 86_400_000 - 1 : until.epoch) : null
  const excl = new Set(ev.exdates.map((e) => claveExdate(e, ev.todoElDia)))
  const dias = freq === 'WEEKLY' ? diasBy(r.BYDAY || '') : []
  const out: Ocurrencia[] = []
  const inicioDate = new Date(ev.inicio)
  const tope = count > 0 ? count : Number.POSITIVE_INFINITY

  // Sin COUNT, el tope de ocurrencias y MAX_PASOS cuentan desde el primer paso que cae en el rango
  // visible; si no, un evento diario que empezó hace años gasta el tope en fechas viejas y no sale nada.
  const sinCount = count === 0

  if (freq === 'WEEKLY' && dias.length) {
    const ancla = new Date(inicioDate.getFullYear(), inicioDate.getMonth(), inicioDate.getDate())
    const horaMs = ev.inicio - new Date(ev.inicio).setHours(0, 0, 0, 0)
    // k0 múltiplo de 7*interval para conservar la fase de INTERVAL (semana = floor(k/7)).
    const k0 = sinCount ? 7 * interval * pasoInicial(desde, ancla.getTime(), 7 * DIA_MS, interval) : 0
    let n = 0
    for (let k = k0; k < k0 + MAX_PASOS && out.length < maxN; k++) {
      const dia = new Date(ancla.getFullYear(), ancla.getMonth(), ancla.getDate() + k)
      if (dia.getTime() > hasta + 86_400_000) break
      const semanaOk = Math.floor(k / 7) % interval === 0
      if (!semanaOk || !dias.includes(dia.getDay())) continue
      n += 1
      if (n > tope) break
      const cand = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate()).getTime() + (ev.todoElDia ? 0 : horaMs)
      if (untilEpoch !== null && cand > untilEpoch) break
      if (cand < ev.inicio || excl.has(claveExdate(cand, ev.todoElDia))) continue
      out.push(...unica(cand))
    }
    return out
  }

  let n = 0
  let p0 = 0
  if (sinCount) {
    if (freq === 'DAILY') p0 = pasoInicial(desde, ev.inicio, DIA_MS, interval)
    else if (freq === 'WEEKLY') p0 = pasoInicial(desde, ev.inicio, 7 * DIA_MS, interval)
    else p0 = pasoInicialMeses(desde, inicioDate, interval)
  }
  for (let paso = p0; paso < p0 + MAX_PASOS && out.length < maxN; paso++) {
    let cur: number
    if (freq === 'DAILY') {
      cur = new Date(inicioDate.getFullYear(), inicioDate.getMonth(), inicioDate.getDate() + paso * interval, inicioDate.getHours(), inicioDate.getMinutes(), inicioDate.getSeconds()).getTime()
    } else if (freq === 'WEEKLY') {
      cur = new Date(inicioDate.getFullYear(), inicioDate.getMonth(), inicioDate.getDate() + paso * 7 * interval, inicioDate.getHours(), inicioDate.getMinutes(), inicioDate.getSeconds()).getTime()
    } else {
      const m = sumarMeses(inicioDate, paso * interval)
      if (Number.isNaN(m.getTime())) continue
      cur = m.getTime()
    }
    if (cur > hasta) break
    n += 1
    if (n > tope) break
    if (untilEpoch !== null && cur > untilEpoch) break
    if (excl.has(claveExdate(cur, ev.todoElDia))) continue
    out.push(...unica(cur))
  }
  return out
}

/** Ocurrencias de varios VEVENT entre desde y hasta, ordenadas por inicio. */
export function ocurrencias(eventos: VEvento[], desde: number, hasta: number): Ocurrencia[] {
  const a = Math.min(desde, hasta)
  const b = Math.max(desde, hasta)
  const out: Ocurrencia[] = []
  for (const ev of eventos) out.push(...expandirEvento(ev, a, b))
  return out.sort((x, y) => x.inicio - y.inicio || x.titulo.localeCompare(y.titulo))
}

/** webcal:// (Apple y Outlook) es https:// con otro nombre. */
export function normalizarUrl(url: string): string {
  const u = (url || '').trim()
  if (u.toLowerCase().startsWith('webcal://')) return `https://${u.slice('webcal://'.length)}`
  return u
}

/** Hosts extra de Ajustes (coma o punto y coma). Descarta lo que no sea un host. */
export function parsearHostsExtra(bruto: string): string[] {
  const out: string[] = []
  for (const h0 of (bruto || '').replace(/;/g, ',').split(',')) {
    const h = h0.trim().toLowerCase().replace(/\.+$/, '')
    if (h && !h.includes('://') && !h.includes('/') && !/\s/.test(h)) out.push(h)
  }
  return [...new Set(out)]
}

/** Solo https, host de la lista (o de Ajustes), sin usuario ni clave en la URL. */
export function urlPermitida(url: string, hostsExtra: string[] = []): boolean {
  const u = normalizarUrl(url)
  if (!u || u.length > MAX_URL_CHARS) return false
  let p: URL
  try {
    p = new URL(u)
  } catch {
    return false
  }
  const host = p.hostname.toLowerCase().replace(/\.+$/, '')
  if (!host) return false
  // Solo prueba E2E (LEXA_E2E_HOOKS=1 + LEXA_E2E_ICAL_LOCAL=1): servidor local en http.
  if (icalLocalE2E() && p.protocol === 'http:' && (host === '127.0.0.1' || host === 'localhost')) {
    return !p.username && !p.password
  }
  if (p.protocol !== 'https:' || p.username || p.password) return false
  if ((HOSTS_DEFAULT as readonly string[]).includes(host)) return true
  if (SUFIJOS_DEFAULT.some((s) => host.endsWith(s))) return true
  return hostsExtra.includes(host)
}

/**
 * La persona pegó ese link a propósito: si es https de otra página, su dirección se suma a las
 * permitidas (puerto de flow_lexa.agenda.probar_otro). Devuelve la lista de hosts extra a usar.
 */
export function conHostDelLink(url: string, hostsExtra: string[]): string[] {
  if (urlPermitida(url, hostsExtra)) return hostsExtra
  try {
    const p = new URL(normalizarUrl(url))
    const host = p.hostname.toLowerCase().replace(/\.+$/, '')
    if (p.protocol !== 'https:' || p.username || p.password || !host) return hostsExtra
    return [...hostsExtra, host]
  } catch {
    return hostsExtra
  }
}

/** Texto del .ics: al menos un VCALENDAR o VEVENT. */
export function pareceIcal(texto: string): boolean {
  const t = (texto || '').toUpperCase()
  return t.includes('BEGIN:VCALENDAR') || t.includes('BEGIN:VEVENT')
}

/** Para mostrar: la URL nunca se imprime entera. */
export function urlEnmascarada(url: string): string {
  try {
    return new URL(normalizarUrl(url)).hostname
  } catch {
    return 'calendario'
  }
}
