import { describe, it, expect, vi } from 'vitest'
import { crearPilaDeshacer } from '../../src/core/deshacerAgenda'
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

function servicioCon(g: ReturnType<typeof crearFakeGoogle>, datos: DatosGcal = {}, pila = crearPilaDeshacer()) {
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
    pila,
  })
  return { svc, almacen: a, pila }
}

const EVENTO_1 = {
  summary: 'Reunión',
  start: { dateTime: '2026-12-14T15:00:00-03:00' },
  end: { dateTime: '2026-12-14T16:00:00-03:00' },
}

describe('Deshacer de la Agenda (pila y lotes de Google)', () => {
  it('pila vacía no revierte nada y el lote se quita tras deshacer', async () => {
    const p = crearPilaDeshacer(2)
    expect(await p.deshacer()).toBeNull()
    let n = 0
    p.agregar({ descripcion: 'a', revertir: async () => { n++ } })
    p.agregar({ descripcion: 'b', revertir: async () => { n++ } })
    p.agregar({ descripcion: 'c', revertir: async () => { n++ } })
    expect(p.tamano()).toBe(2)
    expect(await p.deshacer()).toBe('c')
    expect(await p.deshacer()).toBe('b')
    expect(await p.deshacer()).toBeNull()
    expect(n).toBe(2)
  })

  it('deshacer un alta la borra en Google y de la caché', async () => {
    const g = crearFakeGoogle()
    const { svc, almacen: a, pila } = servicioCon(g)
    await svc.crear({ titulo: 'Dentista', inicio: new Date(2026, 11, 15, 10, 0), fin: null, todoElDia: false })
    expect(await pila.deshacer()).toContain('Dentista')
    expect(g.eventos.size).toBe(0)
    expect(a.datos.cache?.eventos).toHaveLength(0)
  })

  it('deshacer un borrado vuelve a crear el evento con sus datos', async () => {
    const g = crearFakeGoogle()
    g.eventos.set('e1', { ...EVENTO_1 })
    const { svc, almacen: a, pila } = servicioCon(g)
    await svc.sincronizar()
    const panelId = (await svc.eventosRango(new Date(2026, 11, 14), new Date(2026, 11, 15)))[0]!.panelId
    await svc.borrar(panelId)
    expect(g.eventos.size).toBe(0)
    await pila.deshacer()
    expect(g.eventos.size).toBe(1)
    const [vuelto] = [...g.eventos.values()]
    expect(vuelto?.summary).toBe('Reunión')
    expect(a.datos.cache?.eventos.map((e) => e.titulo)).toEqual(['Reunión'])
  })

  it('deshacer una edición vuelve el título anterior', async () => {
    const g = crearFakeGoogle()
    const { svc, pila } = servicioCon(g)
    const creado = await svc.crear({ titulo: 'Turno', inicio: new Date(2026, 11, 15, 10, 0), fin: null, todoElDia: false })
    const panelId = (await svc.eventosRango(new Date(2026, 11, 15), new Date(2026, 11, 16)))[0]!.panelId
    await svc.actualizar(panelId, { titulo: 'Turno cambiado' })
    expect(g.eventos.get(creado.id)?.summary).toBe('Turno cambiado')
    await pila.deshacer()
    expect(g.eventos.get(creado.id)?.summary).toBe('Turno')
  })

  it('Ordenar aplicado deja un solo lote: deshacer restaura todos los borrados', async () => {
    const g = crearFakeGoogle()
    g.eventos.set('e1', { ...EVENTO_1 })
    g.eventos.set('e2', { ...EVENTO_1 })
    g.eventos.set('e3', { ...EVENTO_1 })
    const { svc, pila } = servicioCon(g)
    await svc.sincronizar()
    const r = await svc.ordenar({
      conIa: false,
      confirmado: true,
      presupuestoPermite: async () => true,
      llamarIa: async () => '[]',
      costoEstimado: () => 0,
      desde: new Date(2026, 11, 14),
      hasta: new Date(2026, 11, 21),
    })
    const borrables = r.propuestas.filter((p) => p.accion === 'borrar')
    expect(borrables.length).toBe(2)
    expect(await svc.aplicar(borrables.map((p) => p.id))).toBe(2)
    expect(g.eventos.size).toBe(1)
    expect(pila.tamano()).toBe(1)
    await pila.deshacer()
    expect(g.eventos.size).toBe(3)
    expect(pila.vacia()).toBe(true)
  })
})
