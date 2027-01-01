import { describe, it, expect, afterEach } from 'vitest'
import { ES, T, aplicarIdioma, elegirIdioma, normalizarIdioma, IDIOMA_ACTUAL, localeIntl } from '../../src/core/textos'
import { EN } from '../../src/core/textosEn'

const placeholders = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort()

function comparar(a: unknown, b: unknown, ruta: string, problemas: string[]): void {
  if (typeof a === 'string') {
    if (typeof b !== 'string') return void problemas.push(`${ruta}: tipo distinto`)
    if (JSON.stringify(placeholders(a)) !== JSON.stringify(placeholders(b))) {
      problemas.push(`${ruta}: placeholders ${placeholders(a)} vs ${placeholders(b)}`)
    }
    return
  }
  if (typeof a === 'function') {
    if (typeof b !== 'function') return void problemas.push(`${ruta}: no es función`)
    if (a.length !== b.length) problemas.push(`${ruta}: distinta cantidad de parámetros`)
    return
  }
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return void problemas.push(`${ruta}: largo distinto`)
    a.forEach((v, i) => comparar(v, b[i], `${ruta}[${i}]`, problemas))
    return
  }
  if (a && typeof a === 'object') {
    const ka = Object.keys(a).sort()
    const kb = Object.keys(b as object).sort()
    if (JSON.stringify(ka) !== JSON.stringify(kb)) problemas.push(`${ruta}: claves distintas`)
    for (const k of ka) comparar((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${ruta}.${k}`, problemas)
  }
}

describe('catálogos de textos', () => {
  afterEach(() => aplicarIdioma('es'))

  it('español e inglés tienen exactamente las mismas claves', () => {
    const es = Object.keys(ES).sort()
    const en = Object.keys(EN).sort()
    expect(en.filter((k) => !es.includes(k))).toEqual([])
    expect(es.filter((k) => !en.includes(k))).toEqual([])
  })

  it('cada texto inglés conserva los mismos {placeholders} y forma que el español', () => {
    const problemas: string[] = []
    for (const k of Object.keys(ES) as (keyof typeof ES)[]) comparar(ES[k], EN[k], k, problemas)
    expect(problemas).toEqual([])
  })

  it('ningún texto inglés queda vacío por error', () => {
    const vacios = Object.keys(ES).filter((k) => {
      const v = ES[k as keyof typeof ES]
      const w = EN[k as keyof typeof EN]
      return typeof v === 'string' && v !== '' && (typeof w !== 'string' || w === '')
    })
    expect(vacios).toEqual([])
  })

  it('aplicarIdioma cambia T y el locale de Intl', () => {
    aplicarIdioma('en')
    expect(IDIOMA_ACTUAL).toBe('en')
    expect(T.TITULO_PAGINA.ajustes).toBe('Settings')
    expect(localeIntl()).toBe('en-US')
    aplicarIdioma('es')
    expect(T.TITULO_PAGINA.ajustes).toBe('Ajustes')
    expect(localeIntl()).toBe('es-AR')
  })
})

describe('elección de idioma', () => {
  it('normaliza códigos de idioma', () => {
    expect(normalizarIdioma('es-AR')).toBe('es')
    expect(normalizarIdioma('EN_us')).toBe('en')
    expect(normalizarIdioma('fr')).toBe('')
    expect(normalizarIdioma(undefined)).toBe('')
  })

  it('prioridad: variable de entorno > ajuste guardado > locale del sistema', () => {
    expect(elegirIdioma({ env: 'en', pref: 'es', locale: 'es-AR' })).toBe('en')
    expect(elegirIdioma({ pref: 'en', locale: 'es-AR' })).toBe('en')
    expect(elegirIdioma({ locale: 'es-MX' })).toBe('es')
    expect(elegirIdioma({ locale: 'fr-FR' })).toBe('en')
    expect(elegirIdioma({})).toBe('en')
  })
})
