/**
 * Clima nivel 0: Open-Meteo (sin API key, sin LLM).
 * Puerto de servicio/lexa_bot/clima.py. Solo el nombre de ciudad sale a internet.
 */

import { textosDe, type Idioma } from './textos.js'

export const GEO_URL = 'https://geocoding-api.open-meteo.com/v1/search'
export const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast'

export type Lugar = {
  name: string
  latitude: number
  longitude: number
  country: string
  country_code?: string
  admin1: string
}

export type HttpGetJson = (url: string) => Promise<Record<string, unknown>>

let httpGetJson: HttpGetJson | null = null

/** Hook para tests: reemplazar HTTP sin red. */
export function setHttpGetJson(fn: HttpGetJson | null): void {
  httpGetJson = fn
}

function strip(s: string): string {
  return (s || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export function ciudadDefault(env: NodeJS.ProcessEnv = process.env): string {
  return (env.LEXA_CIUDAD || 'London').trim() || 'London'
}

export function unidadTemp(env: NodeJS.ProcessEnv = process.env): 'celsius' | 'fahrenheit' {
  const u = (env.LEXA_CLIMA_UNIDAD || env.LEXA_TEMP_UNIT || 'C').trim().toUpperCase()
  if (u === 'F' || u === 'FAHRENHEIT' || u === '°F') return 'fahrenheit'
  return 'celsius'
}

export function simboloTemp(env: NodeJS.ProcessEnv = process.env): string {
  return unidadTemp(env) === 'fahrenheit' ? '°F' : '°C'
}

async function getJson(url: string, timeoutMs = 8000): Promise<Record<string, unknown>> {
  if (httpGetJson) return httpGetJson(url)
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'lexa-agent-win/clima' },
      signal: ctrl.signal,
    })
    if (!resp.ok) throw new Error(`Open-Meteo HTTP ${resp.status}`)
    return (await resp.json()) as Record<string, unknown>
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') {
      throw new Error('Sin conexión a Open-Meteo.')
    }
    if (e instanceof Error && e.message.startsWith('Open-Meteo')) throw e
    throw new Error('Sin conexión a Open-Meteo.')
  } finally {
    clearTimeout(t)
  }
}

export async function geocode(nombre: string, idioma: Idioma = 'es'): Promise<Lugar | null> {
  const q = (nombre || '').trim()
  if (!q) return null
  const url =
    GEO_URL +
    '?' +
    new URLSearchParams({ name: q, count: '1', language: idioma, format: 'json' }).toString()
  const data = await getJson(url)
  const results = Array.isArray(data.results) ? data.results : null
  if (!results || !results.length) return null
  const r = results[0] as Record<string, unknown>
  return {
    name: String(r.name || q),
    latitude: Number(r.latitude),
    longitude: Number(r.longitude),
    country: String(r.country || ''),
    country_code: String(r.country_code || ''),
    admin1: String(r.admin1 || ''),
  }
}

export async function forecast(
  lat: number,
  lon: number,
  env: NodeJS.ProcessEnv = process.env,
  unidad = unidadTemp(env),
): Promise<Record<string, unknown>> {
  const params = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    current: 'temperature_2m,apparent_temperature,precipitation,weather_code',
    daily:
      'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max',
    forecast_days: '2',
    timezone: 'auto',
    temperature_unit: unidad,
  })
  return getJson(`${FORECAST_URL}?${params}`)
}

function num(v: unknown, nd = 0): string {
  const x = Number(v)
  if (!Number.isFinite(x)) return '?'
  if (nd <= 0) return String(Math.round(x))
  return x.toFixed(nd).replace(/\.?0+$/, '')
}

