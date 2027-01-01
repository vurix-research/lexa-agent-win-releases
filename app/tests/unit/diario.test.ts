import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  MARCA_FIN,
  MARCA_INICIO,
  armarBloque,
  cierreSiToca,
  escribirDiario,
  fundirBloque,
  type DatosDia,
} from '../../src/core/diario'

const DATOS: DatosDia = {
  palabras: 120,
  dictados: 3,
  ordenes: ['- 10:02 poné la luz · listo'],
  llamadas: ['- [[2026-12-14-reunion]] (5 min)'],
  hechas: ['- comprar pan'],
  pendientes: [],
  gasto: '0.1234 USD en Claude',
}

let vault = ''
let stamp = ''

beforeEach(async () => {
  vault = await mkdtemp(path.join(tmpdir(), 'lexa-diario-'))
  stamp = path.join(vault, 'stamp', 'diario.stamp')
})

afterEach(async () => {
  await rm(vault, { recursive: true, force: true })
})

describe('bloque del diario', () => {
  it('tiene marcas, secciones y los datos del día', () => {
    const b = armarBloque(DATOS)
    expect(b.startsWith(MARCA_INICIO)).toBe(true)
    expect(b.trimEnd().endsWith(MARCA_FIN)).toBe(true)
    expect(b).toContain('## Palabras dictadas')
    expect(b).toContain('120 palabras (3 dictados)')
    expect(b).toContain('- 10:02 poné la luz · listo')
    expect(b).toContain('Pendientes:\n- (ninguna)')
    expect(b).not.toContain('\r')
  })

  it('sin dictados ni órdenes muestra los textos vacíos', () => {
    const b = armarBloque({ ...DATOS, dictados: 0, palabras: 0, ordenes: [], llamadas: [], hechas: [] })
    expect(b).toContain('Sin dictados registrados.')
    expect(b.match(/Ninguna\./g)?.length).toBe(2)
  })
})

describe('fundir el bloque sin perder texto del usuario', () => {
  it('reemplaza solo el bloque entre marcas', () => {
    const viejo = `# Mi día\n\nNota mía arriba\n\n${MARCA_INICIO}\nviejo\n${MARCA_FIN}\n\nNota mía abajo\n`
    const nuevo = fundirBloque(viejo, armarBloque(DATOS))
    expect(nuevo).toContain('Nota mía arriba')
    expect(nuevo).toContain('Nota mía abajo')
    expect(nuevo).not.toContain('viejo')
    expect(nuevo.split(MARCA_INICIO).length).toBe(2)
  })

  it('sin marcas lo inserta bajo el título', () => {
    const nuevo = fundirBloque('# Título\n\ntexto\n', armarBloque(DATOS))
    expect(nuevo.startsWith('# Título\n\n' + MARCA_INICIO)).toBe(true)
    expect(nuevo.endsWith('texto\n')).toBe(true)
  })
})

describe('escribir el diario en el vault', () => {
  it('crea Diario/AAAA-MM-DD.md y es idempotente', async () => {
    const fecha = new Date(2026, 11, 14, 21, 30)
    const a = await escribirDiario({ vault, fecha, datos: DATOS, titulo: 'lunes 14' })
    expect(a.ok).toBe(true)
    if (!a.ok) return
    expect(a.path).toBe(path.join(vault, 'Diario', '2026-12-14.md'))
    await escribirDiario({ vault, fecha, datos: { ...DATOS, palabras: 999 }, titulo: 'lunes 14' })
    const txt = await readFile(a.path, 'utf8')
    expect(txt.split(MARCA_INICIO).length).toBe(2)
    expect(txt).toContain('999 palabras')
    expect(txt.startsWith('# lunes 14')).toBe(true)
  })

  it('preserva CRLF y el texto del usuario en archivos de Windows', async () => {
    const fecha = new Date(2026, 11, 14, 21, 0)
    const dir = path.join(vault, 'Diario')
    await mkdir(dir, { recursive: true })
    const dest = path.join(dir, '2026-12-14.md')
    await writeFile(dest, '# Mi diario\r\n\r\nEscribí esto a mano.\r\n', 'utf8')
    const r = await escribirDiario({ vault, fecha, datos: DATOS, titulo: 'x' })
    expect(r.ok).toBe(true)
    const txt = await readFile(dest, 'utf8')
    expect(txt).toContain('Escribí esto a mano.')
    expect(txt).toContain('\r\n## Palabras dictadas\r\n')
    expect(txt.replace(/\r\n/g, '')).not.toMatch(/\n/)
  })

  it('sin carpeta válida no escribe', async () => {
    const r = await escribirDiario({ vault: 'relativa', fecha: new Date(), datos: DATOS, titulo: 'x' })
    expect(r).toEqual({ ok: false, motivo: 'sin_carpeta' })
  })
})

describe('cierre automático a las 21', () => {
  const recolectar = async (): Promise<DatosDia> => DATOS

  it('no escribe antes de la hora de cierre', async () => {
    const r = await cierreSiToca({ vault, ahora: new Date(2026, 11, 14, 20, 59), stampPath: stamp, titulo: 'x', recolectar })
    expect(r).toBeNull()
  })

  it('escribe una vez por día después de las 21', async () => {
    const tarde = new Date(2026, 11, 14, 21, 5)
    const a = await cierreSiToca({ vault, ahora: tarde, stampPath: stamp, titulo: 'x', recolectar })
    expect(a?.ok).toBe(true)
    const b = await cierreSiToca({ vault, ahora: new Date(2026, 11, 14, 22, 0), stampPath: stamp, titulo: 'x', recolectar })
    expect(b).toBeNull()
    const c = await cierreSiToca({ vault, ahora: new Date(2026, 11, 15, 21, 1), stampPath: stamp, titulo: 'x', recolectar })
    expect(c?.ok).toBe(true)
  })

  it('forzar escribe aunque no sea la hora', async () => {
    const r = await cierreSiToca({ vault, ahora: new Date(2026, 11, 14, 9, 0), stampPath: stamp, titulo: 'x', recolectar, forzar: true })
    expect(r?.ok).toBe(true)
  })

  it('sin carpeta de Obsidian no hace nada', async () => {
    const r = await cierreSiToca({ vault: '', ahora: new Date(2026, 11, 14, 22, 0), stampPath: stamp, titulo: 'x', recolectar })
    expect(r).toBeNull()
  })
})
