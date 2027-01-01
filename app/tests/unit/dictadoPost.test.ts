import { describe, expect, it, vi } from 'vitest'
import {
  agregarAtajo,
  aplicarAtajos,
  atajoExacto,
  atajosEnTexto,
  borrarAtajo,
  listarAtajos,
  normalizar,
  paresAtajos,
  type Atajo,
} from '../../src/core/atajosTexto.js'
import {
  agregarRegla,
  compilarPatron,
  elegirEstilo,
  listarReglas,
  reglaEstilo,
  REGLAS_DEFAULT,
  type Regla,
} from '../../src/core/estilosDictado.js'
import { postprocesarDictado } from '../../src/core/dictadoPost.js'
import { parsearVentana } from '../../src/main/ventanaActiva.js'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

vi.mock('electron', () => ({
  app: { getPath: () => tmpdir() },
  safeStorage: { isEncryptionAvailable: () => false },
}))

const ATAJOS: Atajo[] = [
  { id: 1, disparador: 'firma', texto: 'Saludos,\nJuan Pérez' },
  { id: 2, disparador: 'mi link', texto: 'https://ejemplo.com/agenda' },
  { id: 3, disparador: 'firma larga', texto: 'FIRMA COMPLETA' },
]

const REGLAS: Regla[] = REGLAS_DEFAULT.map(([patron, estilo], i) => ({ id: i + 1, patron, estilo }))

describe('normalizar (como Linux)', () => {
  it('quita tildes, mayúsculas y signos', () => {
    expect(normalizar('¡Pegá  mi FIRMA!')).toBe('pega mi firma')
  })
})

