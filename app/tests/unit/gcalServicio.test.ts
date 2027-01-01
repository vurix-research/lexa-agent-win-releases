import { describe, it, expect, vi } from 'vitest'
import { T } from '../../src/core/textos'
import type { AlmacenGcal, DatosGcal } from '../../src/core/gcalCuenta'
import { crearServicioGcal } from '../../src/main/gcalServicio'
import { BASE_FAKE, CUENTA, crearFakeGoogle } from './gcalFake'

vi.mock('electron', () => ({
  app: { getPath: () => '/nunca/usado' },
  safeStorage: { isEncryptionAvailable: () => false },
  shell: { openExternal: async () => undefined },
}))

const CRED = { clientId: 'cliente-de-prueba-123.apps.googleusercontent.com', clientSecret: 'secreto-prueba' }
const URLS = { token: `${BASE_FAKE}/token`, revoke: `${BASE_FAKE}/revoke`, api: BASE_FAKE, auth: 'https://accounts.example/auth' }
const AHORA = new Date(2026, 11, 14, 12, 0, 0)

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

function servicioCon(g: ReturnType<typeof crearFakeGoogle>, datos: DatosGcal = {}) {
  const a = almacen({
    cred: CRED,
    tokens: { access: 'acc-x', refresh: 'ref-1', expira: AHORA.getTime() + 3_600_000, cuenta: CUENTA },
    ...datos,
  })
  const svc = crearServicioGcal({
    almacen: a,
    fetch: g.fetch,
    abrir: async () => undefined,
    zona: () => 'America/Argentina/Buenos_Aires',
    ahora: () => AHORA,
    urls: URLS,
    timeoutMs: 2_000,
  })
  return { svc, almacen: a }
}

const EVENTO_1 = {
  summary: 'Reunión',
  start: { dateTime: '2026-12-14T15:00:00-03:00' },
  end: { dateTime: '2026-12-14T16:00:00-03:00' },
}

describe('gcalServicio: agenda con Google (fake)', () => {
  it('sincroniza, deja los eventos en caché y los da con ids numéricos para la agenda', async () => {
    const g = crearFakeGoogle()
    g.eventos.set('e1', { ...EVENTO_1 })
    const { svc, almacen: a } = servicioCon(g)
    await svc.sincronizar()
    expect(a.datos.cache?.eventos).toHaveLength(1)
    const rango = await svc.eventosRango(new Date(2026, 11, 14, 0, 0), new Date(2026, 11, 15, 0, 0))
    expect(rango).toHaveLength(1)
    expect(rango[0]?.panelId).toBeGreaterThanOrEqual(1_000_000_000)
    expect(svc.esPanelId(rango[0]!.panelId)).toBe(true)
    expect(svc.esPanelId(3)).toBe(false)
  })

  it('crear, mover conservando la duración, editar y borrar hablan con Google', async () => {
    const g = crearFakeGoogle()
    const { svc, almacen: a } = servicioCon(g)
    const creado = await svc.crear({ titulo: 'Dentista', inicio: new Date(2026, 11, 15, 10, 0), fin: null, todoElDia: false })
    expect(g.eventos.size).toBe(1)
    expect(a.datos.cache?.eventos.map((e) => e.titulo)).toEqual(['Dentista'])

    const panelId = (await svc.eventosRango(new Date(2026, 11, 15), new Date(2026, 11, 16)))[0]!.panelId
    const movido = await svc.actualizar(panelId, { inicio: new Date(2026, 11, 16, 11, 0) })
    expect(movido).not.toBeNull()
    const cuerpo = g.eventos.get(creado.id)!
    expect(cuerpo.start?.dateTime).toMatch(/^2026-12-16T11:00:00/)
    expect(new Date(cuerpo.end!.dateTime!).getTime() - new Date(cuerpo.start!.dateTime!).getTime()).toBe(3_600_000)

    await svc.actualizar(panelId, { titulo: 'Dentista (control)' })
    expect(g.eventos.get(creado.id)?.summary).toBe('Dentista (control)')

    expect(await svc.borrar(panelId)).toBe(true)
    expect(g.eventos.has(creado.id)).toBe(false)
    expect(a.datos.cache?.eventos).toHaveLength(0)
  })

  it('sin red no se congela: la sincronización marca offline y deja lo último bajado', async () => {
    const g = crearFakeGoogle()
    g.eventos.set('e1', { ...EVENTO_1 })
    const { svc } = servicioCon(g)
    await svc.sincronizar()
    g.caerRed.activo = true
    const estado = await svc.sincronizar()
    expect(estado.offline).toBe(true)
    expect(estado.ultimoError).toBe(T.CAL_SIN_RED_GOOGLE)
    const rango = await svc.eventosRango(new Date(2026, 11, 14), new Date(2026, 11, 15))
    expect(rango).toHaveLength(1)
  })

  it('crear sin red dice que el cambio no se guardó en Google', async () => {
    const g = crearFakeGoogle()
    g.caerRed.activo = true
    const { svc } = servicioCon(g)
    await expect(svc.crear({ titulo: 'Algo', inicio: AHORA, fin: null })).rejects.toThrow(T.CAL_OFFLINE_CAMBIO)
  })

  it('desconectar borra tokens y caché, y deja de tener ids de Google', async () => {
    const g = crearFakeGoogle()
    g.eventos.set('e1', { ...EVENTO_1 })
    const { svc, almacen: a } = servicioCon(g)
    await svc.sincronizar()
    await svc.desconectar()
    expect(a.datos.tokens).toBeUndefined()
    expect(a.datos.cache).toBeUndefined()
    expect((await svc.estado()).conectado).toBe(false)
  })
})

