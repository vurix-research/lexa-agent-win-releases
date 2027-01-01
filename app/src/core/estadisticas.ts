/** Números del dashboard. Puerto de flow_lexa.estadisticas. */
import * as hist from './historial.js'
import { leerOrdenes, ordenHecha } from './panelLexa.js'
import { ESCRIBIR_PPM, type NumerosPeriodo, PERIODOS, separar, serie, type Periodo } from './periodos.js'

export const HABLAR_PPM = 150

export type StatsPanel = {
  hoy: string
  dictados_hoy: number
  ordenes_hoy: number
  palabras_hoy: number
  palabras_semana: number
  minutos_ahorrados: number
  por_dia: Array<[string, number]>
  serie_dictados: number[]
  serie_ordenes: number[]
  numeros: Record<Periodo, NumerosPeriodo>
  hay_ordenes: boolean
}

/** Día local: con el día UTC, lo dictado a la noche contaba para mañana. */
function isoDia(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function fechaValida(fecha: unknown): Date | null {
  const d = new Date(String(fecha || ''))
  return Number.isNaN(d.getTime()) ? null : d
}

export function minutosDe(palabras: number): number {
  if (!palabras) return 0
  return Math.round(palabras / ESCRIBIR_PPM - palabras / HABLAR_PPM)
}

const minutosExactos = (palabras: number): number => palabras / ESCRIBIR_PPM - palabras / HABLAR_PPM

export function numerosDe(
  dictados: Array<{ cuando: Date; palabras: number }>,
  ordenes: Array<{ cuando: Date }>,
  periodo: Periodo,
  ahora: Date,
): NumerosPeriodo {
  const d = separar(dictados, periodo, ahora)
  const o = separar(ordenes, periodo, ahora)
  const suma = (filas: Array<{ palabras: number }>) => filas.reduce((a, e) => a + e.palabras, 0)
  return {
    palabras: suma(d.filas),
    palabras_antes: suma(d.antes),
    serie_palabras: serie(d.filas, periodo, ahora, (e) => e.palabras),
    ordenes: o.filas.length,
    ordenes_antes: o.antes.length,
    serie_ordenes: serie(o.filas, periodo, ahora),
    dictados: d.filas.length,
    minutos: minutosExactos(suma(d.filas)),
    serie_minutos: serie(d.filas, periodo, ahora, (e) => minutosExactos(e.palabras)),
  }
}

export async function calcular(opts: {
  historialPath: string
  ordenesPath: string
  hoy?: Date
}): Promise<StatsPanel> {
  const hoy = opts.hoy ?? new Date()
  const hoyIso = isoDia(hoy)
  const entradas = await hist.leer(opts.historialPath, Infinity)
  const dictados = entradas.map((e) => ({
    cuando: fechaValida(e.fecha),
    palabras: e.palabras ?? String(e.texto || '')
      .split(/\s+/)
      .filter(Boolean).length,
  }))
    .filter((e): e is typeof e & { cuando: Date } => e.cuando !== null)
    .map((e) => ({ ...e, dia: isoDia(e.cuando) }))
  const todas = await leerOrdenes(opts.ordenesPath)
  const ordenes = todas
    .map((o) => ({ cuando: fechaValida(o.fecha), hecha: ordenHecha(o) }))
    .filter((o): o is typeof o & { cuando: Date } => o.cuando !== null)
    .map((o) => ({ ...o, dia: isoDia(o.cuando) }))

  const porDiaPalabras = new Map<string, number>()
  const porDiaDictados = new Map<string, number>()
  for (const e of dictados) {
    porDiaPalabras.set(e.dia, (porDiaPalabras.get(e.dia) || 0) + e.palabras)
    porDiaDictados.set(e.dia, (porDiaDictados.get(e.dia) || 0) + 1)
  }
  const porDiaOrdenes = new Map<string, number>()
  for (const o of ordenes) {
    porDiaOrdenes.set(o.dia, (porDiaOrdenes.get(o.dia) || 0) + 1)
  }

  const ultimos7: string[] = []
  for (let i = 6; i >= 0; i--) {
    const d = new Date(hoy)
    d.setDate(d.getDate() - i)
    ultimos7.push(isoDia(d))
  }
  const semana = ultimos7[0]!
  const palabrasSemana = dictados
    .filter((e) => e.dia >= semana)
    .reduce((a, e) => a + e.palabras, 0)
  const totalPalabras = dictados.reduce((a, e) => a + e.palabras, 0)

  return {
    hoy: hoyIso,
    dictados_hoy: porDiaDictados.get(hoyIso) || 0,
    ordenes_hoy: porDiaOrdenes.get(hoyIso) || 0,
    palabras_hoy: porDiaPalabras.get(hoyIso) || 0,
    palabras_semana: palabrasSemana,
    minutos_ahorrados: minutosDe(totalPalabras),
    por_dia: ultimos7.map((d) => [d, porDiaPalabras.get(d) || 0]),
    serie_dictados: ultimos7.map((d) => porDiaDictados.get(d) || 0),
    serie_ordenes: ultimos7.map((d) => porDiaOrdenes.get(d) || 0),
    numeros: Object.fromEntries(
      PERIODOS.map((p) => [p, numerosDe(dictados, ordenes.filter((o) => o.hecha), p, hoy)]),
    ) as Record<Periodo, NumerosPeriodo>,
    hay_ordenes: todas.length > 0,
  }
}
