import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { cabeEnTope, gastoMesEstricto, usdOido, usdVoz } from '../../src/core/tope'
import { gastoParaIa } from '../../src/core/gasto'
import { consultarTexto, MSG_TOPE } from '../../src/core/llm'
import { respaldoLlm } from '../../src/core/ordenes/llmRespaldo'

let dir = ''
let uso = ''
const ahora = new Date('2026-12-25T12:00:00Z')

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lexa-tope-'))
  uso = path.join(dir, 'uso.jsonl')
})
afterEach(async () => {
  vi.unstubAllGlobals()
  await fs.rm(dir, { recursive: true, force: true })
})

const fila = (usd: number, fecha = '2026-12-02') => JSON.stringify({ ts: `${fecha}T10:00:00Z`, fecha, usd })

describe('tope mensual', () => {
  it('sin archivo todavía se puede gastar', async () => {
    expect(await gastoMesEstricto(uso, ahora)).toBe(0)
    expect(await cabeEnTope(uso, 5, 1, ahora)).toBe(true)
  })

  it('suma solo el mes, incluye el oído pago y salta líneas rotas', async () => {
    await fs.writeFile(uso, [fila(1.5), '{roto', fila(0.5, '2026-12-24'), fila(9, '2026-11-30')].join('\n'))
    expect(await gastoMesEstricto(uso, ahora)).toBeCloseTo(2)
    expect(await cabeEnTope(uso, 2, 0, ahora)).toBe(false)
    expect(await cabeEnTope(uso, 3, 0.5, ahora)).toBe(true)
    expect(await cabeEnTope(uso, 3, 1.5, ahora)).toBe(false)
  })

  it('si no se puede medir, lo pago no sale', async () => {
    await fs.mkdir(uso) // una carpeta donde va el archivo: no se puede leer
    expect(await cabeEnTope(uso, 100, 0, ahora)).toBe(false)
    expect((await gastoParaIa(uso, ahora)).gastadoMes).toBe(Number.POSITIVE_INFINITY)
  })

  it('precios: Groq cobra un mínimo y la voz va por letra', () => {
    expect(usdOido('groq', 1)).toBeCloseTo((10 / 3600) * 0.04)
    expect(usdOido('openai', 3600)).toBeCloseTo(0.27)
    expect(usdVoz('eleven', 'a'.repeat(1_000_000))).toBeCloseTo(40)
  })

  it('la IA paga no llama a internet con el tope cumplido; Ollama sí pasa', async () => {
    await fs.writeFile(uso, fila(10, new Date().toISOString().slice(0, 10)))
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] })))
    vi.stubGlobal('fetch', fetchFn)
    const base = { modelo: '', url: '' }
    await expect(
      consultarTexto('', 'hola', { ia: { ...base, proveedor: 'gemini', key: 'AIza-test-1234' }, usoPath: uso, presupuestoUsd: 5 }),
    ).rejects.toThrow(MSG_TOPE)
    expect(fetchFn).not.toHaveBeenCalled()
    const r = await consultarTexto('', 'hola', {
      ia: { ...base, proveedor: 'ollama', key: 'sin-clave' },
      usoPath: uso,
      presupuestoUsd: 5,
    })
    expect(r.texto).toBe('ok')
  })

  it('una orden de voz que va a la IA queda anotada en el gasto', async () => {
    const fetchFn = vi.fn(async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 10, completion_tokens: 5 } })),
    )
    vi.stubGlobal('fetch', fetchFn)
    const r = await respaldoLlm('contame algo', {
      key: 'sk-test-12345678',
      ia: { proveedor: 'openai', key: 'sk-test-12345678', modelo: '', url: '' },
      gastadoMes: 0,
      presupuestoUsd: 5,
      usoPath: uso,
    })
    expect(r.ok).toBe(true)
    expect(await fs.readFile(uso, 'utf8')).toContain('"proveedor":"openai"')
  })
})
