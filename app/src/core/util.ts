/** Formato y texto compartido. Puerto de flow_lexa.util (sin GTK). */
import { T, IDIOMA_ACTUAL, type Idioma, type Textos } from './textos.js'

/** Separador decimal según el idioma (es: coma, en: punto). */
function sepDecimal(): string {
  return IDIOMA_ACTUAL === 'en' ? '.' : ','
}

export function miles(n: unknown): string {
  const v = Number.parseInt(String(n ?? 0), 10) || 0
  if (IDIOMA_ACTUAL === 'en') return v.toLocaleString('en-US')
  return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

export function truncar(s: unknown, n = 80): string {
  const t = String(s ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ')
  return t.length <= n ? t : t.slice(0, Math.max(0, n - 1)) + '…'
}

export function previewPlano(texto: unknown, n = 72): string {
  const candidatas: Array<[number, string]> = []
  for (const cruda of String(texto ?? '').split(/\r?\n/)) {
    let s = cruda.trim()
    if (!s) continue
    const esTit = /^#{1,6}\s+/.test(s)
    s = s.replace(/^#{1,6}\s*/, '')
    s = s.replace(/\*\*([^*]+)\*\*/g, '$1')
    s = s.replace(/__([^_]+)__/g, '$1')
    s = s.replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, '$1')
    s = s.replace(/`([^`]+)`/g, '$1')
    s = s.replace(/^[-*+]\s+/, '')
    s = s.replace(/^\d+\.\s+/, '')
    s = s.replace(/\s+/g, ' ').replace(/^[ \t\-•]+|[ \t\-•]+$/g, '')
    if (s.length < 6) continue
    candidatas.push([esTit ? 0 : 1, s])
  }
  candidatas.sort((a, b) => b[0] - a[0])
  for (const [, s] of candidatas) {
    for (const parte of s.split(/(?<=[.!?…])\s+/)) {
      const p = parte.replace(/^[ \t\-•]+|[ \t\-•]+$/g, '')
      if (p.length >= 6) return truncar(p, n)
    }
  }
  return ''
}

export function envolverPalabras(
  texto: unknown,
  ancho: unknown,
  maxLineas: unknown = null,
): string {
  const limpio = String(texto ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ')
  if (!limpio) return ''
  let w = Number.parseInt(String(ancho), 10)
  if (!Number.isFinite(w)) w = 0
  if (w <= 0) return limpio
  const lineas: string[] = []
  let actual = ''
  for (const pal of limpio.split(' ')) {
    const cand = actual ? `${actual} ${pal}` : pal
    if (cand.length <= w) {
      actual = cand
      continue
    }
    if (actual) {
      lineas.push(actual)
      actual = pal
    } else {
      lineas.push(pal.slice(0, w))
      actual = pal.slice(w)
    }
  }
  if (actual) lineas.push(actual)
  let tope: number | null = null
  if (maxLineas != null) {
    const t = Number.parseInt(String(maxLineas), 10)
    tope = Number.isFinite(t) ? t : null
  }
  if (tope == null || tope <= 0 || lineas.length <= tope) return lineas.join('\n')
  const keep = lineas.slice(0, tope)
  let last = (keep[keep.length - 1] ?? '').replace(/\s+$/, '')
  if (!last.endsWith('…')) {
    if (last.length >= w) last = last.slice(0, Math.max(0, w - 1)).replace(/\s+$/, '') + '…'
    else last = last + '…'
  }
  keep[keep.length - 1] = last
  return keep.join('\n')
}

export function normalizar(s: unknown): string {
  const base = String(s ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
  return base
    .replace(/[^\w\s]/gu, '')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ')
}

export function formatearFecha(iso: unknown): string {
  const s = String(iso ?? '')
  if (s.length >= 16 && s[4] === '-' && s[7] === '-') {
    return `${s.slice(8, 10)}/${s.slice(5, 7)} ${s.slice(11, 16)}`
  }
  return s ? s.slice(0, 19).replace('T', ' ') : '—'
}

export function formatearHora(iso: unknown): string {
  const s = String(iso ?? '')
  if (s.length >= 16 && (s[10] === 'T' || s[10] === ' ')) return s.slice(11, 16)
  return '—'
}

export function fechaLarga(d: Date, t: Textos = T): string {
  return t.UTIL_FECHA_LARGA.replace('{dia}', diaSemana(d, t)).replace('{n}', String(d.getDate())).replace('{mes}', t.UTIL_MESES[d.getMonth()]!)
}

/** «Viernes» / «Friday». */
export function diaSemana(d: Date, t: Textos = T): string {
  return cap(t.UTIL_DIAS[d.getDay() === 0 ? 6 : d.getDay() - 1]!)
}

/** La hora como se dice en cada idioma: «9:05» en español, «9:05 AM» en inglés. */
export function horaDicha(d: Date, idioma: Idioma): string {
  const m = String(d.getMinutes()).padStart(2, '0')
  const h = d.getHours()
  return idioma === 'en' ? `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}` : `${h}:${m}`
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function saludo(ahora?: Date | null): string {
  const h = (ahora ?? new Date()).getHours()
  if (h >= 5 && h < 12) return T.UTIL_BUENOS_DIAS
  if (h >= 12 && h < 20) return T.UTIL_BUENAS_TARDES
  return T.UTIL_BUENAS_NOCHES
}

export function tiempoAhorrado(minutos: unknown): [string, string] {
  const m = Number.parseInt(String(minutos ?? 0), 10) || 0
  if (m >= 60) {
    const h = m / 60.0
    if (Math.abs(h - Math.round(h)) < 0.05) return [String(Math.round(h)), T.UTIL_HORAS]
    return [h.toFixed(1).replace('.', sepDecimal()), T.UTIL_HORAS]
  }
  return [String(m), T.UTIL_MIN_UNIDAD]
}

export function formatearDuracion(seg: unknown): string {
  let s = Number.parseInt(String(seg ?? 0), 10)
  if (!Number.isFinite(s)) s = 0
  if (s < 0) s = 0
  if (s < 60) return `${s} s`
  let m = Math.floor(s / 60)
  if (m < 120) return `${m} ${T.UTIL_MIN_UNIDAD}`
  const h = Math.floor(m / 60)
  m = m % 60
  if (m === 0) return `${h} h`
  return `${h} h ${m} ${T.UTIL_MIN_UNIDAD}`
}

export function formatearUsd(n: unknown, dec = 4): string {
  let v = Number(n ?? 0)
  if (!Number.isFinite(v)) v = 0
  return v.toFixed(Math.max(0, Math.trunc(dec))).replace('.', sepDecimal())
}

export function formatearBytes(n: unknown): string {
  let v = Number.parseInt(String(n ?? 0), 10)
  if (!Number.isFinite(v)) v = 0
  if (v < 0) v = 0
  if (v < 1024) return `${v} B`
  if (v < 1024 * 1024) {
    const k = v / 1024.0
    if (k < 10) return `${k.toFixed(1).replace('.', sepDecimal())} KB`
    return `${Math.round(k)} KB`
  }
  if (v < 1024 * 1024 * 1024) {
    const m = v / (1024.0 * 1024.0)
    if (m < 10) return `${m.toFixed(1).replace('.', sepDecimal())} MB`
    return `${Math.round(m)} MB`
  }
  const g = v / (1024.0 * 1024.0 * 1024.0)
  return `${g.toFixed(1).replace('.', sepDecimal())} GB`
}

export function marcaTiempo(seg: unknown): string {
  let t = 0
  try {
    t = Math.max(0, Math.trunc(Number(seg)))
  } catch {
    t = 0
  }
  if (!Number.isFinite(t)) t = 0
  const mm = Math.floor(t / 60)
  const ss = t % 60
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
}

export function errorHumano(err: unknown): string {
  const s = String(err ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ')
  const low = s.toLowerCase()
  if (!s) return T.UTIL_NO_PUDE_TERMINAR
  if (low.includes('no space') || low.includes('enospc') || low.includes('espacio')) {
    return T.UTIL_ERR_ESPACIO
  }
  if (low.includes('permission') || low.includes('eacces') || low.includes('erofs')) {
    return T.UTIL_ERR_PERMISOS
  }
  if (
    low.includes('network') ||
    low.includes('timed out') ||
    low.includes('timeout') ||
    low.includes('temporarily')
  ) {
    return T.UTIL_ERR_RED
  }
  if (
    low.includes('key') &&
    (low.includes('anthropic') ||
      low.includes('lexa_anthropic') ||
      low.includes('lexa_ia') ||
      low.includes('api') ||
      low.includes('empty'))
  ) {
    return T.UTIL_ERR_CLAVE_IA
  }
  if (low.includes('unique') || low.includes('exists') || low.includes('duplicate')) {
    return T.UTIL_ERR_DUPLICADO
  }
  if (s.length > 140 || low.includes('traceback') || low.includes('file "')) {
    return T.UTIL_ERR_GENERICO
  }
  return s.slice(0, 140)
}

export function cuandoRelativo(iso: unknown, hoy?: Date | null): string {
  const base = hoy ?? new Date()
  const hoyIso = `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-${String(base.getDate()).padStart(2, '0')}`
  const s = String(iso ?? '')
  if (s.length < 16 || s[4] !== '-' || s[7] !== '-') return s ? s.slice(0, 19) : '—'
  const dIso = s.slice(0, 10)
  const hora = s.slice(11, 16)
  const d = new Date(`${dIso}T12:00:00`)
  const h = new Date(`${hoyIso}T12:00:00`)
  if (Number.isNaN(d.getTime())) return s.slice(0, 16).replace('T', ' ')
  const delta = Math.round((h.getTime() - d.getTime()) / 86_400_000)
  let pref: string
  if (delta === 0) pref = T.PANEL_HOY
  else if (delta === 1) pref = T.UTIL_AYER
  else if (delta > 0 && delta < 7) {
    const wd = d.getDay() === 0 ? 6 : d.getDay() - 1
    pref = cap(T.UTIL_DIAS[wd]!).slice(0, 3)
  } else pref = `${d.getDate()}/${d.getMonth() + 1}`
  return `${pref} · ${hora}`
}

export function grupoDia(iso: unknown, hoy?: Date | null): string {
  const base = hoy ?? new Date()
  const hoyIso = `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-${String(base.getDate()).padStart(2, '0')}`
  const s = String(iso ?? '')
  if (s.length < 10 || s[4] !== '-' || s[7] !== '-') return T.TAREAS_SIN_FECHA
  const dIso = s.slice(0, 10)
  const d = new Date(`${dIso}T12:00:00`)
  const h = new Date(`${hoyIso}T12:00:00`)
  if (Number.isNaN(d.getTime())) return T.TAREAS_SIN_FECHA
  const delta = Math.round((h.getTime() - d.getTime()) / 86_400_000)
  if (delta === 0) return T.PANEL_HOY
  if (delta === 1) return T.UTIL_AYER
  const wd = d.getDay() === 0 ? 6 : d.getDay() - 1
  const mes = T.UTIL_MESES_CORTO[d.getMonth()]!
  return `${cap(T.UTIL_DIAS[wd]!)} ${d.getDate()} ${mes}`
}
