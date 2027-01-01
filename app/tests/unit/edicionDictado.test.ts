import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  contarCaracteres,
  contextoEdicion,
  EDICION_SEGUNDOS,
  INSTRUCCION_REESCRIBIR_DEFECTO,
  instruccionParaIa,
  puedeBorrar,
  reconocerEdicion,
} from '../../src/core/edicionDictado'
import { intentarEdicionDictado, olvidarPegado, recordarPegado, reescribirConIa, type EdicionDeps } from '../../src/main/edicionDictado'
import { TEXTOS_ASISTENTE_EN, TEXTOS_ASISTENTE_ES } from '../../src/core/textosAsistente'

const AHORA = 1_000_000

function fakes(over: Partial<EdicionDeps> = {}) {
  const llamadas: string[] = []
  const deps: EdicionDeps = {
    borrarAtras: async (n) => {
      llamadas.push(`borrar:${n}`)
      return true
    },
    pegar: async (t) => {
      llamadas.push(`pegar:${t}`)
      return true
    },
    reescribir: async () => ({ texto: 'Nuevo texto.' }),
    ahora: () => AHORA,
    ...over,
  }
  return { deps, llamadas }
}

describe('reconocerEdicion', () => {
  it('borrar en español e inglés, con tildes y signos', () => {
    expect(reconocerEdicion('Borrá eso.')).toEqual({ tipo: 'borrar' })
    expect(reconocerEdicion('borra eso')).toEqual({ tipo: 'borrar' })
    expect(reconocerEdicion('Delete that!')).toEqual({ tipo: 'borrar' })
    expect(reconocerEdicion('scratch that')).toEqual({ tipo: 'borrar' })
  })

  it('reescribir con o sin instrucción', () => {
    expect(reconocerEdicion('reescribí más claro')).toEqual({ tipo: 'reescribir', instruccion: 'mas claro' })
    expect(reconocerEdicion('Reescribilo')).toEqual({ tipo: 'reescribir', instruccion: INSTRUCCION_REESCRIBIR_DEFECTO })
    expect(reconocerEdicion('rewrite more formally')).toEqual({ tipo: 'reescribir', instruccion: 'more formally' })
  })

  it('presets de reescribir: formal, corto, inglés; lo demás es instrucción libre', () => {
    expect(instruccionParaIa('formal')).toMatch(/tono formal/)
    expect(instruccionParaIa('mas corto')).toMatch(/más corto/)
    expect(instruccionParaIa('en ingles')).toMatch(/inglés/)
    expect(instruccionParaIa('mas claro')).toBe(INSTRUCCION_REESCRIBIR_DEFECTO)
    expect(instruccionParaIa('que suene a poema')).toBe('que suene a poema')
  })

  it('un dictado normal no es comando', () => {
    expect(reconocerEdicion('hola, te escribo por la reunión')).toBeNull()
    expect(reconocerEdicion('borra la última oración')).toBeNull()
    expect(reconocerEdicion('')).toBeNull()
  })
})

describe('contextoEdicion y terminal', () => {
  const ult = { texto: 'hola', clase: 'chrome', ts: AHORA }

  it('ok en la misma ventana y dentro del plazo', () => {
    expect(contextoEdicion(ult, 'chrome', AHORA + 1000).ok).toBe(true)
  })

  it('vence a los 120 s, otra ventana o sin ventana no se edita', () => {
    expect(contextoEdicion(ult, 'chrome', AHORA + EDICION_SEGUNDOS * 1000)).toEqual({ ok: false, motivo: 'vencio' })
    expect(contextoEdicion(ult, 'code', AHORA)).toEqual({ ok: false, motivo: 'otra_ventana' })
    expect(contextoEdicion(ult, '', AHORA)).toEqual({ ok: false, motivo: 'sin_ventana' })
    expect(contextoEdicion(null, 'chrome', AHORA)).toEqual({ ok: false, motivo: 'sin_dictado' })
  })

  it('en terminal no se borran más de 500 caracteres', () => {
    expect(puedeBorrar(500, 'WindowsTerminal')).toBe(true)
    expect(puedeBorrar(501, 'WindowsTerminal')).toBe(false)
    expect(puedeBorrar(600, 'chrome')).toBe(true)
  })

  it('cuenta emojis como un carácter', () => {
    expect(contarCaracteres('hola 🙂')).toBe(6)
  })
})

