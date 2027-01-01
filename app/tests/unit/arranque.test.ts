import { describe, expect, it } from 'vitest'
import { PASOS_ARRANQUE, esUltimoPaso, pasoAcotado } from '../../src/core/arranque'

describe('primer arranque', () => {
  it('tiene tres pasos: micrófono, claves y F12', () => {
    expect(PASOS_ARRANQUE).toEqual(['microfono', 'claves', 'teclas'])
  })
  it('acota el paso al rango visible', () => {
    expect(pasoAcotado(-2)).toBe(0)
    expect(pasoAcotado(1)).toBe(1)
    expect(pasoAcotado(9)).toBe(2)
    expect(pasoAcotado(Number.NaN)).toBe(0)
  })
  it('detecta el último paso', () => {
    expect(esUltimoPaso(0)).toBe(false)
    expect(esUltimoPaso(2)).toBe(true)
    expect(esUltimoPaso(7)).toBe(true)
  })
})