describe('gcalServicio: Ordenar con IA y presupuesto', () => {
  it('sin confirmar no llama a la IA y devuelve el costo para preguntar', async () => {
    const g = crearFakeGoogle()
    g.eventos.set('e1', { ...EVENTO_1 })
    g.eventos.set('e2', { ...EVENTO_1 })
    const { svc } = servicioCon(g)
    await svc.sincronizar()
    let llamadas = 0
    const r = await svc.ordenar({
      conIa: true,
      confirmado: false,
      presupuestoPermite: async () => true,
      llamarIa: async () => {
        llamadas++
        return '[]'
      },
      costoEstimado: () => 0.0012,
      desde: new Date(2026, 11, 14),
      hasta: new Date(2026, 11, 21),
    })
    expect(llamadas).toBe(0)
    expect(r.pideConfirmar).toBe(true)
    expect(r.costo).toBeCloseTo(0.0012)
    expect(r.propuestas.some((p) => p.tipo === 'duplicado')).toBe(true)
  })

  it('sin presupuesto no llama a la IA y avisa el tope', async () => {
    const g = crearFakeGoogle()
    g.eventos.set('e1', { ...EVENTO_1 })
    const { svc } = servicioCon(g)
    await svc.sincronizar()
    let llamadas = 0
    const r = await svc.ordenar({
      conIa: true,
      confirmado: true,
      presupuestoPermite: async () => false,
      llamarIa: async () => {
        llamadas++
        return '[]'
      },
      costoEstimado: () => 0.001,
      desde: new Date(2026, 11, 14),
      hasta: new Date(2026, 11, 21),
    })
    expect(llamadas).toBe(0)
    expect(r.aviso).toBe(T.TOPE_API)
  })

  it('con confirmación suma las propuestas de la IA y aplica solo las borrables que la app mostró', async () => {
    const g = crearFakeGoogle()
    g.eventos.set('e1', { ...EVENTO_1 })
    g.eventos.set('e2', { ...EVENTO_1 })
    const { svc } = servicioCon(g)
    await svc.sincronizar()
    const r = await svc.ordenar({
      conIa: true,
      confirmado: true,
      presupuestoPermite: async () => true,
      llamarIa: async () =>
        JSON.stringify([{ id: 'ia1', tipo: 'duplicado', texto: 'Repetido', accion: 'borrar', event_id: 'no-existe' }]),
      costoEstimado: () => 0.001,
      desde: new Date(2026, 11, 14),
      hasta: new Date(2026, 11, 21),
    })
    const dup = r.propuestas.find((p) => p.tipo === 'duplicado')!
    expect(dup).toBeDefined()
    const hechas = await svc.aplicar([dup.id, 'id-inventado'])
    expect(hechas).toBe(1)
    expect(g.eventos.size).toBe(1)
  })
})
