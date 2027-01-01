import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import * as util from '../../src/core/util'
import {
  bloquearSiPersonal,
  MODELO_HAIKU_DEFAULT,
  MODELO_SONNET_DEFAULT,
  MSG_PRIVACIDAD,
  preguntaCompleja,
  queryParecePersonal,
} from '../../src/core/llm'
import { DEFECTO_USD, parsearTope } from '../../src/core/presupuesto'
import { GROQ_TOPE_USD, GROQ_USD_HORA, PPM_HABLA, segundosDictado } from '../../src/core/gasto'
import { comoTexto, intercalar, textoProgreso } from '../../src/core/transcribir'
import * as textos from '../../src/core/textos'
import { clasificar } from '../../src/core/ordenes/clasificar'
import {
  ciudadDefault,
  extraerCiudad,
  fraseClima,
  parecePedidoClima,
  quiereManana,
} from '../../src/core/clima'
import { aRrule, parseRrule, textoHumano, type Regla } from '../../src/core/recurrencia'

function load<T>(name: string): T {
  const p = path.join(__dirname, 'fixtures', `${name}.json`)
  return JSON.parse(readFileSync(p, 'utf8')) as T
}

describe('paridad util', () => {
  const fx = load<{
    miles: Array<[number, string]>
    truncar: Array<[string, number, string]>
    normalizar: Array<[string, string]>
    formatear_fecha: Array<[string, string]>
    formatear_hora: Array<[string, string]>
    formatear_usd: Array<[number, number, string]>
    formatear_bytes: Array<[number, string]>
    marca_tiempo: Array<[number, string]>
    saludo: Array<[number, string]>
    tiempo_ahorrado: Array<[number, [string, string]]>
    formatear_duracion: Array<[number, string]>
    preview_plano: Array<[string, string]>
    envolver_palabras: Array<[string, number, number, string]>
    error_humano: Array<[string, string]>
  }>('util')

  it('coincide con Python', () => {
    for (const [n, expect_] of fx.miles) expect(util.miles(n)).toBe(expect_)
    for (const [s, n, expect_] of fx.truncar) expect(util.truncar(s, n)).toBe(expect_)
    for (const [s, expect_] of fx.normalizar) expect(util.normalizar(s)).toBe(expect_)
    for (const [s, expect_] of fx.formatear_fecha) expect(util.formatearFecha(s)).toBe(expect_)
    for (const [s, expect_] of fx.formatear_hora) expect(util.formatearHora(s)).toBe(expect_)
    for (const [n, d, expect_] of fx.formatear_usd) expect(util.formatearUsd(n, d)).toBe(expect_)
    for (const [n, expect_] of fx.formatear_bytes) expect(util.formatearBytes(n)).toBe(expect_)
    for (const [n, expect_] of fx.marca_tiempo) expect(util.marcaTiempo(n)).toBe(expect_)
    for (const [h, expect_] of fx.saludo) {
      expect(util.saludo(new Date(2026, 0, 1, h))).toBe(expect_)
    }
    for (const [n, expect_] of fx.tiempo_ahorrado) expect(util.tiempoAhorrado(n)).toEqual(expect_)
    for (const [n, expect_] of fx.formatear_duracion) expect(util.formatearDuracion(n)).toBe(expect_)
    for (const [s, expect_] of fx.preview_plano) expect(util.previewPlano(s)).toBe(expect_)
    for (const [s, w, m, expect_] of fx.envolver_palabras) {
      expect(util.envolverPalabras(s, w, m)).toBe(expect_)
    }
    for (const [s, expect_] of fx.error_humano) expect(util.errorHumano(s)).toBe(expect_)
  })
})

describe('paridad llm', () => {
  const fx = load<{
    query_parece_personal: Array<[string, boolean]>
    bloquear_si_personal: Array<[string, string | null]>
    pregunta_compleja: Array<[string, boolean]>
    modelos_default: { haiku: string; sonnet: string }
    msg_privacidad: string
  }>('llm')

  it('coincide', () => {
    for (const [s, e] of fx.query_parece_personal) expect(queryParecePersonal(s)).toBe(e)
    for (const [s, e] of fx.bloquear_si_personal) expect(bloquearSiPersonal(s)).toBe(e)
    for (const [s, e] of fx.pregunta_compleja) expect(preguntaCompleja(s)).toBe(e)
    expect(MODELO_HAIKU_DEFAULT).toBe(fx.modelos_default.haiku)
    expect(MODELO_SONNET_DEFAULT).toBe(fx.modelos_default.sonnet)
    expect(MSG_PRIVACIDAD).toBe(fx.msg_privacidad)
  })
})