describe('intentarEdicionDictado', () => {
  const realPlatform = process.platform
  beforeEach(() => {
    olvidarPegado()
  })
  afterEach(() => {
    olvidarPegado()
    Object.defineProperty(process, 'platform', { value: realPlatform })
  })

  it('un dictado normal no se toca', async () => {
    const { deps, llamadas } = fakes()
    recordarPegado('hola', 'chrome', AHORA)
    const r = await intentarEdicionDictado('hola mundo', 'chrome', deps)
    expect(r).toEqual({ manejado: false })
    expect(llamadas).toEqual([])
  })

  it('borrá eso borra lo último pegado y deja memoria vacía', async () => {
    const { deps, llamadas } = fakes()
    recordarPegado('hola mundo', 'chrome', AHORA)
    const r = await intentarEdicionDictado('borrá eso', 'chrome', deps)
    expect(r).toEqual({ manejado: true, mensaje: TEXTOS_ASISTENTE_ES.EDIT_BORRADO_OK })
    expect(llamadas).toEqual(['borrar:10'])
    const otra = await intentarEdicionDictado('borrá eso', 'chrome', deps)
    expect(otra.manejado).toBe(true)
    expect(llamadas).toEqual(['borrar:10'])
  })

  it('reescribir: IA primero, luego borra y pega lo nuevo', async () => {
    const { deps, llamadas } = fakes()
    recordarPegado('hola mundo', 'chrome', AHORA)
    const r = await intentarEdicionDictado('reescribí más formal', 'chrome', deps)
    expect(r).toEqual({ manejado: true, mensaje: TEXTOS_ASISTENTE_ES.EDIT_REESCRITO_OK })
    expect(llamadas).toEqual(['borrar:10', 'pegar:Nuevo texto.'])
  })

  it('si la IA falla no se borra nada', async () => {
    const { deps, llamadas } = fakes({ reescribir: async () => ({ error: 'Sin presupuesto' }) })
    recordarPegado('hola mundo', 'chrome', AHORA)
    const r = await intentarEdicionDictado('reescribilo', 'chrome', deps)
    expect(r).toEqual({ manejado: true, mensaje: 'Sin presupuesto' })
    expect(llamadas).toEqual([])
  })

  it('en otra ventana avisa y no borra', async () => {
    const { deps, llamadas } = fakes()
    recordarPegado('hola', 'chrome', AHORA)
    const r = await intentarEdicionDictado('borrá eso', 'code', deps)
    expect(r).toEqual({ manejado: true, mensaje: TEXTOS_ASISTENTE_ES.EDIT_OTRA_VENTANA })
    expect(llamadas).toEqual([])
  })

  it('vencido: la frase vuelve a ser dictado', async () => {
    const { deps } = fakes()
    recordarPegado('hola', 'chrome', AHORA - EDICION_SEGUNDOS * 1000)
    expect(await intentarEdicionDictado('borrá eso', 'chrome', deps)).toEqual({ manejado: false })
  })

  it('en terminal no borra más de 500', async () => {
    const { deps, llamadas } = fakes()
    recordarPegado('x'.repeat(600), 'WindowsTerminal', AHORA)
    const r = await intentarEdicionDictado('borrá eso', 'WindowsTerminal', deps)
    expect(r).toEqual({ manejado: true, mensaje: TEXTOS_ASISTENTE_ES.EDIT_TERMINAL_MAX })
    expect(llamadas).toEqual([])
  })
})

describe('reescribirConIa', () => {
  const cfgSin = { proveedor: '' as const, key: '', modelo: '', url: '' }
  const cfgCon = { proveedor: 'anthropic' as const, key: 'clave-falsa', modelo: '', url: '' }
  const usoVacio = '/nonexistent-dir-lexa-test/uso.jsonl'
  const envPrev = process.env.LEXA_BOT_BUDGET_USD

  afterEach(() => {
    if (envPrev === undefined) delete process.env.LEXA_BOT_BUDGET_USD
    else process.env.LEXA_BOT_BUDGET_USD = envPrev
  })

  it('sin IA configurada pide la clave', async () => {
    const r = await reescribirConIa('más claro', 'hola', { cfg: cfgSin, usoPath: usoVacio })
    expect(r.error).toBe(TEXTOS_ASISTENTE_ES.EDIT_FALTA_IA)
  })

  it('sin presupuesto no llama a la IA', async () => {
    process.env.LEXA_BOT_BUDGET_USD = '0'
    let llamo = false
    const r = await reescribirConIa('más claro', 'hola', {
      cfg: cfgCon,
      usoPath: usoVacio,
      consultar: (async () => {
        llamo = true
        return { texto: 'x' }
      }) as never,
    })
    expect(r.error).toBe(TEXTOS_ASISTENTE_ES.EDIT_TOPE)
    expect(llamo).toBe(false)
  })

  it('con presupuesto usa la respuesta de la IA (fake)', async () => {
    process.env.LEXA_BOT_BUDGET_USD = '50'
    let instr = ''
    const r = await reescribirConIa('más claro', 'hola mundo', {
      cfg: cfgCon,
      usoPath: usoVacio,
      consultar: (async (_sys: string, user: string) => {
        instr = user
        return { texto: 'Hola, mundo.' }
      }) as never,
    })
    expect(r).toEqual({ texto: 'Hola, mundo.' })
    expect(instr).toContain('más claro')
  })
})

describe('textos del asistente', () => {
  it('es y en tienen las mismas claves y placeholders', () => {
    expect(Object.keys(TEXTOS_ASISTENTE_EN).sort()).toEqual(Object.keys(TEXTOS_ASISTENTE_ES).sort())
  })
})
