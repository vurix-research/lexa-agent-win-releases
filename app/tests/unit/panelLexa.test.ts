import { describe, expect, it } from 'vitest'
import { calcularPanelLexa, tipoDesdeRegistro, type OrdenLog } from '../../src/core/panelLexa'

describe('panelLexa', () => {
  it('mapea ok/local/llm a tipos Linux', () => {
    expect(tipoDesdeRegistro({ ok: true, local: true })).toBe('OK')
    expect(tipoDesdeRegistro({ ok: true, intent: 'llm' })).toBe('OK-IA')
    expect(tipoDesdeRegistro({ ok: false })).toBe('NOMATCH')
    expect(tipoDesdeRegistro({ tipo: 'OK-APR' })).toBe('OK-APR')
  })

  it('calcula kpis, heatmap y vacíos', () => {
    const hoy = new Date('2026-10-30T16:00:00')
    const ordenes: OrdenLog[] = [
      { fecha: '2026-10-30T10:00:00.000Z', frase: 'abrí youtube', tipo: 'OK' },
      { fecha: '2026-10-30T11:00:00.000Z', frase: 'abrí youtube', tipo: 'OK' },
      { fecha: '2026-10-29T10:00:00.000Z', frase: 'qué hora es', tipo: 'OK' },
      { fecha: '2026-10-30T12:00:00.000Z', frase: 'blabla raro', tipo: 'NOMATCH' },
      { fecha: '2026-10-30T13:00:00.000Z', frase: 'resumí esto', tipo: 'OK-IA' },
    ]
    const d = calcularPanelLexa(ordenes, hoy)
    expect(d.kpis.hoy).toBe(4)
    expect(d.kpis.mes).toBe(5)
    expect(d.topPedidos[0]?.frase.toLowerCase()).toContain('youtube')
    expect(d.noEntendidas[0]?.frase).toContain('blabla')
    expect(d.heatmap.length).toBe(7)
    expect(d.heatmap[0]!.length).toBe(24)
    expect(d.estado.texto).toBe('Lexa lista')
  })

  it('estado vacío sin órdenes', () => {
    const d = calcularPanelLexa([], new Date('2026-10-30'))
    expect(d.kpis.hoy).toBe(0)
    expect(d.topPedidos).toEqual([])
    expect(d.noEntendidas).toEqual([])
    expect(d.aciertoSemanas).toEqual([])
  })
})