describe('paridad presupuesto/gasto', () => {
  const p = load<{ defecto: number; guardar_ok: number; guardar_errores: string[] }>('presupuesto')
  const g = load<{
    segundos_dictado: Array<[Record<string, number>, number]>
    groq_defaults: { usd_hora: number; tope: number; ppm: number }
  }>('gasto')

  it('presupuesto', () => {
    expect(DEFECTO_USD).toBe(p.defecto)
    expect(parsearTope(p.guardar_ok)).toBe(p.guardar_ok)
    for (const bad of p.guardar_errores) expect(() => parsearTope(bad)).toThrow()
  })
  it('gasto', () => {
    for (const [entrada, e] of g.segundos_dictado) expect(segundosDictado(entrada)).toBe(e)
    expect(GROQ_USD_HORA).toBe(g.groq_defaults.usd_hora)
    expect(GROQ_TOPE_USD).toBe(g.groq_defaults.tope)
    expect(PPM_HABLA).toBe(g.groq_defaults.ppm)
  })
})

describe('paridad transcribir', () => {
  const fx = load<{
    intercalar: Array<{ t: number; marca: string; quien: string; texto: string }>
    como_texto: string
    texto_progreso: Array<[Record<string, unknown>, string]>
  }>('transcribir')

  it('coincide', () => {
    const segs = [
      { t: 5, quien: 'Otra persona', texto: 'hola' },
      { t: 5, quien: 'Yo', texto: 'chau' },
      { t: 1, quien: 'yo', texto: 'primero' },
    ]
    expect(intercalar(segs)).toEqual(fx.intercalar)
    expect(comoTexto(segs)).toBe(fx.como_texto)
    for (const [d, e] of fx.texto_progreso) {
      expect(textoProgreso(d as { fase?: string; hecho_min?: number; total_min?: number })).toBe(e)
    }
  })
})

describe('paridad textos', () => {
  const fx = load<{
    app: string
    ventana: string
    esc_cancela: string
    privacidad: string
    jerga_prohibida: string[]
    n_visibles: number
  }>('textos')

  it('strings clave', () => {
    expect(textos.ES.APP).toBe(fx.app)
    expect(textos.ES.VENTANA).toBe(fx.ventana)
    expect(textos.ES.ESC_CANCELA).toBe(fx.esc_cancela)
    expect(textos.ES.PRIVACIDAD).toBe(fx.privacidad)
    const visibles = textos.valoresVisibles().join('\n')
    for (const j of fx.jerga_prohibida) {
      expect(visibles.includes(j)).toBe(false)
    }
    expect(textos.valoresVisibles().length).toBeGreaterThan(50)
  })
})

describe('paridad ordenes (30 frases sin red)', () => {
  const fx = load<{
    frases: Array<{ frase: string; intent: string; local: boolean; q: string; extra: string }>
    n: number
  }>('ordenes')

  it('cada frase da la intención del fixture', () => {
    expect(fx.n).toBeGreaterThanOrEqual(30)
    expect(fx.frases.length).toBe(fx.n)
    for (const row of fx.frases) {
      const m = clasificar(row.frase)
      expect(m.intent, row.frase).toBe(row.intent)
      expect(m.local, row.frase).toBe(row.local)
    }
  })
})

describe('paridad clima', () => {
  const fx = load<{
    parece_pedido: Array<[string, boolean]>
    extraer_ciudad: Array<[string, string]>
    quiere_manana: Array<[string, boolean]>
    ciudad_default: string
    frase_clima_fake: string
  }>('clima')

  it('helpers coinciden con Python', () => {
    for (const [s, e] of fx.parece_pedido) expect(parecePedidoClima(s)).toBe(e)
    for (const [s, e] of fx.extraer_ciudad) expect(extraerCiudad(s)).toBe(e)
    for (const [s, e] of fx.quiere_manana) expect(quiereManana(s)).toBe(e)
    expect(ciudadDefault()).toBe(fx.ciudad_default)
    const frase = fraseClima(
      {
        name: 'London',
        latitude: 51.51,
        longitude: -0.13,
        country: 'United Kingdom',
        admin1: 'England',
      },
      {
        current: {
          temperature_2m: 27.0,
          apparent_temperature: 29.0,
          precipitation: 0.0,
          weather_code: 1,
        },
        daily: {
          temperature_2m_max: [30.0, 29.0],
          temperature_2m_min: [23.0, 22.0],
          precipitation_sum: [0.1, 5.0],
          precipitation_probability_max: [15, 70],
        },
      },
    )
    expect(frase).toBe(fx.frase_clima_fake)
  })
})

describe('paridad recurrencia', () => {
  const fx = load<{
    parse_rrule: Array<[string, Record<string, unknown>]>
    texto_humano: Array<[string, string]>
    a_rrule: Array<[Regla, string]>
  }>('recurrencia')

  it('coincide con Python', () => {
    for (const [s, e] of fx.parse_rrule) expect(parseRrule(s)).toEqual(e)
    for (const [s, e] of fx.texto_humano) expect(textoHumano(s)).toBe(e)
    for (const [r, e] of fx.a_rrule) expect(aRrule(r)).toBe(e)
  })
})
