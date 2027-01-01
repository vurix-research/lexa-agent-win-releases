import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import * as grabaciones from '../../src/core/grabaciones'

describe('grabaciones', () => {
  it('crea, renombra y borra índice', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'lexa-grab-'))
    const index = path.join(dir, 'grabaciones.json')
    const audioDir = path.join(dir, 'audio')
    const nombre = await grabaciones.guardarAudio(audioDir, 'a.webm', Buffer.from('abc'))
    const g = await grabaciones.crear(index, { titulo: 'Dictado', pathRel: nombre, bytes: 3 })
    expect(g.id).toBe(1)
    const ren = await grabaciones.renombrar(index, g.id, 'Nuevo')
    expect(ren?.titulo).toBe('Nuevo')
    expect(await grabaciones.borrar(index, audioDir, g.id)).toBe(true)
    expect(await grabaciones.listar(index)).toEqual([])
  })
})
