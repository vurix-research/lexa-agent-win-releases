import { describe, expect, it } from 'vitest'
import { buscar } from '../../src/core/buscar'

describe('buscar', () => {
  it('lista destinos con q vacío', () => {
    const hits = buscar('')
    expect(hits.some((h) => h.pagina === 'inicio')).toBe(true)
    expect(hits.some((h) => h.accion === 'nueva_tarea')).toBe(true)
  })

  it('encuentra tareas y eventos', () => {
    const hits = buscar('dentista', {
      tareas: [{ id: 1, texto: 'llamar dentista', hecha: false }],
      eventos: [{ id: 2, titulo: 'Dentista', inicio: '2026-10-30T10:00:00.000Z' }],
    })
    expect(hits.some((h) => h.tipo === 'tarea')).toBe(true)
    expect(hits.some((h) => h.tipo === 'evento')).toBe(true)
  })
})