describe('atajos de texto', () => {
  it('el disparador completo se reemplaza por su texto (sin IA)', () => {
    expect(atajoExacto('Firma', paresAtajos(ATAJOS))).toBe('Saludos,\nJuan Pérez')
  })

  it('dentro de una frase reemplaza solo la palabra entera', () => {
    const pares = paresAtajos(ATAJOS)
    expect(aplicarAtajos('mandame la firma por favor', pares)).toBe('mandame la Saludos,\nJuan Pérez por favor')
    expect(aplicarAtajos('la firmamento grande', pares)).toBe('la firmamento grande')
  })

  it('con prefijo pega/inserta también calza', () => {
    const pares = paresAtajos(ATAJOS)
    expect(atajoExacto('pegá mi link', pares)).toBe('https://ejemplo.com/agenda')
    expect(aplicarAtajos('insertá firma ya', pares)).toBe('Saludos,\nJuan Pérez ya')
  })

  it('el disparador más largo gana sobre el corto', () => {
    const pares = paresAtajos(ATAJOS)
    expect(aplicarAtajos('firma larga hoy', pares)).toBe('FIRMA COMPLETA hoy')
    expect(atajosEnTexto('firma larga hoy', pares).map((p) => p.original)).toEqual(['firma larga'])
  })

  it('persiste, rechaza duplicados y borra', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'lexa-atajos-'))
    try {
      const f = path.join(dir, 'atajos.json')
      const a = await agregarAtajo(f, 'Saludo', 'Hola, ¿cómo andás?')
      await expect(agregarAtajo(f, 'SALUDO', 'otro')).rejects.toThrow(/Ya hay/)
      await expect(agregarAtajo(f, '  ', 'x')).rejects.toThrow(/disparador/)
      expect((await listarAtajos(f)).map((x) => x.disparador)).toEqual(['Saludo'])
      expect(await borrarAtajo(f, a.id)).toBe(true)
      expect(await listarAtajos(f)).toEqual([])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('estilos del dictado', () => {
  it('reglas de fábrica: la app de chat, el mail y la terminal', () => {
    expect(elegirEstilo(REGLAS, 'discord', 'general')).toBe('chat')
    expect(elegirEstilo(REGLAS, 'thunderbird', '')).toBe('mail')
    expect(elegirEstilo(REGLAS, 'chrome', 'Inbox - Gmail')).toBe('mail')
    expect(elegirEstilo(REGLAS, 'windowsterminal', 'PowerShell')).toBe('terminal')
    expect(elegirEstilo(REGLAS, 'code', 'app.ts')).toBe('codigo')
    expect(elegirEstilo(REGLAS, 'notepad', 'sin título')).toBe('normal')
  })

  it('gana la primera regla que calza', () => {
    const reglas: Regla[] = [
      { id: 1, patron: 'class:discord', estilo: 'mail' },
      { id: 2, patron: 'class:discord', estilo: 'chat' },
    ]
    expect(elegirEstilo(reglas, 'Discord', '')).toBe('mail')
  })

  it('el comodín * vale para cualquier ventana', () => {
    expect(elegirEstilo([{ id: 1, patron: '*', estilo: 'chat' }], '', '')).toBe('chat')
  })

  it('rechaza patrones inválidos o con cuantificadores anidados', () => {
    expect(compilarPatron('(a+)+')).toBeNull()
    expect(compilarPatron('[')).toBeNull()
    expect(compilarPatron('foo')).not.toBeNull()
  })

  it('agregar valida estilo y patrón, y los fábrica se conservan al agregar', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'lexa-estilos-'))
    try {
      const f = path.join(dir, 'estilos.json')
      await expect(agregarRegla(f, 'class:firefox', 'inventado')).rejects.toThrow(/Estilo/)
      await expect(agregarRegla(f, '(a+)+', 'chat')).rejects.toThrow(/válida/)
      await agregarRegla(f, 'class:firefox', 'chat')
      const reglas = await listarReglas(f)
      expect(reglas.length).toBe(REGLAS_DEFAULT.length + 1)
      expect(elegirEstilo(reglas, 'firefox', '')).toBe('chat')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('regla para el prompt: vacía en normal', () => {
    expect(reglaEstilo('normal')).toBe('')
    expect(reglaEstilo('mail')).toContain('MAIL')
  })
})

describe('postprocesarDictado', () => {
  it('frase igual a un atajo: pega el texto y no llama a la IA', async () => {
    const ia = vi.fn(async () => 'no debería')
    const r = await postprocesarDictado('firma', { atajos: ATAJOS, reglas: REGLAS, ventana: { clase: 'discord', titulo: '' }, ia })
    expect(r).toEqual({ texto: 'Saludos,\nJuan Pérez', fuente: 'atajo', estilo: 'chat' })
    expect(ia).not.toHaveBeenCalled()
  })

  it('estilo normal: sin IA, atajos dentro del texto reemplazados localmente', async () => {
    const ia = vi.fn(async () => 'no debería')
    const r = await postprocesarDictado('te mando mi link hoy', {
      atajos: ATAJOS,
      reglas: REGLAS,
      ventana: { clase: 'notepad', titulo: '' },
      ia,
    })
    expect(r.fuente).toBe('local')
    expect(r.estilo).toBe('normal')
    expect(r.texto).toBe('te mando https://ejemplo.com/agenda hoy')
    expect(ia).not.toHaveBeenCalled()
  })

  it('estilo mail con IA: usa el LLM con la regla del estilo y los atajos ya armados', async () => {
    const ia = vi.fn(async (system: string, user: string) => {
      expect(user).toContain('https://ejemplo.com/agenda')
      return 'Hola, te paso el link.'
    })
    const r = await postprocesarDictado('hola te paso mi link', {
      atajos: ATAJOS,
      reglas: REGLAS,
      ventana: { clase: 'thunderbird', titulo: '' },
      ia,
    })
    expect(r.fuente).toBe('ia')
    expect(r.estilo).toBe('mail')
    expect(r.texto).toBe('Hola, te paso el link.')
    expect(ia).toHaveBeenCalledTimes(1)
    const system = ia.mock.calls[0]?.[0] ?? ''
    expect(system).toContain('MAIL')
    expect(system).toContain('dejalos tal cual')
  })

  it('si la IA falla o no contesta, queda el texto local', async () => {
    const ia = vi.fn(async () => {
      throw new Error('red caída')
    })
    const r = await postprocesarDictado('mando firma', {
      atajos: ATAJOS,
      reglas: REGLAS,
      ventana: { clase: 'discord', titulo: '' },
      ia,
    })
    expect(r.fuente).toBe('local')
    expect(r.texto).toBe('mando Saludos,\nJuan Pérez')
  })

  it('sin IA disponible (ia null) con estilo distinto: local', async () => {
    const r = await postprocesarDictado('hola', { atajos: [], reglas: REGLAS, ventana: { clase: 'discord', titulo: '' }, ia: null })
    expect(r).toEqual({ texto: 'hola', fuente: 'local', estilo: 'chat' })
  })

  it('terminal: una sola línea aunque la IA devuelva saltos', async () => {
    const r = await postprocesarDictado('ls  -la\nsrc', {
      atajos: [],
      reglas: REGLAS,
      ventana: { clase: 'windowsterminal', titulo: '' },
      ia: null,
    })
    expect(r.texto).toBe('ls -la src')
  })
})

describe('ventana activa', () => {
  it('lee proceso y título de la salida de PowerShell', () => {
    expect(parsearVentana('Code\tapp.ts - Visual Studio Code\r\n')).toEqual({
      clase: 'code',
      titulo: 'app.ts - Visual Studio Code',
    })
    expect(parsearVentana('')).toEqual({ clase: '', titulo: '' })
  })
})
