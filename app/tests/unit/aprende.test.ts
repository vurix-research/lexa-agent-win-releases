import { describe, it, expect } from 'vitest'
import { renderAprende } from '../../src/renderer/panel/aprendeAjustes'
import { T } from '../../src/core/textos'

describe('Ajustes › Lo que aprende', () => {
  it('muestra frases y palabras con su botón Borrar, sin inyectar HTML', () => {
    const html = renderAprende({ frases: [{ frase: '<b>x</b>', orden: 'abrir youtube' }], palabras: [['vurics', 'Vurix']] }, null)
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;')
    expect(html).not.toContain('<b>x</b>')
    expect(html.match(/data-borrar=/g)).toHaveLength(2)
    expect(html).not.toContain('aprende-deshacer')
  })

  it('vacío lo dice, y después de borrar ofrece Deshacer', () => {
    const html = renderAprende({ frases: [], palabras: [] }, { tipo: 'palabra', clave: 'vurics', valor: 'Vurix' })
    expect(html).toContain(T.APRENDE_FRASES_VACIO)
    expect(html).toContain('aprende-deshacer')
  })
})
