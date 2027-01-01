import { describe, expect, it } from 'vitest'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import * as hist from '../../src/core/historial.js'

describe('historial', () => {
  it('lee, busca y agrega', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'lexa-hist-'))
    const p = path.join(dir, 'historial.jsonl')
    await writeFile(
      p,
      `${JSON.stringify({ texto: 'hola mundo', fecha: '2026-10-29T10:00:00.000Z', app: 'bloc' })}\n` +
        `${JSON.stringify({ texto: 'otra nota', fecha: '2026-10-29T11:00:00.000Z', app: 'mail' })}\n`,
    )
    const all = await hist.leer(p)
    expect(all).toHaveLength(2)
    expect(all[0]?.texto).toBe('otra nota')
    expect(hist.buscar('hola', all)).toHaveLength(1)
    await hist.agregar(p, { texto: 'nuevo dictado', app: 'test' })
    const after = await hist.leer(p)
    expect(after[0]?.texto).toBe('nuevo dictado')
  })

  it('borrar por índice de archivo', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'lexa-hist-'))
    const p = path.join(dir, 'historial.jsonl')
    await writeFile(
      p,
      `${JSON.stringify({ texto: 'a', fecha: '2026-10-29T10:00:00.000Z' })}\n` +
        `${JSON.stringify({ texto: 'b', fecha: '2026-10-29T11:00:00.000Z' })}\n`,
    )
    expect(await hist.borrar(p, 0)).toBe(true)
    const left = await hist.leer(p)
    expect(left).toHaveLength(1)
    expect(left[0]?.texto).toBe('b')
  })
})
