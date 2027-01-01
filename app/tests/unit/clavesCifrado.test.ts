import { describe, expect, it, vi } from 'vitest'

const estado = vi.hoisted(() => ({ disponible: true, lanza: false }))

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp/lexa-test-userdata' },
  safeStorage: {
    isEncryptionAvailable: () => {
      if (estado.lanza) throw new Error('sin safeStorage')
      return estado.disponible
    },
  },
}))

import { clavesCifradas } from '../../src/main/claves'
import { ES } from '../../src/core/textos'
import { EN } from '../../src/core/textosEn'

describe('Ajustes › Claves: aviso de cifrado', () => {
  it('clavesCifradas refleja si el sistema cifra', () => {
    estado.disponible = true
    estado.lanza = false
    expect(clavesCifradas()).toBe(true)
    estado.disponible = false
    expect(clavesCifradas()).toBe(false)
    estado.lanza = true
    expect(clavesCifradas()).toBe(false)
  })

  it('los dos avisos existen en español e inglés y dicen si están cifradas o no', () => {
    expect(ES.CLAVES_CIFRADAS).toMatch(/cifradas/)
    expect(ES.CLAVES_SIN_CIFRAR).toMatch(/sin cifrar/)
    expect(EN.CLAVES_CIFRADAS).toMatch(/encrypted/)
    expect(EN.CLAVES_SIN_CIFRAR).toMatch(/not encrypted/)
  })
})
