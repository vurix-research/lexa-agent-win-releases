/** Hoy, esta semana (desde el lunes) y este mes, cada uno contra el mismo tramo del anterior. Puerto de flow_lexa.periodos. */

export const PERIODOS = ['hoy', 'semana', 'mes'] as const
export type Periodo = (typeof PERIODOS)[number]

/** Palabras por minuto escribiendo: contra eso se calcula el tiempo ahorrado. */
export const ESCRIBIR_PPM = 40

/** Los números de Inicio en un período; los «_antes» son del mismo tramo del período pasado. */
export type NumerosPeriodo = {
  palabras: number
  palabras_antes: number
  serie_palabras: number[]
  ordenes: number
  ordenes_antes: number
  serie_ordenes: number[]
  dictados: number
  minutos: number
  serie_minutos: number[]
}

const dia = (d: Date, mas = 0): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + mas)
const diasEntre = (a: Date, b: Date): number =>
  Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86_400_000)

export function desde(periodo: Periodo, ahora: Date): Date {
  if (periodo === 'semana') return dia(ahora, -((ahora.getDay() + 6) % 7))
  if (periodo === 'mes') return new Date(ahora.getFullYear(), ahora.getMonth(), 1)
  return dia(ahora)
}

/** El período pasado cortado a la misma altura: un martes se compara hasta el martes pasado a esta hora. */
export function anterior(periodo: Periodo, ahora: Date): [Date, Date] {
  const [h, m, s, ms] = [ahora.getHours(), ahora.getMinutes(), ahora.getSeconds(), ahora.getMilliseconds()]
  if (periodo === 'mes') {
    const ini = new Date(ahora.getFullYear(), ahora.getMonth() - 1, 1)
    const ultimo = new Date(ahora.getFullYear(), ahora.getMonth(), 0).getDate()
    if (ahora.getDate() > ultimo) return [ini, desde('mes', ahora)]
    return [ini, new Date(ini.getFullYear(), ini.getMonth(), ahora.getDate(), h, m, s, ms)]
  }
  const paso = periodo === 'semana' ? 7 : 1
  return [dia(desde(periodo, ahora), -paso), new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() - paso, h, m, s, ms)]
}

/** Las filas del período y las del mismo tramo del anterior. */
export function separar<T extends { cuando: Date }>(filas: T[], periodo: Periodo, ahora: Date): { filas: T[]; antes: T[] } {
  const ini = desde(periodo, ahora)
  const [aIni, aFin] = anterior(periodo, ahora)
  return {
    filas: filas.filter((f) => f.cuando >= ini && f.cuando <= ahora),
    antes: filas.filter((f) => f.cuando >= aIni && f.cuando <= aFin && f.cuando < ini),
  }
}

/** Cómo se repartió: por hora si es hoy, por día si es semana o mes. Llega hasta este momento. */
export function serie<T extends { cuando: Date }>(filas: T[], periodo: Periodo, ahora: Date, valor: (f: T) => number = () => 1): number[] {
  const ini = desde(periodo, ahora)
  const out = new Array<number>(periodo === 'hoy' ? ahora.getHours() + 1 : diasEntre(ini, ahora) + 1).fill(0)
  for (const f of filas) {
    const i = periodo === 'hoy' ? f.cuando.getHours() : diasEntre(ini, f.cuando)
    if (i >= 0 && i < out.length) out[i]! += valor(f)
  }
  return out
}
