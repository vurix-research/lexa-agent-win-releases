/**
 * Clic por voz (puerto de voice/bin/voz-ojos, Linux 1.7.3): "hacé clic en Descargar".
 * Puro: interpreta la frase y elige el botón entre los que encontró la automatización de
 * Windows (UI Automation). Si lo encontrado no es lo pedido, o el botón puede enviar, pagar o
 * borrar, se pide confirmación antes de tocar.
 */

export type Candidato = { nombre: string; tipo: string; x: number; y: number }

export type ElegidoBoton = { candidato: Candidato; exacto: boolean }

/** Palabras que, en el botón o en lo pedido, siempre piden confirmación (como voz-ojos RE_RIESGO). */
const RE_RIESGO =
  /(?:^|\s)(?:envi|mand|send|submit|public|post|pag|pay|compr|buy|checkout|suscrib|subscri|confirm|borr|elimin|delet|remov|descart|discard|vaci|empty|trash|papelera|cancel|desinstal|uninstall)\w*/

export function normalizarTexto(texto: string): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[¿¡?!.,;:"'«»()[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Quita artículos y «botón» del objetivo: «el botón de Descargar» → «descargar». */
export function limpiarObjetivo(q: string): string {
  let s = normalizarTexto(q)
  s = s.replace(/^(?:el|la|los|las|un|una|the)\s+/, '')
  s = s.replace(/^(?:boton|button)\s+(?:de\s+|del\s+|de\s+la\s+|of\s+)?/, '')
  s = s.replace(/\s+(?:boton|button)$/, '')
  s = s.replace(/\s+en\s+(?:la\s+)?pantalla$/, '')
  return s.trim()
}

/** Objetivo del clic si la frase es una orden de clic; null si no lo es. */
export function parsearClic(frase: string): string | null {
  const n = normalizarTexto(frase)
  const m =
    /^(?:hace|hacelo|haz|dale|da|hacer)?\s*(?:un\s+)?(?:clic|click)\s+(?:en|sobre|on|a)\s+(.+)$/.exec(n) ||
    /^(?:click|clic)\s+(?:the\s+)?(.+?)(?:\s+button)?$/.exec(n) ||
    /^(?:toca|apreta|aprieta|presiona|press|tap)\s+(?:el\s+|la\s+|the\s+)?(?:boton\s+(?:de\s+)?|button\s+)?(.+)$/.exec(n)
  if (!m) return null
  const q = limpiarObjetivo(m[1] || '')
  return q || null
}

export function esRiesgoso(texto: string): boolean {
  return RE_RIESGO.test(` ${normalizarTexto(texto)}`)
}

/** Interpreta la salida JSON de la búsqueda de UI Automation (una lista o un objeto suelto). */
export function parsearCandidatos(salida: string): Candidato[] {
  let datos: unknown
  try {
    datos = JSON.parse((salida || '').trim() || '[]')
  } catch {
    return []
  }
  const lista = Array.isArray(datos) ? datos : datos ? [datos] : []
  const out: Candidato[] = []
  for (const item of lista) {
    if (!item || typeof item !== 'object') continue
    const o = item as Record<string, unknown>
    const nombre = typeof o.n === 'string' ? o.n.trim() : ''
    const x = Number(o.x)
    const y = Number(o.y)
    if (!nombre || !Number.isFinite(x) || !Number.isFinite(y)) continue
    out.push({ nombre, tipo: typeof o.t === 'string' ? o.t : '', x: Math.round(x), y: Math.round(y) })
  }
  return out
}

/** Puntaje: 3 = mismo texto, 2 = el nombre contiene el pedido, 1 = tiene todas sus palabras, 0 = no. */
export function puntaje(pedido: string, nombre: string): number {
  const p = normalizarTexto(pedido)
  const n = normalizarTexto(nombre)
  if (!p || !n) return 0
  if (p === n) return 3
  if (n.includes(p)) return 2
  const palabras = p.split(' ')
  return palabras.every((w) => n.split(' ').includes(w)) ? 1 : 0
}

/** Mejor botón para el pedido. null si ninguno se parece. */
export function elegirBoton(pedido: string, candidatos: Candidato[]): ElegidoBoton | null {
  let mejor: Candidato | null = null
  let mejorPuntaje = 0
  for (const c of candidatos) {
    const p = puntaje(pedido, c.nombre)
    if (p > mejorPuntaje) {
      mejor = c
      mejorPuntaje = p
    }
  }
  if (!mejor) return null
  return { candidato: mejor, exacto: mejorPuntaje === 3 }
}

/** ¿Hay que preguntar antes de hacer clic? Sí si no es el mismo texto o si puede enviar, pagar o borrar. */
export function requiereConfirmacion(pedido: string, elegido: ElegidoBoton): boolean {
  return !elegido.exacto || esRiesgoso(pedido) || esRiesgoso(elegido.candidato.nombre)
}
