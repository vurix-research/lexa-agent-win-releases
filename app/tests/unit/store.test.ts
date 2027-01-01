import { describe, expect, it } from 'vitest'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { escribirAtomico, escribirJson, leerJson } from '../../src/core/store'

describe('store', () => {
  it('escritura atómica json', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'lexa-store-'))
    const p = path.join(dir, 'a.json')
    await escribirJson(p, { ok: true })
    const data = await leerJson<{ ok: boolean }>(p, { ok: false })
    expect(data.ok).toBe(true)
    await escribirAtomico(p, 'hola\n')
    expect(await readFile(p, 'utf8')).toBe('hola\n')
  })
})
