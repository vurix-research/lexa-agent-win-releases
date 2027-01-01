import { beforeEach, describe, expect, it } from 'vitest'
import { clasificar } from '../../src/core/ordenes/clasificar'
import { procesarFrase } from '../../src/core/ordenes/index'
import { limpiarPendienteAgenda, type BackendAgenda } from '../../src/core/agendaVoz'
import type { Evento } from '../../src/core/agenda'
import { T } from '../../src/core/textos'

const AHORA = new Date(2026, 11, 14, 12, 0, 0)

function evento(id: number, titulo: string, dia: number, hora: number): Evento {
  const ini = new Date(2026, 11, dia, hora, 0, 0)
  const fin = new Date(ini.getTime() + 3_600_000)
  return { id, titulo, inicio: ini.toISOString(), fin: fin.toISOString(), lugar: '', todo_el_dia: false, creada: '' }
}

function fakeAgenda(inicial: Evento[]) {
  const eventos = [...inicial]
  const llamadas: string[] = []
  const backend: BackendAgenda = {
    async buscar(desde, hasta) {
      return eventos.filter((e) => {
        const t = new Date(e.inicio).getTime()
        return t >= desde.getTime() && t < hasta.getTime()
      })
    },
    async crear(p) {
      llamadas.push(`crear:${p.titulo}`)
      const ev = { ...evento(900 + eventos.length, p.titulo, p.inicio.getDate(), p.inicio.getHours()), inicio: p.inicio.toISOString() }
      eventos.push(ev)
      return ev
    },
    async mover(id, inicio) {
      llamadas.push(`mover:${id}:${inicio.getHours()}:${inicio.getMinutes()}`)
      const ev = eventos.find((e) => e.id === id)!
      ev.inicio = inicio.toISOString()
      return ev
    },
    async borrar(id) {
      llamadas.push(`borrar:${id}`)
      const i = eventos.findIndex((e) => e.id === id)
      eventos.splice(i, 1)
    },
  }
  let deshacer: string | null = null
  const ctx = {
    backend: async () => backend,
    deshacer: async () => deshacer,
    ahora: AHORA,
    ahoraMs: () => tiempo.ms,
  }
  const tiempo = { ms: Date.parse(AHORA.toISOString()) }
  return {
    llamadas,
    eventos,
    setDeshacer(v: string | null) {
      deshacer = v
    },
    opts: {
      rutas: { tareasPath: '/nunca/t.json', agendaPath: '/nunca/a.json' },
      usarLlm: false,
      ahora: AHORA,
      agenda: { backend: ctx.backend, deshacer: ctx.deshacer, ahoraMs: () => tiempo.ms },
    },
    tiempo,
  }
}

describe('Órdenes de agenda: clasificación (es y en)', () => {
  it('reconoce mover, borrar, deshacer y los de crear/listar en inglés', () => {
    expect(clasificar('mové la reunión con Ana a las 11').intent).toBe('agenda_mover')
    expect(clasificar('mové la reunión con Ana a las 11')).toMatchObject({ q: 'con ana', extra: '11' })
    expect(clasificar('move the meeting with Ana to 11')).toMatchObject({ intent: 'agenda_mover', q: 'with ana', extra: '11' })
    expect(clasificar('borrá el evento dentista').intent).toBe('agenda_borrar')
    expect(clasificar('borrá el evento dentista').q).toBe('dentista')
    expect(clasificar('delete the event dentist').intent).toBe('agenda_borrar')
    expect(clasificar('deshacé el último cambio del calendario').intent).toBe('agenda_deshacer')
    expect(clasificar('undo').intent).toBe('agenda_deshacer')
    expect(clasificar('schedule dentist tomorrow at 10').intent).toBe('agenda_crear')
    expect(clasificar('what do I have today').intent).toBe('agenda_listar')
    expect(clasificar('agendá dentista mañana a las 10').intent).toBe('agenda_crear')
    expect(clasificar('qué tengo hoy').intent).toBe('agenda_listar')
  })

  it('no toma las órdenes de tareas como agenda', () => {
    expect(clasificar('borrá la tarea comprar pan').intent).not.toBe('agenda_borrar')
    expect(clasificar('deshacé la tarea').intent).not.toBe('agenda_deshacer')
  })
})

