import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  clavesDeNota,
  enlazar,
  estaDentroDelVault,
  guardarNota,
  indiceEnlaces,
  uriObsidian,
} from '../../src/core/obsidian'
import { clasificar } from '../../src/core/ordenes/clasificar'
import { ejecutarLocal } from '../../src/core/ordenes/ejecutar'
import { buscarNotas } from '../../src/core/obsidian'
import { ordenarNotaIa, parsearPropuesta, PROMPT_NOTA_IA } from '../../src/core/notasIa'

let vault = ''

beforeEach(async () => {
  vault = await mkdtemp(path.join(tmpdir(), 'lexa-enlaces-'))
  await mkdir(path.join(vault, 'Proyectos'), { recursive: true })
  await mkdir(path.join(vault, 'Ideas'), { recursive: true })
  await writeFile(path.join(vault, 'Proyectos', 'Lexa Win.md'), '# Lexa Win\n')
  await writeFile(path.join(vault, 'Ideas', '2026-03-01-1200-compras semanales.md'), '# x\n')
})

afterEach(async () => {
  await rm(vault, { recursive: true, force: true })
})

describe('claves de enlace', () => {
  it('usa el nombre, el nombre sin fecha y la forma con espacios', () => {
    expect(clavesDeNota('2026-03-01-1200-compras-semanales')).toEqual([
      '2026-03-01-1200-compras-semanales',
      'compras-semanales',
      '2026 03 01 1200 compras semanales',
      'compras semanales',
    ])
  })

  it('descarta claves de menos de 3 letras y repetidas', () => {
    expect(clavesDeNota('ab')).toEqual([])
    expect(clavesDeNota('Lexa')).toEqual(['Lexa'])
  })
})

describe('enlazar', () => {
  const indice = [
    { stem: 'Lexa Win', claves: ['Lexa Win'] },
    { stem: '2026-03-01-1200-compras-semanales', claves: clavesDeNota('2026-03-01-1200-compras-semanales') },
  ]

  it('convierte la primera mención en [[nota]] sin distinguir mayúsculas', () => {
    expect(enlazar('hoy hablé de lexa win con Ana', indice)).toBe('hoy hablé de [[Lexa Win]] con Ana')
  })

  it('prefiere la clave más larga y no enlaza dentro de palabras', () => {
    expect(enlazar('compras semanales y compras', indice)).toBe('[[2026-03-01-1200-compras-semanales]] y compras')
    expect(enlazar('Lexawin no es lexa', indice)).toBe('Lexawin no es lexa')
  })

  it('no vuelve a enlazar lo que ya tiene [[ ]] y respeta acentos', () => {
    expect(enlazar('[[Lexa Win]] otra vez', indice)).toBe('[[Lexa Win]] otra vez')
    const acentos = [{ stem: 'Ideas útiles', claves: ['Ideas útiles'] }]
    expect(enlazar('mis ideas útiles', acentos)).toBe('mis [[Ideas útiles]]')
    expect(enlazar('mis ideas útilesx', acentos)).toBe('mis ideas útilesx')
  })

  it('sin índice devuelve el texto igual', () => {
    expect(enlazar('nada que enlazar', [])).toBe('nada que enlazar')
  })
})