export function fraseClima(
  lugar: Lugar,
  data: Record<string, unknown>,
  opts: { manana?: boolean; env?: NodeJS.ProcessEnv; idioma?: Idioma; unidad?: 'celsius' | 'fahrenheit' } = {},
): string {
  const env = opts.env ?? process.env
  const t = textosDe(opts.idioma ?? 'es')
  const sym = opts.unidad ? (opts.unidad === 'fahrenheit' ? '°F' : '°C') : simboloTemp(env)
  const nombre = lugar.name || 'ahí'
  const admin = lugar.admin1 || ''
  const pais = lugar.country || ''
  let donde = nombre
  if (admin && !nombre.toLowerCase().includes(admin.toLowerCase())) {
    donde = `${nombre}, ${admin}`
  } else if (pais && !donde.toLowerCase().includes(pais.toLowerCase())) {
    donde = `${nombre} (${pais})`
  }

  const cur =
    data.current && typeof data.current === 'object'
      ? (data.current as Record<string, unknown>)
      : {}
  const daily =
    data.daily && typeof data.daily === 'object'
      ? (data.daily as Record<string, unknown>)
      : {}

  const temp = num(cur.temperature_2m)
  const sens = num(cur.apparent_temperature)
  let lluviaMm = 0
  try {
    lluviaMm = Number(cur.precipitation || 0) || 0
  } catch {
    lluviaMm = 0
  }

  const tmax = (Array.isArray(daily.temperature_2m_max) ? daily.temperature_2m_max : []) as unknown[]
  const tmin = (Array.isArray(daily.temperature_2m_min) ? daily.temperature_2m_min : []) as unknown[]
  const pprob = (Array.isArray(daily.precipitation_probability_max)
    ? daily.precipitation_probability_max
    : []) as unknown[]
  const psum = (Array.isArray(daily.precipitation_sum) ? daily.precipitation_sum : []) as unknown[]

  const poner = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? '')
  const rango = (i: number) => ({ min: num(tmin[i]), max: `${num(tmax[i])}${sym}` })
  // Une las partes con punto; en inglés cada una empieza con mayúscula.
  const frases = (p: string[]) =>
    (opts.idioma === 'en' ? p.map((x) => x.charAt(0).toUpperCase() + x.slice(1)) : p).join('. ') + '.'

  if (opts.manana) {
    const idx = tmax.length > 1 ? 1 : 0
    const partes = [poner(t.CLIMA_MANIANA, { donde, ...rango(idx) })]
    const prob = Number.parseInt(String(pprob[idx] || 0), 10) || 0
    const mm = Number(psum[idx] || 0) || 0
    if (prob >= 40 || mm >= 1) partes.push(poner(t.CLIMA_PROB_LLUVIA, { p: String(prob) }))
    else partes.push(t.CLIMA_POCA_LLUVIA)
    return frases(partes)
  }

  const partes = [poner(t.CLIMA_AHORA, { donde, t: `${temp}${sym}`, s: `${sens}${sym}` })]
  if (lluviaMm >= 0.2) {
    partes.push(poner(t.CLIMA_LLOVIENDO, { mm: num(lluviaMm, 1) }))
  } else {
    partes.push(t.CLIMA_SIN_LLUVIA)
  }
  if (tmax.length && tmax[0] != null) {
    partes.push(poner(t.CLIMA_HOY, rango(0)))
    const prob = Number.parseInt(String(pprob[0] || 0), 10) || 0
    if (prob >= 40) partes.push(poner(t.CLIMA_LLUVIA_HOY, { p: String(prob) }))
  }
  if (tmax.length > 1 && tmax[1] != null) {
    const probM = Number.parseInt(String(pprob[1] || 0), 10) || 0
    let extra = poner(t.CLIMA_DESPUES, rango(1))
    if (probM >= 40) extra += poner(t.CLIMA_LLUVIA, { p: String(probM) })
    partes.push(extra)
  }
  return frases(partes)
}

export function extraerCiudad(texto: string, env: NodeJS.ProcessEnv = process.env): string {
  const n = (texto || '').trim()
  if (!n) return ciudadDefault(env)
  const m = n.match(
    /(?:en|de|para)\s+([A-Za-zÁÉÍÓÚÜÑáéíóúüñ .'-]{2,40})\s*$/i,
  )
  if (m) {
    let cand = (m[1] || '').trim().replace(/[ .]+$/, '')
    cand = cand
      .replace(/\b(hoy|manana|mañana|ahora|por\s+favor)\b/gi, '')
      .trim()
      .replace(/[ .]+$/, '')
    if (cand && !['el', 'la', 'mi', 'el clima', 'el tiempo'].includes(cand.toLowerCase())) {
      return cand
    }
  }
  return ciudadDefault(env)
}

export function quiereManana(texto: string): boolean {
  const n = strip(texto)
  return /\bmanana\b/.test(n)
}

export async function consultarFrase(
  texto = '',
  ciudad?: string | null,
  env: NodeJS.ProcessEnv = process.env,
  idioma: Idioma = 'es',
): Promise<string> {
  const manana = quiereManana(texto || '')
  const nom = (ciudad || '').trim() || extraerCiudad(texto || '', env)
  const lugar = await geocode(nom, idioma)
  if (!lugar) return textosDe(idioma).CLIMA_SIN_CIUDAD.replace('{ciudad}', () => nom)
  // En inglés y en Estados Unidos, °F (salvo que la unidad esté fijada por variable).
  const fijada = env.LEXA_CLIMA_UNIDAD || env.LEXA_TEMP_UNIT
  const unidad = !fijada && idioma === 'en' && lugar.country_code === 'US' ? 'fahrenheit' : unidadTemp(env)
  const data = await forecast(lugar.latitude, lugar.longitude, env, unidad)
  return fraseClima(lugar, data, { manana, env, idioma, unidad })
}

export function parecePedidoClima(texto: string): boolean {
  const n = strip(texto)
  if (!n) return false
  return Boolean(
    /\b(clima|temperatura|pronostico|llueve|llover|lluvia)\b/.test(n) ||
      /\bque\s+tiempo\s+hace\b/.test(n) ||
      /\bcomo\s+esta\s+el\s+tiempo\b/.test(n) ||
      /\bva\s+a\s+llover\b/.test(n),
  )
}
