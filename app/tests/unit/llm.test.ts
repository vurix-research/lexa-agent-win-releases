import { describe, expect, it } from 'vitest'
import {
  bloquearSiPersonal,
  MSG_PRIVACIDAD,
  MODELO_HAIKU_DEFAULT,
  preguntaCompleja,
  queryParecePersonal,
} from '../../src/core/llm'

describe('llm helpers', () => {
  it('detecta personal', () => {
    expect(queryParecePersonal('hola')).toBe(false)
    expect(queryParecePersonal('ana@ejemplo.com')).toBe(true)
    expect(queryParecePersonal('sk-ant-abc1234567890')).toBe(true)
    expect(queryParecePersonal('1234567890123')).toBe(true)
  })
  it('bloquear', () => {
    expect(bloquearSiPersonal('ok')).toBeNull()
    expect(bloquearSiPersonal('x@y.com')).toBe(MSG_PRIVACIDAD)
  })
  it('compleja', () => {
    expect(preguntaCompleja('qué hora es')).toBe(false)
    expect(preguntaCompleja('compará A versus B')).toBe(true)
    expect(preguntaCompleja(Array(18).fill('palabra').join(' '))).toBe(true)
  })
  it('modelo default', () => {
    expect(MODELO_HAIKU_DEFAULT).toBe('claude-haiku-5-5')
  })
})
