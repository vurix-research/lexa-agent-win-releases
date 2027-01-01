import { describe, expect, it } from 'vitest'
import { anterior, desde, separar, serie } from '../../src/core/periodos'
import { numerosDe } from '../../src/core/estadisticas'

// Jueves 17 de diciembre de 2026, 10:05.
const AHORA = new Date(2026, 11, 17, 10, 5)
const el = (mes: number, dia: number, hora = 9, palabras = 1) => ({ cuando: new Date(2026, mes - 1, dia, hora), palabras })

describe('períodos de Inicio', () => {
  it('la semana arranca el lunes, también si hoy es domingo', () => {
    expect(desde('semana', AHORA)).toEqual(new Date(2026, 11, 14))
    expect(desde('semana', new Date(2026, 11, 20, 23))).toEqual(new Date(2026, 11, 14))
  })

  it('compara con el mismo tramo del período pasado', () => {
    expect(anterior('hoy', AHORA)).toEqual([new Date(2026, 11, 16), new Date(2026, 11, 16, 10, 5)])
    expect(anterior('semana', AHORA)).toEqual([new Date(2026, 11, 7), new Date(2026, 11, 10, 10, 5)])
    expect(anterior('mes', AHORA)).toEqual([new Date(2026, 10, 1), new Date(2026, 10, 17, 10, 5)])
  })

  it('el 31 se compara con el mes pasado entero, aunque tenga 30 días', () => {
    const [ini, fin] = anterior('mes', new Date(2026, 11, 31, 12))
    expect([ini, fin]).toEqual([new Date(2026, 10, 1), new Date(2026, 11, 1)])
    // Lo dictado justo a las 00:00 del 1 es de este mes: no cuenta dos veces.
    const r = separar([{ cuando: new Date(2026, 11, 1) }], 'mes', new Date(2026, 11, 31, 12))
    expect([r.filas.length, r.antes.length]).toEqual([1, 0])
  })

  it('la serie va por hora si es hoy y por día si es semana', () => {
    expect(serie([el(12, 17, 9), el(12, 17, 9)], 'hoy', AHORA)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0])
    expect(serie([el(12, 14, 9, 5), el(12, 17, 9, 7)], 'semana', AHORA, (f) => f.palabras)).toEqual([5, 0, 0, 7])
  })

  it('un dictado de la noche cuenta en su día local', () => {
    expect(numerosDe([el(12, 16, 23, 40)], [], 'hoy', AHORA)).toMatchObject({ palabras: 0, palabras_antes: 0 })
    const n = numerosDe([el(12, 16, 9, 40), el(12, 17, 9, 150)], [el(12, 17)], 'hoy', AHORA)
    expect(n).toMatchObject({ palabras: 150, palabras_antes: 40, ordenes: 1, ordenes_antes: 0, dictados: 1 })
    expect(n.minutos).toBeCloseTo(2.75)
  })
})
