import { describe, expect, it } from 'vitest'
import { armarResumen } from '../../src/core/hoy'

describe('hoy.armarResumen', () => {
  it('arma texto con agenda y tareas', () => {
    const texto = armarResumen({
      agenda: [
        {
          id: 1,
          titulo: 'Reunión',
          inicio: '2026-10-30T15:00:00.000Z',
          fin: '2026-10-30T16:00:00.000Z',
          lugar: 'casa',
          todo_el_dia: false,
          creada: '2026-10-30T10:00:00.000Z',
        },
      ],
      tareas: [
        {
          id: 1,
          texto: 'Comprar pan',
          hecha: false,
          vencimiento: '2026-10-30',
          prioridad: 'p2',
          creada: '2026-10-30T10:00:00.000Z',
        },
      ],
      gastoUsdAyer: 0.0123,
      ahora: new Date('2026-10-30T12:00:00.000Z'),
    })
    expect(texto).toContain('Agenda')
    expect(texto).toContain('Reunión')
    expect(texto).toContain('Comprar pan')
    expect(texto).toContain('Gasto de ayer')
  })
})
