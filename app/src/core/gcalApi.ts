/**
 * Cliente de Google Calendar v3 con fetch inyectable (en tests, un fake; nunca la red real).
 * Cada pedido tiene tope de tiempo. Un 401 refresca el token una vez. Sin red → GcalError('offline').
 */
import {
  GCAL_MAX_PAGINAS,
  GCAL_TIMEOUT_MS,
  GCAL_URLS,
  GcalError,
  type EventoGoogle,
} from './gcal.js'

export type RespuestaFetch = {
  ok: boolean
  status: number
  json(): Promise<unknown>
  text(): Promise<string>
}

export type FetchGcal = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string | undefined; signal?: AbortSignal | undefined },
) => Promise<RespuestaFetch>

export type OpcionesApi = {
  fetch: FetchGcal
  /** Devuelve un access token. Con `forzar` debe pedir uno nuevo (tras un 401). */
  token: (forzar: boolean) => Promise<string>
  base?: string | undefined
  timeoutMs?: number | undefined
}

export type CalendarioGoogle = { id: string; summary: string; primary: boolean; accessRole: string }

export type ApiGcal = ReturnType<typeof crearApiGcal>

export function crearApiGcal(op: OpcionesApi) {
  const base = (op.base ?? GCAL_URLS.api).replace(/\/+$/, '')
  const timeoutMs = op.timeoutMs ?? GCAL_TIMEOUT_MS

  async function pedir(
    metodo: string,
    ruta: string,
    query: Record<string, string> | null,
    cuerpo: unknown,
    tokenDado?: string,
    reintento = true,
  ): Promise<unknown> {
    const qs = query ? `?${new URLSearchParams(query).toString()}` : ''
    const url = `${base}${ruta}${qs}`
    const token = tokenDado ?? (await op.token(false))
    let res: RespuestaFetch
    try {
      res = await op.fetch(url, {
        method: metodo,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
          ...(cuerpo !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (e) {
      const nombre = (e as { name?: string })?.name
      if (nombre === 'TimeoutError' || nombre === 'AbortError') {
        throw new GcalError('timeout', 'Google tardó demasiado.')
      }
      throw new GcalError('offline', 'Sin conexión con Google.')
    }
    if (res.status === 401 && reintento) {
      const nuevo = await op.token(true)
      return pedir(metodo, ruta, query, cuerpo, nuevo, false)
    }
    if (res.status === 401) throw new GcalError('revocado', 'Google quitó el permiso.', 401)
    if (!res.ok) {
      throw new GcalError('api', `Google respondió ${res.status}.`, res.status)
    }
    if (res.status === 204) return null
    return res.json()
  }

  return {
    async listarCalendarios(): Promise<CalendarioGoogle[]> {
      const r = (await pedir('GET', '/calendar/v3/users/me/calendarList', null, undefined)) as {
        items?: Array<{ id?: string; summary?: string; primary?: boolean; accessRole?: string }>
      }
      return (r?.items ?? [])
        .filter((c) => c.id)
        .map((c) => ({
          id: String(c.id),
          summary: String(c.summary || c.id),
          primary: Boolean(c.primary),
          accessRole: String(c.accessRole || ''),
        }))
    },

    /** Todas las páginas del rango, con tope de seguridad. */
    async listarEventos(calendarId: string, desde: Date, hasta: Date): Promise<EventoGoogle[]> {
      const out: EventoGoogle[] = []
      let pageToken: string | undefined
      const ruta = `/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`
      for (let pag = 0; pag < GCAL_MAX_PAGINAS; pag++) {
        const q: Record<string, string> = {
          timeMin: desde.toISOString(),
          timeMax: hasta.toISOString(),
          singleEvents: 'true',
          orderBy: 'startTime',
          maxResults: '250',
        }
        if (pageToken) q.pageToken = pageToken
        const r = (await pedir('GET', ruta, q, undefined)) as { items?: EventoGoogle[]; nextPageToken?: string }
        out.push(...(r?.items ?? []))
        pageToken = r?.nextPageToken
        if (!pageToken) break
      }
      return out
    },

    async crearEvento(calendarId: string, body: EventoGoogle): Promise<EventoGoogle> {
      const ruta = `/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`
      return (await pedir('POST', ruta, null, body)) as EventoGoogle
    },

    async parcharEvento(calendarId: string, eventId: string, body: EventoGoogle): Promise<EventoGoogle> {
      const ruta = `/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`
      return (await pedir('PATCH', ruta, null, body)) as EventoGoogle
    },

    async borrarEvento(calendarId: string, eventId: string): Promise<void> {
      const ruta = `/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`
      await pedir('DELETE', ruta, null, undefined)
    },
  }
}
