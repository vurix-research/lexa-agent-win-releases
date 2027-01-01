import { describe, expect, it } from 'vitest'
import {
  MAX_VOZ_HOY,
  MAX_VOZ_RECORDATORIO,
  argsHablar,
  argsListarVoces,
  codificarScript,
  elegirVoz,
  modoSilencioDesde,
  parsearVoces,
  payloadVoz,
  puedeHablar,
  truncarVoz,
  SCRIPT_HABLAR,
} from '../../src/core/voz'

describe('elegirVoz', () => {
  it('prefiere es-ES sobre otras variantes en español', () => {
    expect(
      elegirVoz([
        { nombre: 'Microsoft Sabina Desktop', cultura: 'es-MX' },
        { nombre: 'Microsoft Helena Desktop', cultura: 'es-ES' },
      ]),
    ).toBe('Microsoft Helena Desktop')
  })

  it('usa cualquier es-* si no hay es-ES', () => {
    expect(elegirVoz([{ nombre: 'Microsoft Sabina Desktop', cultura: 'es-MX' }])).toBe('Microsoft Sabina Desktop')
  })

  it('devuelve null sin voces en español (voz por defecto)', () => {
    expect(elegirVoz([{ nombre: 'Microsoft David Desktop', cultura: 'en-US' }])).toBeNull()
    expect(elegirVoz([])).toBeNull()
  })

  it('no confunde culturas que solo empiezan igual', () => {
    expect(elegirVoz([{ nombre: 'Voz rara', cultura: 'esperanto' }])).toBeNull()
  })
})

describe('truncarVoz', () => {
  it('deja el texto corto igual, con espacios colapsados', () => {
    expect(truncarVoz('  Hola   mundo \n', 400)).toBe('Hola mundo')
  })

  it('corta en el límite sin partir la palabra', () => {
    const t = 'uno dos tres cuatro cinco seis siete ocho nueve diez'
    const r = truncarVoz(t, 20)
    expect(r.length).toBeLessThanOrEqual(20)
    expect(t.startsWith(r)).toBe(true)
    expect(r.endsWith(' ')).toBe(false)
  })

  it('respeta el máximo de recordatorios y del resumen', () => {
    const largo = 'palabra '.repeat(1000)
    expect(truncarVoz(largo, MAX_VOZ_RECORDATORIO).length).toBeLessThanOrEqual(MAX_VOZ_RECORDATORIO)
    expect(truncarVoz(largo, MAX_VOZ_HOY).length).toBeLessThanOrEqual(MAX_VOZ_HOY)
    expect(MAX_VOZ_RECORDATORIO).toBe(400)
    expect(MAX_VOZ_HOY).toBe(1800)
  })

  it('no deja un surrogate suelto al cortar un emoji', () => {
    const r = truncarVoz('a'.repeat(9) + '😀😀', 10)
    expect(r).toBe('a'.repeat(9))
  })

  it('texto vacío queda vacío', () => {
    expect(truncarVoz('   ', 400)).toBe('')
  })
})

describe('silencio y gating', () => {
  it('modoSilencioDesde acepta los valores verdaderos habituales', () => {
    for (const v of [true, 1, '1', 'true', 'si', 'sí', 'on', 'YES']) expect(modoSilencioDesde(v)).toBe(true)
    for (const v of [false, 0, '0', 'no', '', null, undefined]) expect(modoSilencioDesde(v)).toBe(false)
  })

  it('no habla fuera de Windows', () => {
    expect(puedeHablar({ plataforma: 'linux', automatico: false })).toBe(false)
    expect(puedeHablar({ plataforma: 'darwin', automatico: true, sonido: true })).toBe(false)
  })

  it('un aviso automático no suena con No molestar activo', () => {
    expect(puedeHablar({ plataforma: 'win32', automatico: true, modoSilencio: true, sonido: true })).toBe(false)
    expect(puedeHablar({ plataforma: 'win32', automatico: true, modoSilencio: '1' })).toBe(false)
  })

  it('un aviso automático no suena si la pref de sonido está apagada', () => {
    expect(puedeHablar({ plataforma: 'win32', automatico: true, modoSilencio: false, sonido: false })).toBe(false)
  })

  it('un aviso automático suena con todo habilitado', () => {
    expect(puedeHablar({ plataforma: 'win32', automatico: true, modoSilencio: undefined, sonido: true })).toBe(true)
  })

  it('leer el día a pedido de la persona no se silencia con No molestar', () => {
    expect(puedeHablar({ plataforma: 'win32', automatico: false, modoSilencio: true })).toBe(true)
  })
})

describe('argumentos y codificación', () => {
  it('el script de hablar es fijo: el texto no entra al comando', () => {
    const args = argsHablar()
    expect(args.slice(0, 3)).toEqual(['-NoProfile', '-NonInteractive', '-EncodedCommand'])
    expect(args[3]).toBe(codificarScript(SCRIPT_HABLAR))
    expect(args.join(' ')).not.toContain('Hola')
  })

  it('el script se codifica en UTF-16LE base64 (lo que espera -EncodedCommand)', () => {
    const b64 = codificarScript('ab')
    expect(Buffer.from(b64, 'base64').toString('utf16le')).toBe('ab')
  })

  it('argsListarVoces usa otro script codificado', () => {
    expect(argsListarVoces()[3]).not.toBe(argsHablar()[3])
  })

  it('payloadVoz es base64 ASCII que vuelve al mismo JSON, con acentos y comillas', () => {
    const texto = 'Mañana: "reunión" con 日本 y 😀'
    const p = payloadVoz(texto, 'Microsoft Helena Desktop')
    expect(/^[A-Za-z0-9+/=]+$/.test(p)).toBe(true)
    const json = JSON.parse(Buffer.from(p, 'base64').toString('utf8'))
    expect(json).toEqual({ texto, voz: 'Microsoft Helena Desktop' })
  })

  it('payloadVoz sin voz manda null', () => {
    const json = JSON.parse(Buffer.from(payloadVoz('hola', null), 'base64').toString('utf8'))
    expect(json.voz).toBeNull()
  })
})

describe('parsearVoces', () => {
  it('lee la salida JSON de la lista de voces', () => {
    const salida = '[{"nombre":"Microsoft Helena Desktop","cultura":"es-ES"}]'
    expect(parsearVoces(salida)).toEqual([{ nombre: 'Microsoft Helena Desktop', cultura: 'es-ES' }])
  })

  it('una sola voz llega como objeto y se descarta sin romper', () => {
    expect(parsearVoces('{"nombre":"X","cultura":"es-ES"}')).toEqual([])
  })

  it('salida vacía o basura da lista vacía', () => {
    expect(parsearVoces('')).toEqual([])
    expect(parsearVoces('no es json')).toEqual([])
    expect(parsearVoces('[{"nombre":1}]')).toEqual([])
  })
})
