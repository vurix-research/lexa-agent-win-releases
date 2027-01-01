import { describe, expect, it } from 'vitest'
import { comoTexto, intercalar, textoProgreso } from '../../src/core/transcribir'

describe('transcribir helpers', () => {
  it('intercalar ordena y etiqueta', () => {
    const out = intercalar([
      { t: 5, quien: 'Otra persona', texto: 'hola' },
      { t: 5, quien: 'Yo', texto: 'chau' },
      { t: 1, quien: 'yo', texto: 'primero' },
    ])
    expect(out.map((s) => s.texto)).toEqual(['primero', 'chau', 'hola'])
    expect(out[0]?.quien).toBe('Yo')
    expect(out[0]?.marca).toBe('00:01')
  })
  it('comoTexto', () => {
    const t = comoTexto([{ t: 0, quien: 'Yo', texto: 'hola' }])
    expect(t).toBe('00:00 Yo: hola')
  })
  it('progreso', () => {
    expect(
      textoProgreso({ fase: 'transcribiendo', hecho_min: 2, total_min: 5 }),
    ).toBe('Transcribiendo 2 de 5 min')
  })
})
