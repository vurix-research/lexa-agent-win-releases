import { mkdtempSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import * as grabaciones from '../../src/core/grabaciones'
import * as papelera from '../../src/core/papelera'
import * as notas from '../../src/core/llamadas'
import { cargarPrefs, PREFS_DEFAULT } from '../../src/core/prefs'

describe('grabaciones a la papelera', () => {
  it('quitar del índice conserva el audio y la papelera guarda la grabación con sus notas', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'lexa-graba-papelera-'))
    const index = path.join(dir, 'grabaciones.json')
    const notasPath = path.join(dir, 'notas.json')
    const papeleraPath = path.join(dir, 'papelera.json')
    const audioDir = path.join(dir, 'audio')
    await grabaciones.guardarAudio(audioDir, 'a.webm', Buffer.from('abc'))
    const g = await grabaciones.crear(index, { titulo: 'Clase', pathRel: 'a.webm', bytes: 3 })
    await notas.guardarMisNotas(notasPath, g.id, 'mi nota')

    const quitada = await grabaciones.quitarDelIndice(index, g.id)
    const n = await notas.quitar(notasPath, g.id)
    await papelera.tirar(papeleraPath, 'grabacion', { titulo: g.titulo, grabacion: { ...quitada }, notas: n })

    expect(await grabaciones.listar(index)).toEqual([])
    expect(existsSync(path.join(audioDir, 'a.webm'))).toBe(true)

    const item = (await papelera.listar(papeleraPath))[0]!
    expect(item.tipo).toBe('grabacion')
    expect(item.payload.titulo).toBe('Clase')

    const r = await papelera.restaurar(papeleraPath, item.id)
    expect(r?.tipo).toBe('grabacion')
    expect((r?.payload.notas as notas.NotasGrabacion).misNotas).toBe('mi nota')
  })

  it('quitarDelIndice de un id inexistente no toca nada', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'lexa-graba-vacia-'))
    const index = path.join(dir, 'grabaciones.json')
    writeFileSync(index, JSON.stringify({ nextId: 1, items: [] }))
    expect(await grabaciones.quitarDelIndice(index, 99)).toBeNull()
  })

  it('la resumida automática viene apagada por defecto', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'lexa-prefs-'))
    expect(PREFS_DEFAULT.resumirLlamadasAuto).toBe(false)
    expect((await cargarPrefs(path.join(dir, 'prefs.json'))).resumirLlamadasAuto).toBe(false)
  })
})
