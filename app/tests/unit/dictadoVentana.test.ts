import { describe, expect, it } from 'vitest'
import { parsearVentana } from '../../src/main/ventanaActiva'
import { ES } from '../../src/core/textos'
import { EN } from '../../src/core/textosEn'

describe('dictado: ventana que no se puede identificar', () => {
  it('sin salida de la ventana activa la clase queda vacía (no se tipea)', () => {
    expect(parsearVentana('').clase).toBe('')
    expect(parsearVentana('sin separador').clase).toBe('')
    expect(parsearVentana('\n').clase).toBe('')
  })

  it('con proceso y título la clase se identifica', () => {
    expect(parsearVentana('Notepad\tDocumento 1')).toEqual({ clase: 'notepad', titulo: 'Documento 1' })
  })

  it('el aviso existe en español e inglés', () => {
    expect(ES.PILDORA_SIN_VENTANA).toContain('Ctrl+V')
    expect(EN.PILDORA_SIN_VENTANA).toContain('Ctrl+V')
  })
})
