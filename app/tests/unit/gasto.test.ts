import { describe, expect, it } from 'vitest'
import { GROQ_USD_HORA, estimarGroqUsd, segundosDictado } from '../../src/core/gasto'
import { parsearTope, DEFECTO_USD } from '../../src/core/presupuesto'

describe('gasto / presupuesto', () => {
  it('segundosDictado', () => {
    expect(segundosDictado({ segundos: 12.5 })).toBe(12.5)
    expect(segundosDictado({ ms: 2500 })).toBe(2.5)
    expect(segundosDictado({ palabras: 150 })).toBe(60)
  })
  it('estimar groq', () => {
    expect(estimarGroqUsd(3600, GROQ_USD_HORA)).toBe(GROQ_USD_HORA)
  })
  it('presupuesto parse', () => {
    expect(DEFECTO_USD).toBe(60)
    expect(parsearTope('20,5')).toBe(20.5)
    expect(() => parsearTope('0')).toThrow()
    expect(() => parsearTope('abc')).toThrow()
  })
})

describe('presupuesto: tope escrito por el usuario', () => {
  it('acepta coma o punto', () => {
    expect(parsearTope('20')).toBe(20)
    expect(parsearTope(' 12,5 ')).toBe(12.5)
    expect(parsearTope('12.5')).toBe(12.5)
  })
  it('rechaza texto vacío o con basura con el mensaje de Linux', () => {
    expect(() => parsearTope('')).toThrow('Escribí un número, por ejemplo 20.')
    expect(() => parsearTope('20usd')).toThrow('Escribí un número, por ejemplo 20.')
    expect(() => parsearTope('abc')).toThrow('Escribí un número, por ejemplo 20.')
  })
  it('rechaza cero, negativos e infinito', () => {
    expect(() => parsearTope('0')).toThrow('El presupuesto tiene que ser mayor que 0.')
    expect(() => parsearTope('-3')).toThrow('El presupuesto tiene que ser mayor que 0.')
    expect(() => parsearTope('1e999')).toThrow('El presupuesto tiene que ser mayor que 0.')
  })
})
