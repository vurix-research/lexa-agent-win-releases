import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { clasificar, FRASES_PARIDAD, procesarFrase } from '../../src/core/ordenes/index'
import { setHttpGetJson } from '../../src/core/clima'
import { MSG_PRIVACIDAD, MSG_TOPE } from '../../src/core/llm'
import { respaldoLlm } from '../../src/core/ordenes/llmRespaldo'

describe('clasificar local', () => {
  it('30 frases de smoke dan la intención esperada', () => {
    expect(FRASES_PARIDAD.length).toBe(30)
    for (const { frase, intent } of FRASES_PARIDAD) {
      expect(clasificar(frase).intent, frase).toBe(intent)
    }
  })
})

describe('procesarFrase acciones', () => {
  const dirs: string[] = []
  afterEach(() => {
    setHttpGetJson(null)
    for (const d of dirs.splice(0)) {
      try {
        rmSync(d, { recursive: true, force: true })
      } catch {
        /* ignore */
      }
    }
  })

  function tmpRutas() {
    const d = mkdtempSync(path.join(tmpdir(), 'lexa-ord-'))
    dirs.push(d)
    return {
      tareasPath: path.join(d, 'tareas.json'),
      agendaPath: path.join(d, 'agenda.json'),
    }
  }

  it('crea y lista tareas sin red', async () => {
    const rutas = tmpRutas()
    const r = await procesarFrase('agregá una tarea de comprar pan', {
      rutas,
      usarLlm: false,
    })
    expect(r.ok).toBe(true)
    expect(r.local).toBe(true)
    expect(r.texto.toLowerCase()).toMatch(/comprar pan/)
    const list = await procesarFrase('mis tareas', { rutas, usarLlm: false })
    expect(list.texto.toLowerCase()).toMatch(/comprar pan/)
  })

  it('hora local', async () => {
    const r = await procesarFrase('qué hora es', {
      rutas: tmpRutas(),
      usarLlm: false,
      ahora: new Date(2026, 9, 29, 15, 4),
    })
    expect(r.texto).toMatch(/15:04/)
  })

  it('clima con HTTP mock', async () => {
    setHttpGetJson(async (url) => {
      if (url.includes('geocoding')) {
        return {
          results: [
            {
              name: 'London',
              latitude: 51.51,
              longitude: -0.13,
              country: 'United Kingdom',
              admin1: 'England',
            },
          ],
        }
      }
      return {
        current: {
          temperature_2m: 27,
          apparent_temperature: 29,
          precipitation: 0,
          weather_code: 1,
        },
        daily: {
          temperature_2m_max: [30, 29],
          temperature_2m_min: [23, 22],
          precipitation_sum: [0.1, 5],
          precipitation_probability_max: [15, 70],
        },
      }
    })
    const r = await procesarFrase('clima en London', {
      rutas: tmpRutas(),
      usarLlm: false,
    })
    expect(r.ok).toBe(true)
    expect(r.texto).toMatch(/London/)
    expect(r.texto).toMatch(/27/)
  })

  it('agenda crear y listar', async () => {
    const rutas = tmpRutas()
    const ahora = new Date(2026, 9, 29, 9, 0) // jueves
    const r = await procesarFrase('agendá dentista mañana a las 10', {
      rutas,
      usarLlm: false,
      ahora,
    })
    expect(r.ok).toBe(true)
    expect(r.texto.toLowerCase()).toMatch(/dentista/)
    const list = await procesarFrase('agenda de mañana', {
      rutas,
      usarLlm: false,
      ahora,
    })
    expect(list.texto.toLowerCase()).toMatch(/dentista/)
  })
})

describe('llm respaldo', () => {
  it('bloquea datos personales', async () => {
    const r = await respaldoLlm('mandá mail a ana@ejemplo.com', { permitirRed: false })
    expect(r.bloqueado).toBe(true)
    expect(r.texto).toBe(MSG_PRIVACIDAD)
  })

  it('corta por presupuesto', async () => {
    const r = await respaldoLlm('hola mundo libre', {
      permitirRed: true,
      key: 'sk-test',
      gastadoMes: 10,
      presupuestoUsd: 5,
    })
    expect(r.sinPresupuesto).toBe(true)
    expect(r.texto).toBe(MSG_TOPE)
  })
})
