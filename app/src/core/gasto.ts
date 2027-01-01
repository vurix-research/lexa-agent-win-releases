/**
 * Gasto Claude/Anthropic (uso.jsonl) + Groq estimado de dictado.
 * Puerto de flow_lexa.gasto adaptado a JSON (sin SQLite).
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { gastoMesEstricto } from './tope.js'

export const GROQ_USD_HORA = 0.04
export const GROQ_TOPE_USD = 2.0
export const USD_BUSQUEDA = 0.014
export const PPM_HABLA = 150
export const AVISO_FRAC = 0.8

export function presupuestoMes(envBudget?: string | null): number {
  try {
    const n = Number.parseFloat(String(envBudget ?? process.env.LEXA_BOT_BUDGET_USD ?? 60))
    return Number.isFinite(n) ? n : 60.0
  } catch {
    return 60.0
  }
}

function isoDia(dia?: string | Date | null): string {
  if (dia == null) return new Date().toISOString().slice(0, 10)
  if (dia instanceof Date) return dia.toISOString().slice(0, 10)
  return String(dia).slice(0, 10)
}

function fechaRegistro(d: Record<string, unknown>): string {
  const ts = String(d.ts || '')
  if (ts.length >= 10) return ts.slice(0, 10)
  return String(d.fecha || '').slice(0, 10)
}

export function usdDe(d: Record<string, unknown> | null | undefined): number | null {
  try {
    const usd = Number((d || {}).usd ?? 0)
    if (Number.isFinite(usd) && usd >= 0) return usd
  } catch {
    /* ignore */
  }
  return null
}

async function lineasJsonl(filePath: string): Promise<Record<string, unknown>[]> {
  try {
    const texto = await fs.readFile(filePath, 'utf8')
    const out: Record<string, unknown>[] = []
    for (const line of texto.split(/\r?\n/)) {
      const s = line.trim()
      if (!s) continue
      try {
        const d = JSON.parse(s) as unknown
        if (d && typeof d === 'object' && !Array.isArray(d)) out.push(d as Record<string, unknown>)
      } catch {
        /* skip */
      }
    }
    return out
  } catch {
    return []
  }
}

export async function leerGasto(
  usoPath: string,
  dia?: string | Date | null,
): Promise<{ fecha: string; usd: number; llamadas: number }> {
  const fecha = isoDia(dia)
  let usd = 0
  let llamadas = 0
  for (const d of await lineasJsonl(usoPath)) {
    if (fechaRegistro(d) !== fecha) continue
    const u = usdDe(d)
    if (u == null) continue
    usd += u
    let n = 0
    try {
      n = Number.parseInt(String(d.llamadas || 0), 10) || 0
    } catch {
      n = 0
    }
    llamadas += n > 0 ? n : 1
  }
  return { fecha, usd: Math.round(usd * 1e6) / 1e6, llamadas }
}

export async function leerGastoMes(
  usoPath: string,
  dia?: string | Date | null,
  presupuesto?: number,
): Promise<Record<string, unknown>> {
  const fecha = isoDia(dia)
  const mes = fecha.slice(0, 7)
  const hoyE = await leerGasto(usoPath, fecha)
  const dias: Record<string, number> = {}
  let origen = 'solo_hoy'
  let nOk = 0
  for (const d of await lineasJsonl(usoPath)) {
    const f = fechaRegistro(d)
    if (f.length < 7 || !f.startsWith(mes)) continue
    const u = usdDe(d)
    if (u == null) continue
    dias[f] = Math.round(((dias[f] || 0) + u) * 1e6) / 1e6
    nOk += 1
  }
  if (nOk) origen = 'log_diario'
  dias[fecha] = hoyE.usd
  const usdMes = Math.round(Object.values(dias).reduce((a, b) => a + b, 0) * 1e6) / 1e6
  const solo = origen === 'solo_hoy'
  const presu = presupuesto ?? presupuestoMes()
  return {
    fecha,
    mes,
    usd: hoyE.usd,
    llamadas: hoyE.llamadas,
    usd_mes: solo ? hoyE.usd : usdMes,
    dias: Object.keys(dias).length,
    tope_mes: presu,
    origen_mes: origen,
    nota_mes: solo
      ? 'Solo está el gasto de hoy: no hay log diario del mes.'
      : '',
  }
}

function floatCampo(d: Record<string, unknown>, ...claves: string[]): number | null {
  for (const k of claves) {
    if (!(k in d)) continue
    try {
      const n = Number(d[k])
      if (Number.isFinite(n) && n >= 0) return n
    } catch {
      /* continue */
    }
  }
  return null
}

export function segundosDictado(entrada: Record<string, unknown> | null | undefined): number {
  const e = entrada || {}
  const seg = floatCampo(e, 'segundos', 'duracion', 'duration', 'duration_s', 'secs', 'audio_s')
  if (seg != null) return seg
  const ms = floatCampo(e, 'ms', 'duracion_ms', 'duration_ms', 'audio_ms')
  if (ms != null) return ms / 1000.0
  let pal = 0
  try {
    pal = Number.parseInt(String(e.palabras || 0), 10) || 0
  } catch {
    pal = 0
  }
  if (pal < 0) pal = 0
  return (pal / PPM_HABLA) * 60.0
}

export function groqUsdHora(raw?: string | null): number {
  try {
    const n = Number.parseFloat(
      String(raw ?? process.env.FLOW_LEXA_GROQ_USD_HORA ?? GROQ_USD_HORA).replace(',', '.'),
    )
    if (!Number.isFinite(n) || n < 0) return GROQ_USD_HORA
    return n
  } catch {
    return GROQ_USD_HORA
  }
}

export function groqTopeUsd(raw?: string | null): number {
  try {
    const n = Number.parseFloat(
      String(raw ?? process.env.FLOW_LEXA_GROQ_TOPE ?? GROQ_TOPE_USD).replace(',', '.'),
    )
    if (!Number.isFinite(n) || n < 0) return GROQ_TOPE_USD
    return n
  } catch {
    return GROQ_TOPE_USD
  }
}

export function estimarGroqUsd(segundos: number, usdHora = GROQ_USD_HORA): number {
  return Math.round((segundos / 3600.0) * usdHora * 1e6) / 1e6
}

export async function asegurarUsoPath(dir: string): Promise<string> {
  await fs.mkdir(dir, { recursive: true })
  return path.join(dir, 'uso.jsonl')
}

/** Gasto del mes y tope para cualquier llamada de IA en segundo plano (órdenes, resumen, dictado). */
export async function gastoParaIa(
  usoPath: string,
  ahora: Date = new Date(),
): Promise<{ gastadoMes: number; presupuestoUsd: number }> {
  const presupuestoUsd = presupuestoMes()
  // Si no se puede medir, cuenta como gastado todo: lo pago queda cortado.
  const gastadoMes = await gastoMesEstricto(usoPath, ahora).catch(() => Number.POSITIVE_INFINITY)
  return { gastadoMes, presupuestoUsd }
}
