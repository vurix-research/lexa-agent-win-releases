import { describe, expect, it } from 'vitest'
import { avisosParaMostrar, perdidosDesde, vencidos } from '../../src/core/recordatorios'

describe('recordatorios', () => {
  it('detecta aviso en ventana', () => {
    const ahora = new Date('2026-10-30T12:00:00.000Z')
    const inicio = new Date(ahora.getTime() + 10 * 60_000).toISOString()
    const avisos = vencidos({
      eventos: [
        {
          id: 1,
          titulo: 'Cita',
          inicio,
          fin: '',
          lugar: '',
          todo_el_dia: false,
          creada: ahora.toISOString(),
          recordar_min: 10,
        },
      ],
      ahora,
      graceMs: 60_000,
      horizonMs: 60_000,
    })
    expect(avisos.length).toBe(1)
    expect(avisos[0]!.titulo).toBe('Cita')
  })
})

describe('recordatorios: cada aviso sale una sola vez', () => {
  const ahora = new Date('2026-12-14T12:00:00.000Z')
  const evento = (inicioMin: number) => ({
    id: 7,
    titulo: 'Llamar',
    inicio: new Date(ahora.getTime() + inicioMin * 60_000).toISOString(),
    fin: '',
    lugar: '',
    todo_el_dia: false,
    creada: ahora.toISOString(),
    recordar_min: 0,
  })

  it('muestra un vencido una vez: la marca queda y el siguiente tick no repite', () => {
    const eventos = [evento(0)]
    const p1 = avisosParaMostrar({ eventos, ahora, marcas: {} })
    expect(p1.disparar.map((a) => a.titulo)).toEqual(['Llamar'])
    const p2 = avisosParaMostrar({ eventos, ahora: new Date(ahora.getTime() + 20_000), marcas: p1.marcas })
    expect(p2.disparar).toHaveLength(0)
  })

  it('un aviso que venció mientras la app dormía no se muestra (sin spam)', () => {
    const eventos = [evento(-120)] // venció hace 2 h
    const p = avisosParaMostrar({ eventos, ahora, marcas: {} })
    expect(p.disparar).toHaveLength(0)
  })

  it('un aviso vencido hace poco, con la app ocupada, igual sale', () => {
    const eventos = [evento(-3)]
    const p = avisosParaMostrar({ eventos, ahora, marcas: {} })
    expect(p.disparar).toHaveLength(1)
  })

  it('no muestra avisos que todavía no vencen y poda marcas viejas', () => {
    const p = avisosParaMostrar({
      eventos: [evento(5)],
      ahora,
      marcas: { 'x:1:a': new Date(ahora.getTime() - 3 * 3_600_000).toISOString(), 'e:7:b': new Date(ahora.getTime() - 60_000).toISOString() },
    })
    expect(p.disparar).toHaveLength(0)
    expect(Object.keys(p.marcas)).toEqual(['e:7:b'])
  })
})

describe('recordatorios perdidos mientras la PC dormía', () => {
  const tarea = (id: number, vencimiento: string) => ({
    id,
    texto: `tarea ${id}`,
    hecha: false,
    vencimiento,
    recordar_min: 0,
    responsable: '',
  })

  it('cuenta los que vencieron después de la última vez viva y fuera de la gracia, una sola vez', () => {
    const desde = new Date('2026-10-30T10:00:00.000Z')
    const ahora = new Date('2026-10-30T13:00:00.000Z')
    const tareas = [tarea(1, '2026-10-30T10:30:00.000Z'), tarea(2, '2026-10-30T11:00:00.000Z'), tarea(3, '2026-10-30T09:00:00.000Z')]
    // tarea 3 venció antes de `desde`: no cuenta
    const a = perdidosDesde({ tareas: tareas as never, ahora, desde, marcas: {} })
    expect(a.perdidos.map((p) => p.titulo)).toEqual(['tarea 1', 'tarea 2'])
    const b = perdidosDesde({ tareas: tareas as never, ahora, desde, marcas: a.marcas })
    expect(b.perdidos).toEqual([])
  })

  it('no cuenta los que todavía caen dentro de la gracia (los dispara avisosParaMostrar)', () => {
    const ahora = new Date('2026-10-30T13:00:00.000Z')
    const tareas = [tarea(4, '2026-10-30T12:55:00.000Z')]
    const r = perdidosDesde({ tareas: tareas as never, ahora, desde: new Date('2026-10-30T12:00:00.000Z'), marcas: {} })
    expect(r.perdidos).toEqual([])
  })
})
