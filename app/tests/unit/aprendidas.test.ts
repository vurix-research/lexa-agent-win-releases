import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import * as aprendidas from '../../src/core/aprendidas'

describe('aprendidas', () => {
  it('guarda y busca frase→orden', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'lexa-apr-'))
    const p = path.join(dir, 'aprendidas.json')
    await aprendidas.agregar(p, 'Abrí el tubo', 'abrí youtube')
    expect(await aprendidas.buscar(p, 'abri el tubo')).toBe('abrí youtube')
    expect(await aprendidas.buscar(p, 'otra')).toBeNull()
  })
})
