import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import * as papelera from '../../src/core/papelera'

describe('papelera', () => {
  it('tira, restaura y vacía', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'lexa-pap-'))
    const p = path.join(dir, 'papelera.json')
    const item = await papelera.tirar(p, 'tarea', { texto: 'x', id: 1 })
    expect((await papelera.listar(p)).length).toBe(1)
    const r = await papelera.restaurar(p, item.id)
    expect(r?.tipo).toBe('tarea')
    expect((await papelera.listar(p)).length).toBe(0)
    await papelera.tirar(p, 'evento', { titulo: 'e' })
    expect(await papelera.vaciar(p)).toBe(1)
  })
})
