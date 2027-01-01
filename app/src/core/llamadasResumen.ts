/**
 * Resumen de una grabación con Lexa (puerto de flow_lexa.resumen, sin plantillas ni Obsidian).
 * Solo manda TEXTO (transcripción y "Mis notas"), nunca audio. La llamada a la IA se inyecta.
 */
import type { ResumenGuardar } from './llamadas.js'
import { idiomaDeFrase } from './idioma.js'
import { textosDe } from './textos.js'

export const UMBRAL_LARGO = 60000
export const CHARS_PARTE = 12000

export const SYSTEM_RESUMEN =
  'Sos el notetaker de Lexa. Recibís notas del usuario y/o la transcripción de una llamada o clase ' +
  '(puede mezclar español y inglés). Si hay NOTAS DEL USUARIO, ellas mandan la estructura: respetalas, ' +
  'ampliálas y ordenálas; la transcripción completa los detalles. ' +
  'Devolvé SOLO un JSON con las claves: tipo ("clase" o "llamada"), titulo (string corto), ' +
  'resumen (markdown simple con ## encabezados, viñetas y **negrita** donde ayude), ' +
  'decisiones (array de strings), tareas (array de objetos {texto, responsable}). ' +
  'En cada tarea, responsable es "Yo" si le toca a quien grabó, "Otra persona" si le toca a alguien del ' +
  'otro lado, un nombre propio si se dijo, o "" si no se sabe. ' +
  'Escribí todo (título, resumen, decisiones y tareas) en el mismo idioma de lo que se habló, ' +
  'aunque estas instrucciones estén en español. Sin texto fuera del JSON.'

export const SYSTEM_PARTE =
  'Resumí en viñetas cortas los puntos importantes de este fragmento de una llamada o clase. ' +
  'Incluí acuerdos, plazos, datos y tareas. Solo viñetas, sin introducción. ' +
  'Escribí en el mismo idioma del fragmento.'

/** Parte un texto largo en pedazos de hasta `max` caracteres, cortando por líneas. */
export function partirTexto(texto: string, max = CHARS_PARTE): string[] {
  const lineas = String(texto || '').split('\n')
  const partes: string[] = []
  let actual = ''
  for (const linea of lineas) {
    const pieza = linea.length > max ? linea.slice(0, max) : linea
    if (actual && actual.length + pieza.length + 1 > max) {
      partes.push(actual)
      actual = ''
    }
    actual = actual ? `${actual}\n${pieza}` : pieza
  }
  if (actual) partes.push(actual)
  return partes
}

function listaTexto(v: unknown): string[] {
  const arr = Array.isArray(v) ? v : typeof v === 'string' ? [v] : []
  return arr
    .map((x) => (x && typeof x === 'object' ? String((x as Record<string, unknown>).texto ?? '') : String(x ?? '')).trim())
    .filter(Boolean)
}

/** Lee el JSON del modelo, tolerando cercas de código y texto alrededor. null si no sirve. */
export function parsearResumen(texto: string): ResumenGuardar | null {
  const s = String(texto || '').trim()
  const ini = s.indexOf('{')
  const fin = s.lastIndexOf('}')
  if (ini < 0 || fin <= ini) return null
  let d: unknown
  try {
    d = JSON.parse(s.slice(ini, fin + 1))
  } catch {
    return null
  }
  if (!d || typeof d !== 'object') return null
  const o = d as Record<string, unknown>
  const tipoBruto = String(o.tipo ?? o.type ?? '').toLowerCase()
  const tipo = tipoBruto.startsWith('clase') ? 'clase' : tipoBruto.startsWith('llamada') ? 'llamada' : ''
  const tareas = (Array.isArray(o.tareas) ? o.tareas : [])
    .map((t) => {
      if (t && typeof t === 'object') {
        const r = t as Record<string, unknown>
        return { texto: String(r.texto ?? r.text ?? '').trim(), responsable: String(r.responsable ?? '').trim() }
      }
      return { texto: String(t ?? '').trim(), responsable: '' }
    })
    .filter((t) => t.texto)
  const resumen = String(o.resumen ?? o.summary ?? '').trim()
  return {
    tipo,
    titulo: String(o.titulo ?? o.title ?? '').trim() || textosDe(idiomaDeFrase(resumen, 'es')).GRABACION_SIN_TITULO,
    resumen,
    decisiones: listaTexto(o.decisiones ?? o.decisions),
    tareas,
  }
}

export type ResumirOpts = {
  transcripcion: string
  misNotas?: string
  /** Llamada a la IA: recibe sistema y usuario, devuelve el texto del modelo. */
  consultar: (system: string, user: string) => Promise<string>
}

function armarUsuario(transcripcion: string, misNotas: string): string {
  const partes: string[] = []
  if (misNotas.trim()) partes.push(`NOTAS DEL USUARIO:\n${misNotas.trim()}`)
  partes.push(`TRANSCRIPCIÓN:\n${transcripcion}`)
  return partes.join('\n\n')
}

/** Resumen completo. Texto largo: primero viñetas por parte (map) y después el JSON final (reduce). */
export async function resumirTranscripcion(opts: ResumirOpts): Promise<ResumenGuardar | null> {
  const transcripcion = String(opts.transcripcion || '').trim()
  const misNotas = String(opts.misNotas || '')
  if (!transcripcion && !misNotas.trim()) return null
  let base = transcripcion
  if (transcripcion.length > UMBRAL_LARGO) {
    const vinietas: string[] = []
    for (const parte of partirTexto(transcripcion)) {
      vinietas.push(await opts.consultar(SYSTEM_PARTE, parte))
    }
    base = vinietas.join('\n')
  }
  const texto = await opts.consultar(SYSTEM_RESUMEN, armarUsuario(base, misNotas))
  return parsearResumen(texto)
}
