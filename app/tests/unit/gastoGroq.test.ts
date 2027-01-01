import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  costoGroqUsd,
  pideConfirmarGroq,
  registrarGroq,
  segundosDeTexto,
  segundosDeWav16,
} from '../../src/core/gastoGroq'
import { leerGastoMes } from '../../src/core/gasto'

describe('gasto de Groq', () => {
  it('segundos de dictado por palabras a 150 ppm, como Linux', () => {
    expect(segundosDeTexto('uno dos tres')).toBeCloseTo(1.2, 5)
    expect(segundosDeTexto('   ')).toBe(0)
  })

  it('segundos de un WAV 16 kHz mono de 16 bits (cabecera de 44 bytes)', () => {
    expect(segundosDeWav16(44 + 32000 * 10)).toBeCloseTo(10, 5)
    expect(segundosDeWav16(10)).toBe(0)
  })

  it('costo = horas x USD por hora (0,04 por defecto)', () => {
    expect(costoGroqUsd(3600, 0.04)).toBeCloseTo(0.04, 6)
  })

  it('pide confirmación solo por encima de USD 0,05', () => {
    expect(pideConfirmarGroq(0.05)).toBe(false)
    expect(pideConfirmarGroq(0.051)).toBe(true)
  })

  it('registrarGroq suma al gasto del mes (uso.jsonl)', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'lexa-groq-'))
    const uso = path.join(dir, 'uso.jsonl')
    const hoy = new Date()
    const usd = await registrarGroq(uso, 3600, hoy)
    expect(usd).toBeCloseTo(0.04, 6)
    const linea = JSON.parse(readFileSync(uso, 'utf8').trim())
    expect(linea.proveedor).toBe('groq')
    const gasto = await leerGastoMes(uso, hoy, 60)
    expect(Number(gasto.usd_mes)).toBeCloseTo(0.04, 6)
  })
})
