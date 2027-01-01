import { describe, it, expect } from 'vitest'
import {
  GCAL_SCOPES,
  GcalError,
  aGoogle,
  deGoogle,
  expiraEn,
  idNumericoGcal,
  isoConOffset,
  urlAutorizacion,
} from '../../src/core/gcal'
import { crearApiGcal, type RespuestaFetch } from '../../src/core/gcalApi'
import { parsearPropuestasIa, promptOrdenIa, proponerLocal } from '../../src/core/gcalOrden'
import { BASE_FAKE, crearFakeGoogle } from './gcalFake'

describe('gcal: OAuth y mapeo', () => {
  it('la URL de consentimiento pide PKCE S256, offline y los scopes de eventos', () => {
    const url = new URL(
      urlAutorizacion({ clientId: 'cid.apps.googleusercontent.com', redirect: 'http://127.0.0.1:5555', state: 'st', challenge: 'ch' }),
    )
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('access_type')).toBe('offline')
    expect(url.searchParams.get('scope')).toBe(GCAL_SCOPES.join(' '))
    expect(url.searchParams.get('redirect_uri')).toBe('http://127.0.0.1:5555')
  })

  it('el vencimiento del token deja 60 s de margen', () => {
    expect(expiraEn(3600, 1_000_000)).toBe(1_000_000 + 3540 * 1000)
    expect(expiraEn(undefined, 0)).toBe(3540 * 1000)
  })

  it('un evento con hora se lee en ISO y uno de día completo en medianoche local', () => {
    const timed = deGoogle(
      {
        id: 'a1',
        summary: 'Dentista',
        start: { dateTime: '2026-12-14T10:00:00-03:00' },
        end: { dateTime: '2026-12-14T11:00:00-03:00' },
        reminders: { overrides: [{ method: 'popup', minutes: 15 }] },
      },
      'cal',
    )
    expect(timed?.inicio).toBe('2026-12-14T13:00:00.000Z')
    expect(timed?.recordarMin).toBe(15)
    expect(timed?.todoElDia).toBe(false)

    const dia = deGoogle({ id: 'a2', summary: 'Feriado', start: { date: '2026-12-25' }, end: { date: '2026-12-26' } }, 'cal')
    expect(dia?.todoElDia).toBe(true)
    expect(new Date(dia!.inicio).getDate()).toBe(25)
  })

  it('descarta eventos cancelados, sin id o sin fecha', () => {
    expect(deGoogle({ id: 'x', status: 'cancelled', start: { date: '2026-01-01' } }, 'c')).toBeNull()
    expect(deGoogle({ summary: 'sin id', start: { date: '2026-01-01' } }, 'c')).toBeNull()
    expect(deGoogle({ id: 'y', summary: 'sin fecha' }, 'c')).toBeNull()
  })

  it('aGoogle manda zona IANA y fin exclusivo en día completo', () => {
    const ini = new Date(2026, 11, 14, 9, 30)
    const body = aGoogle({ titulo: 'Reunión', inicio: ini, fin: null, lugar: 'Oficina' }, 'America/Argentina/Buenos_Aires')
    expect(body.start?.dateTime).toMatch(/^2026-12-14T09:30:00[+-]\d{2}:\d{2}$/)
    expect(body.start?.timeZone).toBe('America/Argentina/Buenos_Aires')
    expect(body.end?.dateTime).toMatch(/^2026-12-14T10:30:00/)
    expect(body.location).toBe('Oficina')
    expect(body.extendedProperties?.private?.source).toBe('flow-lexa')

    const dia = aGoogle({ titulo: 'Viaje', inicio: new Date(2026, 11, 20), fin: null, todoElDia: true }, 'UTC')
    expect(dia.start).toEqual({ date: '2026-12-20' })
    expect(dia.end).toEqual({ date: '2026-12-21' })
  })

  it('isoConOffset incluye el offset local', () => {
    expect(isoConOffset(new Date(2026, 0, 2, 3, 4, 5))).toMatch(/^2026-01-02T03:04:05[+-]\d{2}:\d{2}$/)
  })

  it('el id numérico para la agenda es estable y está fuera del rango de ids locales', () => {
    const a = idNumericoGcal('cal', 'ev1')
    expect(a).toBe(idNumericoGcal('cal', 'ev1'))
    expect(a).toBeGreaterThanOrEqual(1_000_000_000)
    expect(idNumericoGcal('cal', 'ev2')).not.toBe(a)
  })
})