describe('índice y guardado con enlaces', () => {
  it('lee solo Proyectos, Ideas y Automatizaciones, nunca el Inbox', async () => {
    await mkdir(path.join(vault, 'Inbox'), { recursive: true })
    await writeFile(path.join(vault, 'Inbox', 'suelta.md'), '# x\n')
    const stems = (await indiceEnlaces(vault)).map((n) => n.stem).sort()
    expect(stems).toEqual(['2026-03-01-1200-compras semanales', 'Lexa Win'])
  })

  it('guardarNota enlaza el cuerpo y no toca el título', async () => {
    const r = await guardarNota({
      vault,
      texto: 'compras semanales: revisar con Lexa Win',
      fecha: new Date(2026, 4, 2, 9, 5),
      origen: 'test',
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const md = await readFile(r.path, 'utf8')
    expect(md).toContain('# compras semanales: revisar con Lexa Win')
    expect(md).toContain('[[2026-03-01-1200-compras semanales]]')
    expect(md).toContain('[[Lexa Win]]')
  })

  it('con enlaces desactivados no inserta nada', async () => {
    const r = await guardarNota({ vault, texto: 'hablar con Lexa Win', enlaces: false, fecha: new Date(2026, 0, 1, 10, 0) })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(await readFile(r.path, 'utf8')).not.toContain('[[')
  })
})

describe('buscar notas y abrirlas', () => {
  it('encuentra por contenido y devuelve la ruta dentro del vault', async () => {
    await mkdir(path.join(vault, 'Inbox'), { recursive: true })
    await writeFile(path.join(vault, 'Inbox', 'reunion.md'), '# Reunión con Ana\n\nPresupuesto del Q3\n')
    const hits = await buscarNotas(vault, 'presupuesto del q3', 5)
    expect(hits).toHaveLength(1)
    expect(hits[0]?.titulo).toBe('Reunión con Ana')
    expect(hits[0]?.rel).toBe(path.join('Inbox', 'reunion.md'))
  })

  it('uriObsidian codifica la ruta y estaDentroDelVault rechaza salir del vault', () => {
    const ruta = path.join(vault, 'Inbox', 'a b.md')
    expect(uriObsidian(ruta).startsWith('obsidian://open?path=')).toBe(true)
    expect(uriObsidian(ruta)).toContain(encodeURIComponent(ruta))
    expect(estaDentroDelVault(vault, ruta)).toBe(true)
    expect(estaDentroDelVault(vault, path.join(vault, '..', 'otra.md'))).toBe(false)
    expect(estaDentroDelVault(vault, vault)).toBe(false)
  })
})

describe('orden de voz «buscá en mis notas»', () => {
  it('clasifica como nota_buscar con el texto a buscar, en español e inglés', () => {
    expect(clasificar('buscá en mis notas reunión con Ana')).toMatchObject({ intent: 'nota_buscar', q: 'reunión con Ana' })
    expect(clasificar('search my notes budget')).toMatchObject({ intent: 'nota_buscar', q: 'budget' })
    expect(clasificar('nota comprar pan')).toMatchObject({ intent: 'nota_cerebro', q: 'comprar pan' })
  })

  it('sin texto pide qué buscar; con texto lista las notas', async () => {
    await mkdir(path.join(vault, 'Inbox'), { recursive: true })
    await writeFile(path.join(vault, 'Inbox', 'ideas.md'), '# Ideas de viaje\n\nPlaya en marzo\n')
    const sinTexto = await ejecutarLocal(clasificar('buscá en mis notas'), { tareasPath: '', agendaPath: '', cerebroCarpeta: vault })
    expect(sinTexto.ok).toBe(false)
    const con = await ejecutarLocal(clasificar('buscá en mis notas playa'), { tareasPath: '', agendaPath: '', cerebroCarpeta: vault })
    expect(con.ok).toBe(true)
    expect(con.texto).toContain('Ideas de viaje')
    const sin = await ejecutarLocal(clasificar('buscá en mis notas zzzz'), { tareasPath: '', agendaPath: '', cerebroCarpeta: vault })
    expect(sin.ok).toBe(true)
    expect(sin.texto).toContain('zzzz')
  })

  it('sin carpeta de Obsidian avisa', async () => {
    const r = await ejecutarLocal(clasificar('buscá en mis notas x'), { tareasPath: '', agendaPath: '' })
    expect(r.ok).toBe(false)
  })
})

describe('clasificación con IA (sin red)', () => {
  it('parsea JSON con o sin bloque markdown y limita etiquetas', () => {
    const p = parsearPropuesta('```json\n{"titulo":"Compras","etiquetas":["#casa","super","a","b"],"carpeta":"ideas"}\n```')
    expect(p).toEqual({ titulo: 'Compras', etiquetas: ['casa', 'super', 'a'], carpeta: 'Ideas' })
  })

  it('sin título o JSON roto no inventa propuesta', () => {
    expect(parsearPropuesta('{"etiquetas":["x"]}')).toBeNull()
    expect(parsearPropuesta('no es json')).toBeNull()
    expect(parsearPropuesta('[1,2]')).toBeNull()
  })

  it('carpeta desconocida cae en Inbox', () => {
    expect(parsearPropuesta('{"titulo":"T","carpeta":"Cosas"}')?.carpeta).toBe('Inbox')
  })

  it('ordenarNotaIa usa el prompt fijo, no guarda y respeta secretos y tope', async () => {
    const usados: string[] = []
    const ok = await ordenarNotaIa('llamar al dentista', async (sis, usr) => {
      usados.push(sis, usr)
      return { texto: '{"titulo":"Dentista","etiquetas":["salud"],"carpeta":"Inbox"}' }
    })
    expect(ok).toEqual({ ok: true, propuesta: { titulo: 'Dentista', etiquetas: ['salud'], carpeta: 'Inbox' } })
    expect(usados[0]).toBe(PROMPT_NOTA_IA)
    expect(usados[1]).toBe('llamar al dentista')

    const tope = await ordenarNotaIa('algo', async () => ({ error: 'tope' }))
    expect(tope).toEqual({ ok: false, motivo: 'tope' })

    const secreto = await ordenarNotaIa('password: hunter2222', async () => {
      throw new Error('no debía llamarse')
    })
    expect(secreto).toEqual({ ok: false, motivo: 'secreto' })

    const vacia = await ordenarNotaIa('   ', async () => ({ texto: '' }))
    expect(vacia).toEqual({ ok: false, motivo: 'vacia' })
  })
})

describe('paleta Ctrl+K con notas', () => {
  it('la acción de nota rápida aparece sin texto y las notas salen con su ruta', async () => {
    const { buscar } = await import('../../src/core/buscar')
    const vacia = buscar('')
    expect(vacia.some((h) => h.accion === 'nota_rapida')).toBe(true)
    const hits = buscar('reunion', {
      notas: [{ titulo: 'Reunión con Ana', sub: 'Inbox/reunion.md', path: '/vault/Inbox/reunion.md' }],
    })
    const nota = hits.find((h) => h.tipo === 'nota')
    expect(nota).toMatchObject({ id: '/vault/Inbox/reunion.md', titulo: 'Reunión con Ana', accion: 'abrir_nota' })
  })
})

describe('nota rápida (marcado)', () => {
  it('muestra Ordenar con IA solo si la pref está encendida y deshabilita Guardar sin carpeta', async () => {
    const { notaRapidaHtml } = await import('../../src/renderer/panel/notaRapida')
    const con = notaRapidaHtml({ iaVisible: true, sinCarpeta: false })
    expect(con).toContain('data-testid="nota-rapida-ordenar"')
    expect(con).not.toContain(' disabled')
    const sin = notaRapidaHtml({ iaVisible: false, sinCarpeta: true })
    expect(sin).not.toContain('data-testid="nota-rapida-ordenar"')
    expect(sin).toContain(' disabled')
  })
})
