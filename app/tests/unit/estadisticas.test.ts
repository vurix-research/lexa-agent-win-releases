import { describe, expect, it } from 'vitest'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { calcular, minutosDe } from '../../src/core/estadisticas.js'

describe('estadisticas', () => {
  it('minutosDe usa 40/150 ppm', () => {
    expect(minutosDe(0)).toBe(0)
    expect(minutosDe(150)).toBe(Math.round(150 / 40 - 150 / 150))
  })

  it('calcula KPIs desde historial y órdenes', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'lexa-stats-'))
    const histPath = path.join(dir, 'historial.jsonl')
    const ordPath = path.join(dir, 'ordenes.jsonl')
    const hoy = new Date('2026-10-29T15:00:00.000Z')
    await writeFile(
      histPath,
      `${JSON.stringify({ texto: 'uno dos tres', fecha: '2026-10-29T10:00:00.000Z', palabras: 3 })}\n` +
        `${JSON.stringify({ texto: 'ayer', fecha: '2026-10-28T10:00:00.000Z', palabras: 1 })}\n`,
    )
    await writeFile(
      ordPath,
      `${JSON.stringify({ fecha: '2026-10-29T12:00:00.000Z', ok: true })}\n` +
        `${JSON.stringify({ fecha: '2026-10-29T13:00:00.000Z', ok: true })}\n`,
    )
    const s = await calcular({ historialPath: histPath, ordenesPath: ordPath, hoy })
    expect(s.dictados_hoy).toBe(1)
    expect(s.ordenes_hoy).toBe(2)
    expect(s.por_dia).toHaveLength(7)
  })
})
