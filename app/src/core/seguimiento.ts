/**
 * Textos para llevarse de una conversación, armados con lo ya guardado: sin IA y sin mandar nada
 * (puerto de flow_lexa.llamadas.mensaje_seguimiento).
 */
import { T } from './textos.js'

export type Conversacion = {
  resumen: string
  decisiones: string[]
  tareas: Array<{ texto: string; responsable: string; hecha: boolean }>
  transcripcion: Array<{ marca: string; quien?: string; texto: string }> | null
}

const plano = (md: string): string =>
  md.replace(/^#{1,6}\s*/gm, '').replace(/\*\*/g, '').replace(/\n{3,}/g, '\n\n').trim()

const conResponsable = (t: { texto: string; responsable: string }) =>
  `- ${t.texto.trim()}${t.responsable.trim() ? ` (${t.responsable.trim()})` : ''}`

/** Mensaje para mandar después de la llamada. null si no hay resumen, acuerdos ni tareas. */
export function mensajeSeguimiento(titulo: string, c: Conversacion): string | null {
  const resumen = c.transcripcion?.length ? plano(c.resumen) : ''
  const acordado = c.decisiones.map((d) => d.trim()).filter(Boolean)
  const tareas = c.tareas.filter((t) => t.texto.trim() && !t.hecha)
  if (!resumen && !acordado.length && !tareas.length) return null
  const l = [T.SEGUIMIENTO_SALUDO, '', T.SEGUIMIENTO_INTRO.replace('{titulo}', () => titulo)]
  if (resumen) l.push('', resumen)
  if (acordado.length) l.push('', T.SEGUIMIENTO_ACORDADO, ...acordado.map((x) => `- ${x}`))
  if (tareas.length) l.push('', T.SEGUIMIENTO_TAREAS, ...tareas.map(conResponsable))
  l.push('', T.SEGUIMIENTO_CIERRE, '', T.SEGUIMIENTO_FIRMA)
  return l.join('\n')
}

/** La conversación entera, lista para pegar en cualquier IA. */
export function paraMiIa(titulo: string, c: Conversacion): string {
  const l = [titulo]
  if (c.resumen.trim()) l.push('', c.resumen.trim())
  if (c.decisiones.length) l.push('', T.SEGUIMIENTO_ACORDADO, ...c.decisiones.map((x) => `- ${x}`))
  if (c.tareas.length) l.push('', T.SEGUIMIENTO_TAREAS, ...c.tareas.map(conResponsable))
  if (c.transcripcion?.length) l.push('', T.CONV_LO_DICHO, ...c.transcripcion.map((s) => `${s.marca} ${s.quien ? `${s.quien}: ` : ''}${s.texto}`))
  return l.join('\n')
}
