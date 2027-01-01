/**
 * Google Calendar (Windows): constantes OAuth, mapeo de eventos y errores.
 * Puerto de flow_lexa.gcal (OAuth de escritorio con PKCE S256, scopes de eventos).
 * Sin Node ni Electron: el cifrado, el loopback y el fetch viven en src/main.
 */

export const GCAL_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
] as const

export const GCAL_URLS = {
  auth: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
  revoke: 'https://oauth2.googleapis.com/revoke',
  api: 'https://www.googleapis.com',
} as const

/** Tiempo máximo por pedido a Google. Pasado esto se muestra "sin conexión", nunca se congela la ventana. */
export const GCAL_TIMEOUT_MS = 10_000
/** Esperar al navegador (login y consentimiento). */
export const GCAL_LOGIN_TIMEOUT_MS = 180_000
/** Igual que Linux: se etiqueta cada evento creado por Lexa para reconocerlo. */
export const GCAL_SOURCE = 'flow-lexa'
export const GCAL_MAX_PAGINAS = 40

export type ClaveGcal =
  | 'offline'
  | 'timeout'
  | 'login'
  | 'revocado'
  | 'sin_cuenta'
  | 'cliente'
  | 'cancelado'
  | 'estado'
  | 'api'

export class GcalError extends Error {
  readonly clave: ClaveGcal
  readonly codigo: number | null

  constructor(clave: ClaveGcal, mensaje: string, codigo: number | null = null) {
    super(mensaje)
    this.name = 'GcalError'
    this.clave = clave
    this.codigo = codigo
  }
}

export type ParamsAutorizacion = {
  clientId: string
  redirect: string
  state: string
  challenge: string
}

/** URL del consentimiento de Google (se abre en el navegador del sistema). */
export function urlAutorizacion(p: ParamsAutorizacion): string {
  const q = new URLSearchParams({
    client_id: p.clientId,
    redirect_uri: p.redirect,
    response_type: 'code',
    scope: GCAL_SCOPES.join(' '),
    code_challenge: p.challenge,
    code_challenge_method: 'S256',
    access_type: 'offline',
    prompt: 'consent',
    state: p.state,
  })
  return `${GCAL_URLS.auth}?${q.toString()}`
}

export function formularioCodigo(p: {
  clientId: string
  clientSecret: string
  code: string
  verifier: string
  redirect: string
}): URLSearchParams {
  return new URLSearchParams({
    client_id: p.clientId,
    client_secret: p.clientSecret,
    code: p.code,
    code_verifier: p.verifier,
    grant_type: 'authorization_code',
    redirect_uri: p.redirect,
  })
}

export function formularioRefresco(p: { clientId: string; clientSecret: string; refreshToken: string }): URLSearchParams {
  return new URLSearchParams({
    client_id: p.clientId,
    client_secret: p.clientSecret,
    refresh_token: p.refreshToken,
    grant_type: 'refresh_token',
  })
}

/** Pedido de Google: recibe la respuesta cruda de /token (sin el refresh_token si no vino). */
export type RespuestaToken = {
  access_token?: string
  refresh_token?: string
  expires_in?: number
  token_type?: string
  error?: string | undefined
}

/** Vence 60 s antes para no pedir un token que muere en el viaje. */
export function expiraEn(expiresIn: number | undefined, ahora: number): number {
  const seg = Number.isFinite(expiresIn) && (expiresIn as number) > 0 ? (expiresIn as number) : 3600
  return ahora + Math.max(0, seg - 60) * 1000
}

export type EventoGoogle = {
  id?: string
  status?: string
  summary?: string
  description?: string
  location?: string
  htmlLink?: string
  start?: { dateTime?: string; date?: string; timeZone?: string }
  end?: { dateTime?: string; date?: string; timeZone?: string }
  reminders?: { useDefault?: boolean; overrides?: Array<{ method?: string; minutes?: number }> }
  extendedProperties?: { private?: Record<string, string> }
}

/** Evento ya normalizado para la agenda (lo que la app guarda en caché). */
export type EventoGcal = {
  id: string
  calendarId: string
  titulo: string
  inicio: string
  fin: string
  lugar: string
  descripcion: string
  todoElDia: boolean
  recordarMin: number | null
  enlace: string
}

