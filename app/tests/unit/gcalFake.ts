/**
 * Fake de Google (token, calendarList y events) en memoria. Nunca toca la red real.
 * Sirve para los tests de gcalApi, gcalCuenta y gcalServicio.
 */
import type { EventoGoogle, RespuestaToken } from '../../src/core/gcal'
import type { FetchGcal, RespuestaFetch } from '../../src/core/gcalApi'

export const BASE_FAKE = 'https://fake-google.test'
export const CUENTA = 'yo@ejemplo.test'

export type LlamadaFake = { url: string; method: string; headers: Record<string, string>; body?: string | undefined }

export type FakeGoogle = {
  fetch: FetchGcal
  llamadas: LlamadaFake[]
  eventos: Map<string, EventoGoogle>
  /** Si se pone, la próxima llamada falla con este error de red. */
  caerRed: { activo: boolean }
  /** Respuesta de /token: 'ok' emite tokens nuevos; 'invalid_grant' rechaza el refresh. */
  tokenModo: { valor: 'ok' | 'invalid_grant' }
  /** Cantidad de 401 que devuelve antes de aceptar el token. */
  expirados: { restantes: number }
  /** Tamaño de página para probar la paginación. */
  pagina: number
  /** Código/state recibidos en el último /token (para verificar PKCE en tests). */
  ultimoForm: URLSearchParams | null
  contador: { n: number }
}

function respuesta(status: number, cuerpo: unknown): RespuestaFetch {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => cuerpo,
    text: async () => (cuerpo === undefined ? '' : JSON.stringify(cuerpo)),
  }
}

export function crearFakeGoogle(opts: { pagina?: number } = {}): FakeGoogle {
  const g: FakeGoogle = {
    fetch: async () => respuesta(500, {}),
    llamadas: [],
    eventos: new Map(),
    caerRed: { activo: false },
    tokenModo: { valor: 'ok' },
    expirados: { restantes: 0 },
    pagina: opts.pagina ?? 250,
    ultimoForm: null,
    contador: { n: 0 },
  }

  g.fetch = async (url, init) => {
    g.llamadas.push({ url, method: init.method, headers: init.headers, body: init.body })
    if (g.caerRed.activo) throw new TypeError('fetch failed')
    const u = new URL(url)

    if (u.pathname === '/token' || u.pathname === '/revoke') {
      if (u.pathname === '/revoke') return respuesta(200, {})
      g.ultimoForm = new URLSearchParams(init.body ?? '')
      if (g.tokenModo.valor === 'invalid_grant') {
        return respuesta(400, { error: 'invalid_grant' })
      }
      g.contador.n++
      const cuerpo: RespuestaToken = {
        access_token: `acc-${g.contador.n}`,
        expires_in: 3600,
        token_type: 'Bearer',
      }
      if (g.ultimoForm.get('grant_type') === 'authorization_code') cuerpo.refresh_token = 'ref-1'
      return respuesta(200, cuerpo)
    }

    if (g.expirados.restantes > 0) {
      g.expirados.restantes--
      return respuesta(401, { error: { code: 401 } })
    }

    if (u.pathname === '/calendar/v3/users/me/calendarList') {
      return respuesta(200, { items: [{ id: CUENTA, summary: 'Yo', primary: true, accessRole: 'owner' }] })
    }

    const m = /^\/calendar\/v3\/calendars\/([^/]+)\/events(?:\/([^/]+))?$/.exec(u.pathname)
    if (m) {
      const eid = m[2] ? decodeURIComponent(m[2]) : null
      if (init.method === 'GET' && !eid) {
        const todos = [...g.eventos.entries()].map(([id, e]) => ({ ...e, id }))
        const desde = u.searchParams.get('pageToken') ? Number(u.searchParams.get('pageToken')) : 0
        const slice = todos.slice(desde, desde + g.pagina)
        const siguiente = desde + g.pagina < todos.length ? String(desde + g.pagina) : undefined
        return respuesta(200, { items: slice, ...(siguiente ? { nextPageToken: siguiente } : {}) })
      }
      if (init.method === 'POST' && !eid) {
        g.contador.n++
        const id = `ev${g.contador.n}`
        const cuerpo = JSON.parse(init.body ?? '{}') as EventoGoogle
        g.eventos.set(id, { ...cuerpo, status: 'confirmed' })
        return respuesta(200, { ...cuerpo, id, status: 'confirmed' })
      }
      if (init.method === 'PATCH' && eid) {
        const previo = g.eventos.get(eid)
        if (!previo) return respuesta(404, { error: { code: 404 } })
        const cuerpo = JSON.parse(init.body ?? '{}') as EventoGoogle
        const nuevo = { ...previo, ...cuerpo, id: eid }
        g.eventos.set(eid, nuevo)
        return respuesta(200, nuevo)
      }
      if (init.method === 'DELETE' && eid) {
        if (!g.eventos.has(eid)) return respuesta(404, { error: { code: 404 } })
        g.eventos.delete(eid)
        return respuesta(204, undefined)
      }
    }
    return respuesta(404, { error: { code: 404 } })
  }
  return g
}
