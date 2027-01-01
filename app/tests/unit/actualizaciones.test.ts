import { describe, expect, it } from 'vitest'
import {
  compararVersiones,
  estadoInicial,
  hayVersionNueva,
  puedeBuscar,
  textoActualizacion,
} from '../../src/core/actualizaciones'
import type { ActualizacionEstado } from '../../src/shared/ipc'

const base: ActualizacionEstado = { estado: 'reposo', version: '0.1.0', nueva: '', progreso: 0 }

describe('compararVersiones', () => {
  it('compara números, no texto', () => {
    expect(compararVersiones('0.10.0', '0.9.0')).toBe(1)
    expect(compararVersiones('1.2.3', '1.2.3')).toBe(0)
    expect(compararVersiones('1.2.3', '1.10.0')).toBe(-1)
  })

  it('ignora prefijo v y sufijo de prerelease', () => {
    expect(compararVersiones('v1.2.0', '1.2.0-beta.1')).toBe(0)
  })

  it('completa partes faltantes con cero', () => {
    expect(compararVersiones('1.2', '1.2.0')).toBe(0)
    expect(compararVersiones('1', '0.9.9')).toBe(1)
  })
})

describe('hayVersionNueva', () => {
  it('true solo si la candidata es mayor', () => {
    expect(hayVersionNueva('0.1.0', '0.1.1')).toBe(true)
    expect(hayVersionNueva('0.1.1', '0.1.0')).toBe(false)
    expect(hayVersionNueva('0.1.0', '0.1.0')).toBe(false)
  })

  it('sin versión candidata no hay nada', () => {
    expect(hayVersionNueva('0.1.0', '')).toBe(false)
  })
})

describe('estadoInicial', () => {
  it('sin empaquetar queda en desarrollo (no-op)', () => {
    expect(estadoInicial('0.1.0', false).estado).toBe('desarrollo')
  })

  it('empaquetada arranca en reposo', () => {
    expect(estadoInicial('0.1.0', true)).toEqual({ estado: 'reposo', version: '0.1.0', nueva: '', progreso: 0 })
  })
})

describe('textoActualizacion', () => {
  it('muestra la versión instalada en cada estado', () => {
    for (const estado of ['reposo', 'buscando', 'al_dia', 'sin_conexion', 'desarrollo'] as const) {
      expect(textoActualizacion({ ...base, estado })).toContain('0.1.0')
    }
  })

  it('acota el porcentaje de descarga entre 0 y 100', () => {
    expect(textoActualizacion({ ...base, estado: 'bajando', nueva: '0.2.0', progreso: 150 })).toContain('100%')
    expect(textoActualizacion({ ...base, estado: 'bajando', nueva: '0.2.0', progreso: -5 })).toContain('0%')
  })

  it('sin conexión no muestra error técnico', () => {
    const t = textoActualizacion({ ...base, estado: 'sin_conexion' })
    expect(t).toContain('No pude comprobarlo ahora')
  })
})

describe('puedeBuscar', () => {
  it('no busca mientras baja, ya descargó o no está empaquetada', () => {
    expect(puedeBuscar({ ...base, estado: 'bajando' })).toBe(false)
    expect(puedeBuscar({ ...base, estado: 'lista' })).toBe(false)
    expect(puedeBuscar({ ...base, estado: 'buscando' })).toBe(false)
    expect(puedeBuscar({ ...base, estado: 'desarrollo' })).toBe(false)
    expect(puedeBuscar({ ...base, estado: 'reposo' })).toBe(true)
    expect(puedeBuscar({ ...base, estado: 'al_dia' })).toBe(true)
  })
})
