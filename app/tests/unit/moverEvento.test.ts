import { describe, expect, it } from 'vitest'
import { esIsoConHora, fechasMovidas } from '../../src/core/moverEvento.js'

const H = 60 * 60 * 1000

describe('fechasMovidas', () => {
  it('corre el fin con el inicio y conserva la duración', () => {
    const ev = { inicio: '2026-12-10T10:00:00.000Z', fin: '2026-12-10T12:30:00.000Z' }
    const out = fechasMovidas(ev, '2026-12-11T09:00:00.000Z')
    expect(out.inicio).toBe('2026-12-11T09:00:00.000Z')
    expect(new Date(out.fin).getTime() - new Date(out.inicio).getTime()).toBe(2.5 * H)
  })

  it('sin fin usa una hora, como el alta por defecto', () => {
    const out = fechasMovidas({ inicio: '2026-12-10T10:00:00.000Z', fin: null }, '2026-12-10T15:00:00.000Z')
    expect(new Date(out.fin).getTime() - new Date(out.inicio).getTime()).toBe(H)
  })
})

describe('esIsoConHora', () => {
  it('reconoce ISO con hora y rechaza frases', () => {
    expect(esIsoConHora('2026-10-25T10:00:00')).toBe(true)
    expect(esIsoConHora('mañana a las 11')).toBe(false)
    expect(esIsoConHora('2026-13-45T99:00')).toBe(false)
  })
})
