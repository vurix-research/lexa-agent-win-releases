import { describe, expect, it } from 'vitest'
import {
  errorHumano,
  formatearBytes,
  formatearDuracion,
  formatearFecha,
  formatearHora,
  formatearUsd,
  marcaTiempo,
  miles,
  normalizar,
  saludo,
  tiempoAhorrado,
  truncar,
} from '../../src/core/util'

describe('util', () => {
  it('miles', () => {
    expect(miles(1234)).toBe('1.234')
    expect(miles(0)).toBe('0')
  })
  it('truncar', () => {
    expect(truncar('hola', 80)).toBe('hola')
    expect(truncar('x'.repeat(100), 10).endsWith('…')).toBe(true)
  })
  it('normalizar', () => {
    expect(normalizar('¡Hola, Andrés!')).toBe('hola andres')
  })
  it('fechas', () => {
    expect(formatearFecha('2026-10-24T14:32:01-04:00')).toBe('24/10 14:32')
    expect(formatearHora('2026-10-24T14:32:01-04:00')).toBe('14:32')
  })
  it('usd bytes tiempo', () => {
    expect(formatearUsd(0.012, 4)).toBe('0,0120')
    expect(formatearBytes(48)).toBe('48 B')
    expect(marcaTiempo(12.4)).toBe('00:12')
    expect(formatearDuracion(5)).toBe('5 s')
    expect(tiempoAhorrado(60)).toEqual(['1', 'horas'])
  })
  it('saludo y errores', () => {
    expect(saludo(new Date(2026, 0, 1, 8))).toBe('Buenos días')
    expect(errorHumano('ENOSPC no space left')).toMatch(/espacio/)
  })
})
