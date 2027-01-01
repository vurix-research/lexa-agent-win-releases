/**
 * Exportar tareas con vencimiento a .ics (puerto de flow_lexa.cli.exportar_ics).
 * Cada tarea sale como VTODO y como VEVENT (para calendarios que no leen VTODO).
 */

export type TareaExportable = {
  id: number
  texto: string
  hecha: boolean
  vencimiento: string | null
  responsable?: string
}

export function escaparIcs(s: string): string {
  return String(s ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

/** Sello UTC AAAAMMDDTHHMMSSZ. */
export function selloIcs(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}T${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`
}

/**
 * Vencimiento → fecha o fecha-hora sin zona (como Linux).
 * Acepta "AAAA-MM-DD" (día completo) o "AAAA-MM-DD[T ]HH:MM[:SS]". Otra cosa → null.
 */
export function cuandoIcs(iso: string | null): { valor: string; todo: boolean; inicio: Date } | null {
  const s = String(iso ?? '').trim()
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(s)
  if (!m) return null
  const [, y, mo, d, hh, mi, ss] = m
  const base = `${y}${mo}${d}`
  const inicio = new Date(Number(y), Number(mo) - 1, Number(d), Number(hh ?? 0), Number(mi ?? 0), Number(ss ?? 0))
  if (hh == null) return { valor: base, todo: true, inicio }
  return { valor: `${base}T${hh}${mi}${ss ?? '00'}`, todo: false, inicio }
}

function sumarDia(f: Date): string {
  const d = new Date(f.getFullYear(), f.getMonth(), f.getDate() + 1)
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
}

function sumarHora(f: Date): string {
  const d = new Date(f.getTime() + 3600_000)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}T${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

/** Pliega líneas de más de 75 octetos (RFC 5545): continúan con un espacio. */
function plegar(linea: string): string {
  const bytes = Buffer.from(linea, 'utf8')
  if (bytes.length <= 75) return linea
  const partes: string[] = []
  let resto = linea
  let primera = true
  while (Buffer.byteLength(resto, 'utf8') > (primera ? 75 : 74)) {
    let corte = resto.length
    while (Buffer.byteLength(resto.slice(0, corte), 'utf8') > (primera ? 75 : 74)) corte--
    partes.push(resto.slice(0, corte))
    resto = resto.slice(corte)
    primera = false
  }
  partes.push(resto)
  return partes.join('\r\n ')
}

export function tareasAIcs(tareas: TareaExportable[], ahora: Date = new Date()): string {
  const sello = selloIcs(ahora)
  const lineas: string[] = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lexa//Lexa Win//ES', 'CALSCALE:GREGORIAN']
  for (const t of tareas) {
    if (!t.vencimiento) continue
    const c = cuandoIcs(t.vencimiento)
    if (!c) continue
    const uid = `lexa-win-${t.id}@localhost`
    const resumen = escaparIcs(t.texto || 'Tarea')
    const estado = t.hecha ? 'COMPLETED' : 'NEEDS-ACTION'
    lineas.push('BEGIN:VTODO', `UID:${uid}`, `DTSTAMP:${sello}`, `SUMMARY:${resumen}`, `STATUS:${estado}`)
    lineas.push(c.todo ? `DUE;VALUE=DATE:${c.valor}` : `DUE:${c.valor}`)
    if (t.responsable) lineas.push(`DESCRIPTION:${escaparIcs(t.responsable)}`)
    lineas.push('END:VTODO')
    lineas.push('BEGIN:VEVENT', `UID:${uid}-event`, `DTSTAMP:${sello}`, `SUMMARY:${resumen}`)
    if (c.todo) {
      lineas.push(`DTSTART;VALUE=DATE:${c.valor}`, `DTEND;VALUE=DATE:${sumarDia(c.inicio)}`)
    } else {
      lineas.push(`DTSTART:${c.valor}`, `DTEND:${sumarHora(c.inicio)}`)
    }
    lineas.push('END:VEVENT')
  }
  lineas.push('END:VCALENDAR')
  return lineas.map(plegar).join('\r\n') + '\r\n'
}
