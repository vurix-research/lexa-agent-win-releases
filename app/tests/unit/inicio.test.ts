import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { crearDeshacerOrden } from '../../src/core/deshacerOrden'
import { crearPilaDeshacer } from '../../src/core/deshacerAgenda'
import { aManana, ordenarPorUrgencia } from '../../src/core/urgente'
import { bloqueAgenda, contraAntes, fraseDelDia, renderInicio, reunionCerca, tarjetasNumeros, type DatosInicio } from '../../src/renderer/panel/inicio'
import { numerosDe } from '../../src/core/estadisticas'
import * as tareas from '../../src/core/tareas'
import { sinMicrofono } from '../../src/core/microfono'

let dir = ''
let ruta = ''
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lexa-hacer-'))
  ruta = path.join(dir, 'tareas.json')
})
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true })
})

describe('deshacer la última orden', () => {
  it('vuelve las tareas a como estaban', async () => {
    const d = crearDeshacerOrden(crearPilaDeshacer())
    await tareas.crear(ruta, 'uno')
    const r = await d.correr([ruta], () => tareas.crear(ruta, 'dos'))
    expect(r.sePuede).toBe(true)
    expect(await d.deshacer()).toBe(true)
    expect((await tareas.listar(ruta, 'todas')).map((t) => t.texto)).toEqual(['uno'])
    expect(await d.deshacer()).toBe(false)
  })

  it('no pisa un cambio posterior, ni ofrece deshacer lo que no cambió nada', async () => {
    const d = crearDeshacerOrden(crearPilaDeshacer())
    await d.correr([ruta], () => tareas.crear(ruta, 'uno'))
    await tareas.crear(ruta, 'a mano')
    expect(await d.deshacer()).toBe(false)
    expect((await tareas.listar(ruta, 'todas')).length).toBe(2)
    expect((await d.correr([ruta], async () => 'hora')).sePuede).toBe(false)
  })

  it('si la orden tocó Google Calendar usa la pila de la Agenda', async () => {
    const pila = crearPilaDeshacer()
    const d = crearDeshacerOrden(pila)
    let revertido = false
    await d.correr([ruta], async () => pila.agregar({ descripcion: 'x', revertir: async () => void (revertido = true) }))
    expect(await d.deshacer()).toBe(true)
    expect(revertido).toBe(true)
  })
})

describe('lo urgente primero', () => {
  const ahora = new Date(2026, 11, 25, 12, 0)
  const t = (texto: string, vencimiento: string | null, prioridad = 'p2', hecha = false) => ({ texto, vencimiento, prioridad, hecha })

  it('vencidas, después prioridad y fecha; las hechas no aparecen', () => {
    const orden = ordenarPorUrgencia(
      [t('sin fecha', null), t('p1', null, 'p1'), t('vencida', '2026-12-20T10:00:00', 'p3'), t('hecha', null, 'p1', true)],
      ahora,
    )
    expect(orden.map((x) => x.texto)).toEqual(['vencida', 'p1', 'sin fecha'])
  })

  it('«Mañana» deja la misma hora, contando desde hoy', () => {
    expect(aManana('2026-12-20T18:30:00', ahora)).toBe('2026-12-26T18:30:00')
    expect(aManana(null, ahora)).toBe('2026-12-26T09:00:00')
  })

  it('dice el día en una frase', () => {
    const base = { agenda: [], tareas_total: 0, tareas_hechas: 0 }
    expect(fraseDelDia(base)).toBe('No tenés nada pendiente.')
    expect(fraseDelDia({ ...base, tareas_total: 3, tareas_hechas: 2 })).toBe('Tenés 1 tarea.')
    expect(fraseDelDia({ ...base, agenda: [evento(1, 15)], tareas_total: 7 })).toBe('Tenés 1 evento y 7 tareas.')
  })
})

const evento = (id: number, hora: number, dia = 25) => ({
  id,
  titulo: `Evento ${id}`,
  inicio: new Date(2026, 11, dia, hora).toISOString(),
  fin: new Date(2026, 11, dia, hora + 1).toISOString(),
  lugar: '',
  todo_el_dia: false,
})