describe('gcalApi con fake de Google', () => {
  it('pagina el listado hasta agotar nextPageToken', async () => {
    const g = crearFakeGoogle({ pagina: 2 })
    for (let i = 0; i < 5; i++) g.eventos.set(`e${i}`, { summary: `E${i}`, start: { date: '2026-12-14' }, end: { date: '2026-12-15' } })
    const api = crearApiGcal({ fetch: g.fetch, token: async () => 'tok', base: BASE_FAKE })
    const items = await api.listarEventos('yo', new Date('2026-12-13T00:00:00Z'), new Date('2026-12-30T00:00:00Z'))
    expect(items).toHaveLength(5)
    expect(g.llamadas.filter((l) => l.url.includes('/events')).length).toBe(3)
  })

  it('un 401 pide un token nuevo una sola vez y reintenta', async () => {
    const g = crearFakeGoogle()
    g.expirados.restantes = 1
    const pedidos: boolean[] = []
    const api = crearApiGcal({
      fetch: g.fetch,
      token: async (forzar) => {
        pedidos.push(forzar)
        return forzar ? 'nuevo' : 'viejo'
      },
      base: BASE_FAKE,
    })
    const cals = await api.listarCalendarios()
    expect(cals[0]?.primary).toBe(true)
    // Primer intento con el token guardado, después un refresco forzado; el reintento toma el token nuevo.
    expect(pedidos[0]).toBe(false)
    expect(pedidos[1]).toBe(true)
    expect(g.llamadas.at(-1)?.headers.Authorization).toBe('Bearer nuevo')
  })

  it('sin red devuelve GcalError offline y el tope de tiempo produce timeout', async () => {
    const g = crearFakeGoogle()
    g.caerRed.activo = true
    const api = crearApiGcal({ fetch: g.fetch, token: async () => 't', base: BASE_FAKE })
    await expect(api.listarCalendarios()).rejects.toMatchObject({ clave: 'offline' })

    const lento = crearApiGcal({
      fetch: async () => {
        const e = new Error('tardó')
        e.name = 'TimeoutError'
        throw e
      },
      token: async () => 't',
      base: BASE_FAKE,
    })
    await expect(lento.borrarEvento('yo', 'x')).rejects.toMatchObject({ clave: 'timeout' })
  })

  it('un error HTTP de la API queda como api con su código', async () => {
    const r: RespuestaFetch = { ok: false, status: 500, json: async () => ({}), text: async () => '' }
    const api = crearApiGcal({ fetch: async () => r, token: async () => 't', base: BASE_FAKE })
    const err = await api.crearEvento('yo', { summary: 'x' }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(GcalError)
    expect(err).toMatchObject({ clave: 'api', codigo: 500 })
  })

  it('crear, editar y borrar pasan por el fake con el token en el encabezado', async () => {
    const g = crearFakeGoogle()
    const api = crearApiGcal({ fetch: g.fetch, token: async () => 'tk', base: BASE_FAKE })
    const creado = await api.crearEvento('yo@ejemplo.test', { summary: 'Hola', start: { date: '2026-12-14' } })
    expect(creado.id).toBeTruthy()
    expect(g.llamadas[0]?.headers.Authorization).toBe('Bearer tk')
    await api.parcharEvento('yo@ejemplo.test', creado.id!, { summary: 'Chau' })
    expect(g.eventos.get(creado.id!)?.summary).toBe('Chau')
    await api.borrarEvento('yo@ejemplo.test', creado.id!)
    expect(g.eventos.has(creado.id!)).toBe(false)
  })
})

describe('gcalOrden: limpiezas locales y propuestas de IA', () => {
  const base = { calendarId: 'c', todoElDia: false, recordarMin: null, lugar: '', descripcion: '', enlace: '' }

  it('detecta duplicados, títulos confusos, choques y eventos sin hora', () => {
    const props = proponerLocal([
      { ...base, id: '1', titulo: 'Reunión', inicio: '2026-12-14T10:00', fin: '2026-12-14T11:00' },
      { ...base, id: '2', titulo: 'reunión', inicio: '2026-12-14T10:00', fin: '2026-12-14T11:00' },
      { ...base, id: '3', titulo: 'ok', inicio: '2026-12-14T10:30', fin: '2026-12-14T12:00' },
      { ...base, id: '4', titulo: 'Feriado', inicio: '2026-12-25', fin: '2026-12-26', todoElDia: true },
    ])
    const tipos = props.map((p) => p.tipo)
    expect(tipos).toContain('duplicado')
    expect(tipos).toContain('titulo')
    expect(tipos).toContain('choque')
    expect(tipos).toContain('sin_hora')
    expect(props.find((p) => p.tipo === 'duplicado')?.accion).toBe('borrar')
  })

  it('la IA solo ve títulos y horarios, nunca lugar ni descripción', () => {
    const p = promptOrdenIa([
      { ...base, id: '1', titulo: 'Cita', inicio: '2026-12-14T10:00', fin: '2026-12-14T11:00', lugar: 'Calle secreta 123', descripcion: 'dato privado' },
    ])
    expect(p.user).toContain('Cita')
    expect(p.user).not.toContain('Calle secreta')
    expect(p.user).not.toContain('dato privado')
  })

  it('descarta propuestas con event_id inventado y respuestas que no son JSON', () => {
    const evs = [{ ...base, id: 'real', titulo: 'Real', inicio: '2026-12-14T10:00', fin: '2026-12-14T11:00' }]
    const r = parsearPropuestasIa(
      JSON.stringify([
        { id: 'a', tipo: 'duplicado', texto: 'x', accion: 'borrar', event_id: 'real' },
        { id: 'b', tipo: 'duplicado', texto: 'y', accion: 'borrar', event_id: 'inventado' },
      ]),
      evs,
    )
    expect(r.propuestas).toHaveLength(1)
    expect(r.propuestas[0]?.eventId).toBe('real')
    expect(r.propuestas[0]?.ia).toBe(true)

    expect(parsearPropuestasIa('no es json', evs).error).not.toBe('')
    expect(parsearPropuestasIa('{"a":1}', evs).error).not.toBe('')
  })
})
