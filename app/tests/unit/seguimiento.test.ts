import { describe, it, expect } from 'vitest'
import { mensajeSeguimiento, paraMiIa } from '../../src/core/seguimiento'

const c = {
  resumen: '## Resumen\nSe habló del **precio**.',
  decisiones: ['Arrancamos en enero'],
  tareas: [
    { texto: 'Mandar el presupuesto', responsable: 'Ana', hecha: false },
    { texto: 'Ya hecha', responsable: '', hecha: true },
  ],
  transcripcion: [{ marca: '00:01', quien: 'Yo', texto: 'hola' }],
}

describe('seguimiento de una conversación', () => {
  it('arma el mensaje con lo acordado y lo pendiente, sin marcas', () => {
    const m = mensajeSeguimiento('Proveedor', c)!
    expect(m).toContain('«Proveedor»')
    expect(m).toContain('- Arrancamos en enero')
    expect(m).toContain('- Mandar el presupuesto (Ana)')
    expect(m).not.toContain('Ya hecha')
    expect(m).not.toContain('**')
  })

  it('sin nada que contar no hay mensaje', () => {
    expect(mensajeSeguimiento('x', { resumen: 'no se oyó voz', decisiones: [], tareas: [], transcripcion: null })).toBeNull()
  })

  it('«para mi IA» lleva todo, incluido lo que se dijo', () => {
    const t = paraMiIa('Proveedor', c)
    expect(t).toContain('00:01 Yo: hola')
    expect(t).toContain('Ya hecha')
  })
})