describe('Inicio con el orden de Linux', () => {
  // Los gráficos miran el tema en <html>.
  beforeEach(() => void vi.stubGlobal('document', { documentElement: { classList: { contains: () => false } } }))
  afterEach(() => void vi.unstubAllGlobals())
  const ahora = new Date(2026, 11, 25, 12, 0)
  const num = numerosDe([], [], 'hoy', ahora)
  const datos = (cambios: Partial<DatosInicio> = {}): DatosInicio => ({
    panel: {
      saludo: 'Buenas tardes', fecha: 'viernes, 25 de diciembre', agenda: [], tareas: [], tareas_hechas: 0, tareas_total: 0,
      stats: { palabras_semana: 0, por_dia: [], numeros: { hoy: num, semana: num, mes: num }, hay_ordenes: false },
      ultimosDictados: [], gasto: { usd_hoy: 0, usd_mes: 0, tope_mes: 25, llamadas_hoy: 0 },
    },
    prefs: { periodoNumeros: 'semana', pasosOcultos: false },
    conexiones: {
      oido: { servicio: '', conectado: false },
      cerebro: { servicio: '', conectado: false, mascara: '', modelo: '', url: '' },
    },
    calendario: false,
    ...cambios,
  })
  const bloques = (html: string) => [...html.matchAll(/<(?:section|div) class="[^"]*entra-bloque" data-testid="([\w-]+)"/g)].map((m) => m[1])

  it('va en el mismo orden y sin los bloques viejos', () => {
    const html = renderInicio(datos(), ahora)
    expect(bloques(html)).toEqual(['hacer', 'primeros-pasos', 'numeros', 'agenda', 'tareas', 'semana', 'ultimos'])
    expect(html).not.toMatch(/data-testid="(gasto|hoy-leer|hacer-urgente)"/)
  })

  it('«Primeros pasos» se va al ocultarlo', () => {
    expect(bloques(renderInicio(datos({ prefs: { periodoNumeros: 'hoy', pasosOcultos: true } }), ahora))).not.toContain('primeros-pasos')
  })

  it('para hablar hay un solo botón de micrófono, con su nombre para el lector de pantalla', () => {
    const html = renderInicio(datos(), ahora)
    expect(html).toMatch(/data-testid="hacer-decir"[^>]*aria-label="Hablar"><svg/)
    expect(html.match(/boton-mic/g)).toHaveLength(1)
  })

  it('ofrece conectar el calendario solo si no hay ninguno', () => {
    expect(renderInicio(datos(), ahora)).toContain('inicio-conectar-agenda')
    expect(renderInicio(datos({ calendario: true }), ahora)).not.toContain('inicio-conectar-agenda')
  })

  it('los números se comparan con el período pasado', () => {
    expect(contraAntes('semana', 128, 100)).toEqual({ texto: '+28 % vs semana pasada', clase: ' delta-sube' })
    expect(contraAntes('hoy', 50, 100)).toEqual({ texto: '−50 % vs ayer a esta hora', clase: ' delta-baja' })
    expect(contraAntes('mes', 5000, 10)).toEqual({ texto: '+4.990 vs mes pasado', clase: ' delta-sube' })
    expect(contraAntes('mes', 5, 0)).toEqual({ texto: 'este mes', clase: '' })
  })

  it('las hechas de hoy van contra el total del día', () => {
    const html = tarjetasNumeros({ ...datos().panel, tareas_hechas: 2, tareas_total: 9 }, 'semana')
    expect(html).toContain('de 9 del día')
    expect(html).toContain('width:22.2%')
  })

  it('con más de 4 eventos saca los que ya pasaron; con menos, ofrece agregar', () => {
    const muchos = [evento(1, 8), evento(2, 9), evento(3, 13), evento(4, 14), evento(5, 15), evento(6, 16)]
    const html = bloqueAgenda(muchos, ahora)
    expect([...html.matchAll(/>(Evento \d)</g)].map((m) => m[1])).toEqual(['Evento 3', 'Evento 4', 'Evento 5', 'Evento 6'])
    expect(html).not.toContain('inicio-agregar-evento')
    expect(bloqueAgenda([evento(1, 8)], ahora)).toContain('inicio-agregar-evento')
  })

  it('Grabar aparece 10 minutos antes y hasta 10 después de empezar', () => {
    const e = [evento(1, 15)]
    const a = (h: number, m: number) => reunionCerca(e, new Date(2026, 11, 25, h, m))
    expect([a(14, 49), a(14, 51), a(15, 9), a(15, 11)]).toEqual([false, true, true, false])
  })

  it('escapa lo que viene de afuera', () => {
    expect(bloqueAgenda([{ ...evento(1, 15), titulo: '<img src=x>' }], ahora)).not.toContain('<img')
  })
})

describe('hablar sin micrófono', () => {
  it('solo lo da por faltante si la lista de dispositivos no trae ninguno', async () => {
    expect(await sinMicrofono(async () => [{ kind: 'audiooutput' }])).toBe(true)
    expect(await sinMicrofono(async () => [{ kind: 'audioinput' }])).toBe(false)
    expect(await sinMicrofono(async () => Promise.reject(new Error('no se puede')))).toBe(false)
  })
})
