import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import * as diccionario from '../../src/core/diccionario'

describe('diccionario', () => {
  it('aplica reemplazos', () => {
    expect(diccionario.aplicar('hola exa', { exa: 'Lexa' })).toBe('hola Lexa')
  })

  it('persiste pares', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'lexa-dic-'))
    const p = path.join(dir, 'diccionario.json')
    await diccionario.setPar(p, 'exa', 'Lexa')
    const pares = await diccionario.listarPares(p)
    expect(pares).toContainEqual(['exa', 'Lexa'])
  })
})
