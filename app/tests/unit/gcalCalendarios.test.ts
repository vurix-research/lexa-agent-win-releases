import { describe, it, expect, vi } from 'vitest'
import type { AlmacenGcal, DatosGcal } from '../../src/core/gcalCuenta'
import { crearServicioGcal, type AlmacenElecciones, type EleccionCalendarios } from '../../src/main/gcalServicio'
import { crearPilaDeshacer } from '../../src/core/deshacerAgenda'
import { BASE_FAKE, CUENTA, crearFakeGoogle } from './gcalFake'

vi.mock('electron', () => ({
  app: { getPath: () => '/nunca/usado' },
  safeStorage: { isEncryptionAvailable: () => false },
  shell: { openExternal: async () => undefined },
}))

const CRED = { clientId: 'cliente-de-prueba-123.apps.googleusercontent.com', clientSecret: 'secreto-prueba' }
const URLS = { token: `${BASE_FAKE}/token`, revoke: `${BASE_FAKE}/revoke`, api: BASE_FAKE, auth: 'https://accounts.example/auth' }
const AHORA = new Date(2026, 11, 14, 12, 0, 0)
const OTRO = 'trabajo@ejemplo.test'
const SOLO_LEER = 'feriados@ejemplo.test'

function almacen(inicial: DatosGcal): AlmacenGcal & { datos: DatosGcal } {
  const s = {
    datos: structuredClone(inicial) as DatosGcal,
    async leer() {
      return structuredClone(s.datos) as DatosGcal
    },
    async guardar(d: DatosGcal) {
      s.datos = structuredClone(d) as DatosGcal
    },
  }
  return s
}

/** Google fake con tres calendarios: el principal (CUENTA), uno escribible (OTRO) y uno de solo lectura. */
function googleVarios() {
  const g = crearFakeGoogle()
  const otros = new Map<string, Map<string, Record<string, unknown>>>([
    [OTRO, new Map([['t1', { summary: 'Reunión de trabajo', start: { dateTime: '2026-12-14T15:00:00-03:00' }, end: { dateTime: '2026-12-14T16:00:00-03:00' } }]])],
    [SOLO_LEER, new Map()],
  ])
  const base = g.fetch
  const escritos: string[] = []
  g.fetch = async (url, init) => {
    if (g.caerRed.activo) throw new TypeError('fetch failed')
    const u = new URL(url)
    if (u.pathname === '/calendar/v3/users/me/calendarList') {
      const items = [
        { id: CUENTA, summary: 'Yo', primary: true, accessRole: 'owner' },
        { id: OTRO, summary: 'Trabajo', primary: false, accessRole: 'writer' },
        { id: SOLO_LEER, summary: 'Feriados', primary: false, accessRole: 'reader' },
      ]
      return { ok: true, status: 200, json: async () => ({ items }), text: async () => '' }
    }
    const m = /^\/calendar\/v3\/calendars\/([^/]+)\/events$/.exec(u.pathname)
    if (m && otros.has(decodeURIComponent(m[1]!))) {
      const cal = decodeURIComponent(m[1]!)
      const mapa = otros.get(cal)!
      escritos.push(`${init.method} ${cal}`)
      if (init.method === 'GET') {
        const items = [...mapa.entries()].map(([id, e]) => ({ ...e, id }))
        return { ok: true, status: 200, json: async () => ({ items }), text: async () => '' }
      }
      if (init.method === 'POST') {
        const id = `n${mapa.size + 1}`
        const cuerpo = JSON.parse(init.body ?? '{}') as Record<string, unknown>
        mapa.set(id, cuerpo)
        return { ok: true, status: 200, json: async () => ({ ...cuerpo, id }), text: async () => '' }
      }
    }
    return base(url, init)
  }
  return { g, otros, escritos }
}

