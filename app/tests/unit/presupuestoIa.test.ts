import { describe, expect, it, afterEach } from 'vitest'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { gastoParaIa } from '../../src/core/gasto'
import { respaldoLlm } from '../../src/core/ordenes/llmRespaldo'

const tmpDirs: string[] = []
afterEach(async () => {
  delete process.env.LEXA_BOT_BUDGET_USD
  for (const d of tmpDirs.splice(0)) await fs.rm(d, { recursive: true, force: true })
})

async function usoConGasto(usd: number[]): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lexa-uso-'))
  tmpDirs.push(dir)
  const ahora = new Date()
  const ts = ahora.toISOString()
  const lineas = usd.map((u) => JSON.stringify({ ts, usd: u })).join('\n') + '\n'
  const file = path.join(dir, 'uso.jsonl')
  await fs.writeFile(file, lineas, 'utf8')
  return file
}

describe('presupuesto mensual aplicado a las llamadas de IA en segundo plano', () => {
  it('gastoParaIa suma el gasto real del mes y devuelve el tope', async () => {
    process.env.LEXA_BOT_BUDGET_USD = '5'
    const uso = await usoConGasto([1.5, 2.25])
    const r = await gastoParaIa(uso)
    expect(r.presupuestoUsd).toBe(5)
    expect(r.gastadoMes).toBeCloseTo(3.75, 6)
  })

  it('sin registro de uso el gasto mensual es 0, no un valor fijo', async () => {
    process.env.LEXA_BOT_BUDGET_USD = '5'
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lexa-uso-'))
    tmpDirs.push(dir)
    const r = await gastoParaIa(path.join(dir, 'no-existe.jsonl'))
    expect(r.gastadoMes).toBe(0)
  })

  it('con el mes agotado, respaldoLlm no llama a la IA', async () => {
    process.env.LEXA_BOT_BUDGET_USD = '5'
    const uso = await usoConGasto([6])
    const { gastadoMes, presupuestoUsd } = await gastoParaIa(uso)
    let llamadas = 0
    const r = await respaldoLlm('frase rara', {
      key: 'k',
      gastadoMes,
      presupuestoUsd,
      consultar: async () => {
        llamadas += 1
        return { texto: 'x' } as never
      },
    })
    expect(r.sinPresupuesto).toBe(true)
    expect(llamadas).toBe(0)
  })
})
