/** Presupuesto mensual de la API. Puerto de flow_lexa.presupuesto (guardado en prefs, no en .env). */
import { T } from './textos.js'

export const DEFECTO_USD = 60.0

export type PresupuestoEstado = {
  gastado: number
  presupuesto: number
}

export function leer(
  opts: {
    gastado?: number
    presupuestoEnv?: string | null
  } = {},
): PresupuestoEstado {
  let tope = DEFECTO_USD
  const raw = opts.presupuestoEnv
  if (raw != null && String(raw).trim() !== '') {
    const n = Number.parseFloat(String(raw).replace(',', '.'))
    if (Number.isFinite(n)) tope = n
  }
  return {
    gastado: Number(opts.gastado ?? 0) || 0,
    presupuesto: tope,
  }
}

/** Igual que Python float(): acepta coma o punto decimal; rechaza vacío y basura. */
const NUMERO = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/

export function parsearTope(texto: unknown): number {
  const limpio = String(texto ?? '').trim().replace(',', '.')
  if (!NUMERO.test(limpio)) throw new Error(T.PRESU_NUMERO)
  const v = Number(limpio)
  if (!(v > 0) || v === Number.POSITIVE_INFINITY) throw new Error(T.PRESU_MAYOR_0)
  return v
}

/** Equivalente a f"{v:g}" de Python para el tope guardado. */
export function formatearEnv(v: number): string {
  return Number(v).toString()
}
