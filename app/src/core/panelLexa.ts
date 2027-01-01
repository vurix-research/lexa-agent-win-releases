/**
 * KPIs y gráficos de la sección Lexa a partir de ordenes.jsonl.
 * Puerto de flow_lexa.lexa (kpis, mapa_calor, top_pedidos, etc.).
 */
import { promises as fs } from 'node:fs'
import { T } from './textos.js'

export type TipoOrden = 'OK' | 'OK-IA' | 'OK-APR' | 'OK-CHARLA' | 'NOMATCH' | 'CHARLA'

export type OrdenLog = {
  fecha: string
  frase: string
  tipo: TipoOrden
  intent?: string
  dato?: string
  sensible?: boolean
}

const OK: TipoOrden[] = ['OK', 'OK-IA', 'OK-APR', 'OK-CHARLA']
const LOCAL: TipoOrden[] = ['OK', 'OK-APR']
const IA: TipoOrden[] = ['OK-IA']

export const ordenHecha = (o: OrdenLog): boolean => OK.includes(o.tipo)

function isoDia(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** Mapea el log de Windows ({ok, local, intent}) al tipo Linux. */
export function tipoDesdeRegistro(d: Record<string, unknown>): TipoOrden {
  if (typeof d.tipo === 'string' && d.tipo) {
    const t = String(d.tipo).split(/\s|\(/)[0] as TipoOrden
    if (OK.includes(t) || t === 'NOMATCH' || t === 'CHARLA') return t
  }
  const ok = Boolean(d.ok)
  const local = Boolean(d.local)
  const intent = String(d.intent || '')
  if (!ok) return 'NOMATCH'
  if (intent === 'llm' || intent === 'IA') return 'OK-IA'
  if (local) return 'OK'
  return 'OK'
}

export async function leerOrdenes(path: string): Promise<OrdenLog[]> {
  try {
    const texto = await fs.readFile(path, 'utf8')
    const out: OrdenLog[] = []
    for (const line of texto.split(/\r?\n/)) {
      const s = line.trim()
      if (!s) continue
      try {
        const d = JSON.parse(s) as Record<string, unknown>
        const fecha = String(d.fecha || d.ts || '')
        if (!fecha) continue
        const row: OrdenLog = {
          fecha,
          frase: String(d.frase || d.texto || ''),
          tipo: tipoDesdeRegistro(d),
          sensible: Boolean(d.sensible),
        }
        if (d.intent != null) row.intent = String(d.intent)
        if (d.dato != null) row.dato = String(d.dato)
        out.push(row)
      } catch {
        /* skip */
      }
    }
    return out
  } catch {
    return []
  }
}

function pctGrupo(grupo: OrdenLog[]): { ok: number; local: number; ia: number } {
  if (!grupo.length) return { ok: 0, local: 0, ia: 0 }
  const n = grupo.length
  const ok = grupo.filter((o) => OK.includes(o.tipo)).length
  const local = grupo.filter((o) => LOCAL.includes(o.tipo)).length
  const ia = grupo.filter((o) => IA.includes(o.tipo)).length
  return {
    ok: Math.round((100 * ok) / n),
    local: Math.round((100 * local) / n),
    ia: Math.round((100 * ia) / n),
  }
}

function humanizar(frase: string): string {
  const s = frase.trim()
  if (!s) return s
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export type PanelLexaData = {
  estado: {
    clave: 'activo' | 'inactivo' | 'escuchando'
    texto: string
    dictado_txt: string
    mic_txt: string
    charla_txt: string
  }
  kpis: {
    hoy: number
    mes: number
    resueltas_mes: number
    local_mes: number
    vs_ayer: number
    serie_7: number[]
    hora_pico: number | null
    horas: number[]
  }
  noEntendidas: Array<{ frase: string; n: number }>
  topPedidos: Array<{ frase: string; n: number }>
  heatmap: number[][]
  aciertoSemanas: Array<{ lunes: string; pct: number; n: number }>
  resolucion: { local: number; ia: number; charla: number; fallo: number }
  ultimas: Array<{ fecha: string; frase: string; tipo: TipoOrden }>
}

export function calcularPanelLexa(ordenes: OrdenLog[], hoy = new Date()): PanelLexaData {
  const hoyIso = isoDia(hoy)
  const mes = hoyIso.slice(0, 7)
  const hoyL = ordenes.filter((o) => o.fecha.startsWith(hoyIso))
  const mesL = ordenes.filter((o) => o.fecha.startsWith(mes))
  const resM = pctGrupo(mesL)

  const serie7: number[] = []
  for (let i = 6; i >= 0; i--) {
    const d = new Date(hoy)
    d.setDate(d.getDate() - i)
    const iso = isoDia(d)
    serie7.push(ordenes.filter((o) => o.fecha.startsWith(iso)).length)
  }
  const ayerN = serie7.length >= 2 ? serie7[serie7.length - 2]! : 0
  const vsAyer = hoyL.length - ayerN

  const horas = Array.from({ length: 24 }, () => 0)
  for (const o of mesL) {
    const f = o.fecha
    if (f.length >= 13 && /^\d{2}$/.test(f.slice(11, 13))) {
      horas[Number(f.slice(11, 13)) % 24]!++
    }
  }
  const maxH = Math.max(...horas)
  const horaPico = maxH > 0 ? horas.indexOf(maxH) : null

  // no entendidas
  const cuentaNo = new Map<string, { n: number; frase: string }>()
  for (const o of mesL) {
    if (o.tipo !== 'NOMATCH' || o.sensible) continue
    const frase = o.frase.replace(/\s+/g, ' ').trim()
    const clave = frase.toLowerCase().replace(/[^\w\s]/g, '').trim()
    if (clave.length < 3 || frase.startsWith('[') || frase.toLowerCase().startsWith('error')) continue
    const cur = cuentaNo.get(clave)
    if (cur) cur.n++
    else cuentaNo.set(clave, { n: 1, frase })
  }
  const noEntendidas = [...cuentaNo.values()]
    .sort((a, b) => b.n - a.n)
    .slice(0, 3)

  // top pedidos
  const cuentaTop = new Map<string, number>()
  for (const o of mesL) {
    if (!OK.includes(o.tipo) || o.sensible) continue
    const clave = (o.dato || o.frase || '').toLowerCase().replace(/\s+/g, ' ').trim()
    if (!clave) continue
    for (const parte of clave.split(/\s*,\s*|\s+y\s+|\s+después\s+/)) {
      const p = parte.trim()
      if (p) cuentaTop.set(p, (cuentaTop.get(p) || 0) + 1)
    }
  }
  const topPedidos = [...cuentaTop.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([frase, n]) => ({ frase: humanizar(frase), n }))

  // heatmap 7×24 últimas 4 semanas
  const desde = new Date(hoy)
  desde.setDate(desde.getDate() - (7 * 4 - 1))
  const heatmap = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0))
  for (const o of ordenes) {
    const f = o.fecha
    if (f.length < 13 || !/^\d{2}$/.test(f.slice(11, 13))) continue
    const d = new Date(`${f.slice(0, 10)}T12:00:00`)
    if (Number.isNaN(d.getTime())) continue
    if (d < desde || d > hoy) continue
    const wd = (d.getDay() + 6) % 7 // lun=0
    heatmap[wd]![Number(f.slice(11, 13)) % 24]!++
  }

  // acierto por semana
  const lunes0 = new Date(hoy)
  lunes0.setDate(lunes0.getDate() - ((lunes0.getDay() + 6) % 7))
  const grupos = new Map<string, { ok: number; tot: number }>()
  for (const o of ordenes) {
    const f = o.fecha.slice(0, 10)
    if (f.length < 10) continue
    const d = new Date(`${f}T12:00:00`)
    if (Number.isNaN(d.getTime())) continue
    const lun = new Date(d)
    lun.setDate(lun.getDate() - ((lun.getDay() + 6) % 7))
    if (lun > lunes0) continue
    const dias = (lunes0.getTime() - lun.getTime()) / 86400000
    if (dias >= 7 * 8) continue
    const key = isoDia(lun)
    const g = grupos.get(key) || { ok: 0, tot: 0 }
    g.tot++
    if (OK.includes(o.tipo)) g.ok++
    grupos.set(key, g)
  }
  const aciertoSemanas = [...grupos.entries()]
    .filter(([, g]) => g.tot >= 5)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([lunes, g]) => ({
      lunes,
      pct: Math.round((100 * g.ok) / g.tot),
      n: g.tot,
    }))

  const resolucion = { local: 0, ia: 0, charla: 0, fallo: 0 }
  for (const o of mesL) {
    if (IA.includes(o.tipo)) resolucion.ia++
    else if (LOCAL.includes(o.tipo)) resolucion.local++
    else if (o.tipo === 'OK-CHARLA' || o.tipo === 'CHARLA') resolucion.charla++
    else resolucion.fallo++
  }

  const ultimas = [...ordenes]
    .sort((a, b) => b.fecha.localeCompare(a.fecha))
    .slice(0, 12)
    .map((o) => ({ fecha: o.fecha, frase: o.frase, tipo: o.tipo }))

  return {
    estado: {
      clave: 'activo',
      texto: T.LEXA_LISTA,
      dictado_txt: T.LEXA_TECLA_DICTADO,
      mic_txt: T.LEXA_MIC_LISTO,
      charla_txt: T.LEXA_APAGADO,
    },
    kpis: {
      hoy: hoyL.length,
      mes: mesL.length,
      resueltas_mes: resM.ok,
      local_mes: resM.local,
      vs_ayer: vsAyer,
      serie_7: serie7,
      hora_pico: horaPico,
      horas,
    },
    noEntendidas,
    topPedidos,
    heatmap,
    aciertoSemanas,
    resolucion,
    ultimas,
  }
}

export async function panelLexaDesdePath(path: string, hoy = new Date()): Promise<PanelLexaData> {
  const ordenes = await leerOrdenes(path)
  return calcularPanelLexa(ordenes, hoy)
}
