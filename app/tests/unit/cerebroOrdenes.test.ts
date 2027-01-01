import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { mkdtemp, readdir, readFile, rm, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { clasificar } from '../../src/core/ordenes/clasificar'
import { ejecutarLocal, type RutasDatos } from '../../src/core/ordenes/ejecutar'
import { cargarPrefs, PREFS_DEFAULT } from '../../src/core/prefs'
import { T, aplicarIdioma } from '../../src/core/textos'

let vault = ''
let rutas: RutasDatos

beforeEach(async () => {
  vault = await mkdtemp(path.join(tmpdir(), 'lexa-orden-nota-'))
  await mkdir(path.join(vault, 'Inbox'), { recursive: true })
  rutas = { tareasPath: path.join(vault, 't.json'), agendaPath: path.join(vault, 'a.json'), cerebroCarpeta: vault }
})

afterEach(async () => {
  aplicarIdioma('es')
  await rm(vault, { recursive: true, force: true })
})

describe('clasificar notas al cerebro', () => {
  it('reconoce «nota», «note» y «anotá en el cerebro» con el texto', () => {
    expect(clasificar('nota comprar pan')).toMatchObject({ intent: 'nota_cerebro', q: 'comprar pan', local: true })
    expect(clasificar('Nota: idea para el blog')).toMatchObject({ intent: 'nota_cerebro', q: 'idea para el blog' })
    expect(clasificar('note buy bread')).toMatchObject({ intent: 'nota_cerebro', q: 'buy bread' })
    expect(clasificar('anotá en el cerebro idea de tesis')).toMatchObject({ intent: 'nota_cerebro', q: 'idea de tesis' })
    expect(clasificar('anota en obsidian llamar a Ana')).toMatchObject({ intent: 'nota_cerebro', q: 'llamar a Ana' })
  })

  it('«nota» sola no captura texto y no tapa otras órdenes', () => {
    expect(clasificar('nota')).toMatchObject({ intent: 'nota_cerebro', q: '' })
    expect(clasificar('anotá tarea pagar la luz').intent).toBe('tarea_crear')
    expect(clasificar('agendá dentista mañana a las 10').intent).toBe('agenda_crear')
    expect(clasificar('notable').intent).not.toBe('nota_cerebro')
  })
})

describe('ejecutar la orden de nota', () => {
  it('guarda la nota en Inbox y responde con la ruta', async () => {
    const r = await ejecutarLocal({ intent: 'nota_cerebro', q: 'comprar pan', extra: '', local: true }, rutas)
    expect(r.ok).toBe(true)
    expect(r.texto).toContain('Inbox/')
    const archivos = await readdir(path.join(vault, 'Inbox'))
    expect(archivos).toHaveLength(1)
    expect(await readFile(path.join(vault, 'Inbox', archivos[0]!), 'utf8')).toContain('comprar pan')
  })

  it('sin carpeta elegida avisa y no escribe', async () => {
    const sinCarpeta: RutasDatos = { tareasPath: rutas.tareasPath, agendaPath: rutas.agendaPath }
    const r = await ejecutarLocal({ intent: 'nota_cerebro', q: 'algo', extra: '', local: true }, sinCarpeta)
    expect(r.ok).toBe(false)
    expect(r.texto).toBe(T.OBSIDIAN_SIN_CARPETA)
  })

  it('sin texto pide qué anotar', async () => {
    const r = await ejecutarLocal({ intent: 'nota_cerebro', q: '', extra: '', local: true }, rutas)
    expect(r).toMatchObject({ ok: false, texto: T.NOTA_ORDEN_SIN_TEXTO })
  })

  it('no guarda claves y lo dice', async () => {
    const r = await ejecutarLocal({ intent: 'nota_cerebro', q: 'sk-ant-api03-abcdefghijklmnopqrstuvwx', extra: '', local: true }, rutas)
    expect(r).toMatchObject({ ok: false, texto: T.PARECE_CLAVE_GUARDE })
    expect(await readdir(path.join(vault, 'Inbox'))).toEqual([])
  })
})

describe('preferencia de carpeta de Obsidian', () => {
  it('por defecto no hay carpeta y una relativa se descarta', async () => {
    expect(PREFS_DEFAULT.cerebroCarpeta).toBe('')
    const p = path.join(vault, 'prefs.json')
    await (await import('node:fs/promises')).writeFile(p, JSON.stringify({ cerebroCarpeta: 'relativa' }), 'utf8')
    expect((await cargarPrefs(p)).cerebroCarpeta).toBe('')
    await (await import('node:fs/promises')).writeFile(p, JSON.stringify({ cerebroCarpeta: vault }), 'utf8')
    expect((await cargarPrefs(p)).cerebroCarpeta).toBe(vault)
  })
})