describe('Órdenes de agenda: flujo con backend falso', () => {
  beforeEach(() => limpiarPendienteAgenda())

  it('agendar con hora guarda directo; sin hora pregunta y la respuesta completa el alta', async () => {
    const f = fakeAgenda([])
    const r1 = await procesarFrase('agendá dentista mañana a las 10', f.opts)
    expect(r1.ok).toBe(true)
    expect(f.llamadas).toEqual(['crear:Dentista'])
    const r2 = await procesarFrase('agendá cita con ana mañana', f.opts)
    expect(r2.texto).toBe(T.AGV_A_QUE_HORA)
    expect(f.llamadas).toHaveLength(1)
    await procesarFrase('a las 15', f.opts)
    expect(f.llamadas).toHaveLength(2)
  })

  it('mover pide sí/no; con sí mueve la hora del evento', async () => {
    const f = fakeAgenda([evento(1, 'Dentista', 15, 9)])
    const pide = await procesarFrase('mové dentista a las 11', f.opts)
    expect(pide.texto).toBe(T.AGV_MUEVO.replace('{t}', 'Dentista').replace('{h}', '11:00'))
    expect(f.llamadas).toEqual([])
    const hecho = await procesarFrase('sí', f.opts)
    expect(f.llamadas).toEqual(['mover:1:11:0'])
    expect(hecho.ok).toBe(true)
  })

  it('mover con no no toca nada', async () => {
    const f = fakeAgenda([evento(1, 'Dentista', 15, 9)])
    await procesarFrase('mové dentista a las 11', f.opts)
    const r = await procesarFrase('no', f.opts)
    expect(r.texto).toBe(T.AGV_CANCELADO)
    expect(f.llamadas).toEqual([])
  })

  it('borrar pide confirmación y por defecto no borra', async () => {
    const f = fakeAgenda([evento(1, 'Dentista', 15, 9)])
    const pide = await procesarFrase('borrá el evento dentista', f.opts)
    expect(pide.texto).toBe(T.AGV_CANCELO.replace('{t}', 'Dentista'))
    expect(f.llamadas).toEqual([])
    await procesarFrase('sí', f.opts)
    expect(f.llamadas).toEqual(['borrar:1'])
  })

  it('si hay varias coincidencias pregunta cuál, y el número elige', async () => {
    const f = fakeAgenda([evento(1, 'Reunión equipo', 15, 9), evento(2, 'Reunión cliente', 15, 14)])
    const f2 = fakeAgenda([evento(1, 'Revisión cliente A', 15, 9), evento(2, 'Revisión cliente B', 15, 14)])
    const lista = await procesarFrase('borrá el evento revisión cliente', f2.opts)
    expect(lista.texto).toContain('Revisión cliente B')
    await procesarFrase('2', f2.opts)
    expect(f2.llamadas).toEqual([])
    await procesarFrase('sí', f2.opts)
    expect(f2.llamadas).toEqual(['borrar:2'])
    expect(f).toBeDefined()
  })

  it('no encuentra el evento y lo dice', async () => {
    const f = fakeAgenda([evento(1, 'Dentista', 15, 9)])
    const r = await procesarFrase('borrá el evento yoga', f.opts)
    expect(r.ok).toBe(false)
    expect(r.texto).toBe(T.AGV_NO_ENCONTRE.replace('{q}', 'yoga'))
  })

  it('una pregunta vencida (más de 90 s) no se toma como sí', async () => {
    const f = fakeAgenda([evento(1, 'Dentista', 15, 9)])
    await procesarFrase('borrá el evento dentista', f.opts)
    f.tiempo.ms += 91_000
    const r = await procesarFrase('sí', f.opts)
    expect(f.llamadas).toEqual([])
    expect(r.intent).not.toBe('agenda_borrar')
  })

  it('deshacer usa la pila compartida y avisa si no hay nada', async () => {
    const f = fakeAgenda([])
    const vacio = await procesarFrase('deshacer', f.opts)
    expect(vacio.ok).toBe(false)
    expect(vacio.texto).toBe(T.CAL_NADA_DESHACER)
    f.setDeshacer('Ordenar: 2 cambio(s)')
    const ok = await procesarFrase('deshacer', f.opts)
    expect(ok.ok).toBe(true)
    expect(ok.texto).toBe(T.DESHECHO)
  })
})
