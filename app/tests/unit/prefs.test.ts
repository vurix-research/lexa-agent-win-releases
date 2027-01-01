import { describe, expect, it } from 'vitest'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { cargarPrefs, guardarPrefs, PREFS_DEFAULT } from '../../src/core/prefs.js'
import { borrarMisDatos } from '../../src/core/borrarDatos.js'
import { rutasDesde } from '../../src/core/paths.js'
import { escribirJson } from '../../src/core/store.js'

describe('prefs y borrarDatos', () => {
  it('guarda y carga preferencias', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'lexa-prefs-'))
    const p = path.join(dir, 'prefs.json')
    await guardarPrefs(p, { ...PREFS_DEFAULT, tema: 'oscuro', autoarranque: true, avisoAceptado: 1 })
    const got = await cargarPrefs(p)
    expect(got.tema).toBe('oscuro')
    expect(got.autoarranque).toBe(true)
    expect(got.avisoAceptado).toBe(1)
  })

  it('borra datos sin tocar claves', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'lexa-wipe-'))
    const r = rutasDesde(dir)
    await escribirJson(r.tareas, { nextId: 1, items: [] })
    await escribirJson(r.prefs, PREFS_DEFAULT)
    await escribirJson(r.claves, { secret: 'no' })
    const res = await borrarMisDatos(r)
    expect(res.borrados).toBeGreaterThanOrEqual(2)
    const claves = await cargarPrefs(r.claves).catch(() => null)
    // claves.bin no es prefs: el archivo debe seguir
    const { readFile } = await import('node:fs/promises')
    const raw = await readFile(r.claves, 'utf8')
    expect(raw).toContain('secret')
    void claves
  })
})

describe('no molestar', () => {
  it('tapa el sonido sin borrar la preferencia', async () => {
    const { sonidoRecordatorio } = await import('../../src/core/prefs.js')
    expect(sonidoRecordatorio({ recordatorioSonido: true, modoSilencio: false })).toBe(true)
    expect(sonidoRecordatorio({ recordatorioSonido: true, modoSilencio: true })).toBe(false)
    expect(sonidoRecordatorio({ recordatorioSonido: false, modoSilencio: false })).toBe(false)
  })

  it('modoSilencio se guarda y vuelve en false por defecto', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'lexa-silencio-'))
    const p = path.join(dir, 'prefs.json')
    await guardarPrefs(p, { ...PREFS_DEFAULT, modoSilencio: true, recordatorioSonido: true })
    const got = await cargarPrefs(p)
    expect(got.modoSilencio).toBe(true)
    expect(got.recordatorioSonido).toBe(true)
    expect(PREFS_DEFAULT.modoSilencio).toBe(false)
  })
})
