import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { mkdtemp, mkdir, readFile, rm, writeFile, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  armarNota,
  buscarNotas,
  carpetaVaultValida,
  dentroDe,
  finDeLinea,
  guardarNota,
  nombreSeguro,
  parecesSecreto,
  slugNota,
  tituloDe,
} from '../../src/core/obsidian'

let vault = ''

beforeEach(async () => {
  vault = await mkdtemp(path.join(tmpdir(), 'lexa-cerebro-'))
})

afterEach(async () => {
  await rm(vault, { recursive: true, force: true })
})

describe('nombres de archivo seguros', () => {
  it('quita caracteres prohibidos de Windows y recorta', () => {
    expect(nombreSeguro('a<b>c:d"e/f\\g|h?i*j')).toBe('a b c d e f g h i j')
    expect(nombreSeguro('  hola...  ')).toBe('hola')
    expect(nombreSeguro('x'.repeat(300)).length).toBeLessThanOrEqual(80)
  })

  it('no deja nombres vacíos ni con punto inicial', () => {
    expect(nombreSeguro('   ')).toBe('nota')
    expect(nombreSeguro('../../etc')).toBe('etc')
    expect(nombreSeguro('..')).toBe('nota')
  })

  it('evita nombres reservados de Windows con o sin extensión', () => {
    expect(nombreSeguro('CON')).toBe('nota-CON')
    expect(nombreSeguro('nul.txt')).toBe('nota-nul.txt')
    expect(nombreSeguro('com1')).toBe('nota-com1')
    expect(nombreSeguro('LPT9')).toBe('nota-LPT9')
    expect(nombreSeguro('console')).toBe('console')
  })

  it('el slug queda en minúsculas con guiones y sin caracteres raros', () => {
    expect(slugNota('Mi IDEA: comprar pan!')).toBe('mi-idea-comprar-pan')
    expect(slugNota('ideas de año nuevo')).toBe('ideas-de-año-nuevo')
    expect(slugNota('???')).toBe('nota')
  })
})

describe('rutas dentro del vault', () => {
  it('rechaza salir de la carpeta', () => {
    const raiz = path.resolve('/tmp/vault-x')
    expect(dentroDe(raiz, 'Inbox/a.md')).toBe(path.join(raiz, 'Inbox', 'a.md'))
    expect(() => dentroDe(raiz, '../otra.md')).toThrow()
    expect(() => dentroDe(raiz, '/etc/passwd')).toThrow()
    expect(() => dentroDe(raiz, '.')).toThrow()
  })

  it('valida la carpeta elegida: absoluta, sin raíz de unidad', () => {
    expect(carpetaVaultValida('')).toBe('')
    expect(carpetaVaultValida('relativa/vault')).toBe('')
    expect(carpetaVaultValida(path.parse(vault).root)).toBe('')
    expect(carpetaVaultValida(`${vault}${path.sep}`)).toBe(vault)
  })
})

describe('saltos de línea', () => {
  it('detecta CRLF y LF', () => {
    expect(finDeLinea('a\r\nb')).toBe('\r\n')
    expect(finDeLinea('a\nb')).toBe('\n')
    expect(finDeLinea('')).toBe('\n')
  })
})

describe('secretos', () => {
  it('detecta claves y no marca frases comunes', () => {
    expect(parecesSecreto('sk-ant-api03-abcdefghijklmnopqrstuvwx')).toBe(true)
    expect(parecesSecreto('password: hunter2222')).toBe(true)
    expect(parecesSecreto('-----BEGIN RSA PRIVATE KEY-----')).toBe(true)
    expect(parecesSecreto('la clave del problema es el orden')).toBe(false)
  })
})

describe('armar nota', () => {
  it('arma front matter, título y cuerpo con LF', () => {
    const n = armarNota({
      texto: 'Comprar pan\r\nen la panadería',
      fecha: new Date(2026, 11, 14, 10, 5),
      etiquetas: ['#compras', 'x', 'y', 'z'],
    })
    expect(n.titulo).toBe('Comprar pan')
    expect(n.nombre).toBe('2026-12-14-1005-comprar-pan.md')
    expect(n.markdown).toContain('etiquetas: [compras, x, y]')
    expect(n.markdown).toContain('# Comprar pan\n\nComprar pan\nen la panadería\n')
    expect(n.markdown).not.toContain('\r')
  })

  it('el título largo se corta y la carpeta inválida cae en Inbox', () => {
    const n = armarNota({ texto: 'a'.repeat(120), fecha: new Date(), carpeta: 'Basura' })
    expect(n.carpeta).toBe('Inbox')
    expect(tituloDe('a'.repeat(120)).length).toBeLessThanOrEqual(49)
  })
})

describe('guardar nota en el vault', () => {
  it('crea la nota en Inbox y no pisa una existente', async () => {
    const fecha = new Date(2026, 0, 2, 9, 30)
    const a = await guardarNota({ vault, texto: 'Idea uno', fecha })
    const b = await guardarNota({ vault, texto: 'Idea uno', fecha })
    expect(a.ok && b.ok).toBe(true)
    if (!a.ok || !b.ok) return
    expect(a.path).toContain(path.join('Inbox', '2026-01-02-0930-idea-uno.md'))
    expect(b.nombre).toBe('2026-01-02-0930-idea-uno-2.md')
    expect(await readFile(a.path, 'utf8')).toContain('# Idea uno')
  })

  it('rechaza texto vacío, secretos y carpetas inexistentes', async () => {
    expect(await guardarNota({ vault, texto: '   ' })).toEqual({ ok: false, motivo: 'vacia' })
    expect(await guardarNota({ vault, texto: 'token sk-ant-api03-abcdefghijklmnopqrstuvwx' })).toEqual({
      ok: false,
      motivo: 'secreto',
    })
    const r = await guardarNota({ vault: path.join(vault, 'no-existe'), texto: 'hola' })
    expect(r).toEqual({ ok: false, motivo: 'sin_carpeta' })
  })
})

describe('buscar notas', () => {
  it('encuentra por contenido sin acentos y omite ocultas y .obsidian', async () => {
    await mkdir(path.join(vault, 'Proyectos'), { recursive: true })
    await mkdir(path.join(vault, '.obsidian'), { recursive: true })
    await writeFile(path.join(vault, 'Proyectos', 'Lexa.md'), '# Lexa Win\n\nreunión con Ana', 'utf8')
    await writeFile(path.join(vault, '.obsidian', 'Lexa.md'), 'reunion oculta', 'utf8')
    await writeFile(path.join(vault, 'otra.bin'), 'reunion', 'utf8')
    const hits = await buscarNotas(vault, 'REUNION con ANA')
    expect(hits.map((h) => h.titulo)).toEqual(['Lexa Win'])
    expect(hits[0]?.rel).toBe(path.join('Proyectos', 'Lexa.md'))
  })

  it('no sigue enlaces simbólicos', async () => {
    const afuera = await mkdtemp(path.join(tmpdir(), 'lexa-afuera-'))
    try {
      await writeFile(path.join(afuera, 'secreto.md'), 'dato escondido', 'utf8')
      await symlink(path.join(afuera, 'secreto.md'), path.join(vault, 'link.md'))
      expect(await buscarNotas(vault, 'escondido')).toEqual([])
    } finally {
      await rm(afuera, { recursive: true, force: true })
    }
  })
})