/** Fecha ISO local con offset (2026-12-14T10:30:00-03:00), como exige Google con timeZone. */
export function isoConOffset(d: Date): string {
  const pad = (n: number, w = 2) => String(n).padStart(w, '0')
  const off = -d.getTimezoneOffset()
  const signo = off >= 0 ? '+' : '-'
  const a = Math.abs(off)
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` +
    `${signo}${pad(Math.floor(a / 60))}:${pad(a % 60)}`
  )
}

function fechaLocal(s: string): string {
  // "2026-12-14" → medianoche local (Google manda fechas sin hora solo en eventos de día completo).
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1).toISOString()
}

/** Google → evento de agenda. null si no tiene id o no se puede leer la fecha. */
export function deGoogle(item: EventoGoogle, calendarId: string): EventoGcal | null {
  if (!item || !item.id) return null
  if (item.status === 'cancelled') return null
  const todo = Boolean(item.start?.date && !item.start?.dateTime)
  const inicioRaw = item.start?.dateTime ?? item.start?.date ?? ''
  const finRaw = item.end?.dateTime ?? item.end?.date ?? ''
  if (!inicioRaw) return null
  const ini = todo ? fechaLocal(inicioRaw) : new Date(inicioRaw).toISOString()
  if (Number.isNaN(new Date(ini).getTime())) return null
  let fin = finRaw ? (todo ? fechaLocal(finRaw) : new Date(finRaw).toISOString()) : ''
  if (!fin || Number.isNaN(new Date(fin).getTime())) {
    const d = new Date(ini)
    if (todo) d.setDate(d.getDate() + 1)
    else d.setHours(d.getHours() + 1)
    fin = d.toISOString()
  }
  let recordarMin: number | null = null
  for (const ov of item.reminders?.overrides ?? []) {
    if (ov.method === 'popup' || ov.method === 'email') {
      const n = Number(ov.minutes)
      if (Number.isFinite(n)) {
        recordarMin = n
        break
      }
    }
  }
  return {
    id: String(item.id),
    calendarId,
    titulo: String(item.summary || 'Evento'),
    inicio: ini,
    fin,
    lugar: String(item.location || ''),
    descripcion: String(item.description || ''),
    todoElDia: todo,
    recordarMin,
    enlace: String(item.htmlLink || ''),
  }
}

export type EntradaEvento = {
  titulo: string
  inicio: Date
  fin?: Date | null
  lugar?: string
  descripcion?: string
  todoElDia?: boolean
  recordarMin?: number | null
}

const DIA_MS = 86_400_000

/** Agenda → cuerpo para Google. Día completo usa `date` (fin exclusivo, como Linux). */
export function aGoogle(e: EntradaEvento, zonaIana: string): EventoGoogle {
  const body: EventoGoogle = {
    summary: e.titulo,
    extendedProperties: { private: { source: GCAL_SOURCE } },
  }
  if (e.lugar) body.location = e.lugar
  if (e.descripcion) body.description = e.descripcion
  if (e.todoElDia) {
    const d0 = new Date(e.inicio.getFullYear(), e.inicio.getMonth(), e.inicio.getDate())
    const d1 = e.fin ? new Date(e.fin.getFullYear(), e.fin.getMonth(), e.fin.getDate()) : new Date(d0.getTime() + DIA_MS)
    body.start = { date: soloFecha(d0) }
    body.end = { date: soloFecha(d1.getTime() > d0.getTime() ? d1 : new Date(d0.getTime() + DIA_MS)) }
  } else {
    const fin = e.fin && e.fin.getTime() > e.inicio.getTime() ? e.fin : new Date(e.inicio.getTime() + 3600_000)
    body.start = { dateTime: isoConOffset(e.inicio), timeZone: zonaIana }
    body.end = { dateTime: isoConOffset(fin), timeZone: zonaIana }
  }
  if (e.recordarMin != null) {
    body.reminders = { useDefault: false, overrides: [{ method: 'popup', minutes: Math.round(e.recordarMin) }] }
  }
  return body
}

function soloFecha(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Hash FNV-1a de 31 bits, desplazado para no chocar con los ids de la agenda local (chicos). */
export function idNumericoGcal(calendarId: string, eventId: string): number {
  let h = 0x811c9dc5
  const s = `${calendarId}\u0000${eventId}`
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return 1_000_000_000 + (h & 0x3fffffff)
}

export function claveEvento(calendarId: string, eventId: string): string {
  return `${calendarId}\u0000${eventId}`
}