function servicio(g: ReturnType<typeof googleVarios>['g'], eleccion: EleccionCalendarios = { ids: [], escritura: '' }) {
  const a = almacen({ cred: CRED, tokens: { access: 'acc-x', refresh: 'ref-1', expira: AHORA.getTime() + 3_600_000, cuenta: CUENTA } })
  let el = structuredClone(eleccion)
  const elecciones: AlmacenElecciones = {
    async leer() {
      return structuredClone(el)
    },
    async guardar(v) {
      el = structuredClone(v)
    },
  }
  const svc = crearServicioGcal({
    almacen: a,
    elecciones,
    pila: crearPilaDeshacer(),
    fetch: g.fetch,
    abrir: async () => undefined,
    zona: () => 'America/Argentina/Buenos_Aires',
    ahora: () => AHORA,
    urls: URLS,
    timeoutMs: 2_000,
  })
  return { svc, almacen: a, elecciones: () => el }
}

describe('Calendarios de Google: elegir cuáles se ven y dónde se crea', () => {
  it('lista los calendarios con permiso de escritura; por defecto se usa el principal', async () => {
    const { g } = googleVarios()
    const { svc } = servicio(g)
    const c = await svc.calendarios()
    expect(c.lista.map((x) => [x.id, x.puedeEscribir])).toEqual([
      [CUENTA, true],
      [OTRO, true],
      [SOLO_LEER, false],
    ])
    expect(c.elegidos).toEqual([CUENTA])
    expect(c.escritura).toBe(CUENTA)
    expect(c.aviso).toBe('')
  })

  it('sin red la lista queda vacía y trae un aviso, sin romper', async () => {
    const { g } = googleVarios()
    g.caerRed.activo = true
    const { svc } = servicio(g)
    const c = await svc.calendarios()
    expect(c.lista).toEqual([])
    expect(c.aviso).not.toBe('')
  })

  it('elegir calendarios baja eventos de todos los elegidos y no del que quedó afuera', async () => {
    const { g, otros } = googleVarios()
    otros.get(OTRO)!.set('x', { summary: 'Solo en trabajo', start: { dateTime: '2026-12-14T09:00:00-03:00' }, end: { dateTime: '2026-12-14T10:00:00-03:00' } })
    g.eventos.set('p1', { summary: 'Del principal', start: { dateTime: '2026-12-14T11:00:00-03:00' }, end: { dateTime: '2026-12-14T12:00:00-03:00' } })
    const { svc, almacen: a, elecciones } = servicio(g)
    await svc.elegirCalendarios([OTRO], OTRO)
    expect(elecciones()).toEqual({ ids: [OTRO], escritura: OTRO })
    const titulos = (a.datos.cache?.eventos ?? []).map((e) => `${e.calendarId}:${e.titulo}`).sort()
    expect(titulos).toEqual([`${OTRO}:Reunión de trabajo`, `${OTRO}:Solo en trabajo`])
  })

  it('crear escribe en el calendario de escritura elegido', async () => {
    const { g, escritos } = googleVarios()
    const { svc } = servicio(g)
    await svc.elegirCalendarios([CUENTA, OTRO], OTRO)
    const creado = await svc.crear({ titulo: 'Café', inicio: new Date(2026, 11, 15, 10, 0), fin: null, todoElDia: false })
    expect(creado.calendarId).toBe(OTRO)
    expect(escritos).toContain(`POST ${OTRO}`)
    expect(escritos.some((x) => x.startsWith('POST') && x.endsWith(CUENTA))).toBe(false)
  })

  it('no deja elegir ningún calendario, y agrega el de escritura si no estaba marcado', async () => {
    const { g } = googleVarios()
    const { svc, elecciones } = servicio(g)
    await expect(svc.elegirCalendarios([], '')).rejects.toThrow()
    await svc.elegirCalendarios([OTRO], CUENTA)
    expect(elecciones()).toEqual({ ids: [OTRO, CUENTA], escritura: CUENTA })
  })
})
