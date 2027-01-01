/**
 * Clasificación opcional de notas con IA (igual que `flow-lexa nota --ia`): propone título,
 * etiquetas y carpeta. Pura: la llamada a la IA entra por parámetro, así los tests no tocan red.
 * Lo llama el main con el presupuesto mensual ya verificado. Off por defecto (pref cerebroIa).
 */
import { CARPETAS_DESTINO, carpetaValida, parecesSecreto, truncarTitulo } from './obsidian.js'

export const PROMPT_NOTA_IA =
  'Clasificá esta nota corta (español argentino). Devolvé SOLO un JSON con: ' +
  'titulo (string corto, sin fecha), etiquetas (array de 1 a 3 palabras), ' +
  'carpeta (Inbox, Proyectos, Ideas o Automatizaciones). El título y las etiquetas, en el idioma de la nota. Sin markdown.'

export type PropuestaNota = {
  titulo: string
  etiquetas: string[]
  carpeta: (typeof CARPETAS_DESTINO)[number]
}

/** Respuesta de la IA → propuesta. Tolera bloques ```json. Null si no trae título. */
export function parsearPropuesta(bruto: string): PropuestaNota | null {
  let s = (bruto || '').trim()
  if (s.startsWith('```')) {
    s = s.replace(/^`+|`+$/g, '').trim()
    if (/^json/i.test(s)) s = s.slice(4).trim()
  }
  let d: unknown
  try {
    d = JSON.parse(s)
  } catch {
    return null
  }
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null
  const o = d as Record<string, unknown>
  const titulo = String(o.titulo ?? o.title ?? '').trim()
  if (!titulo) return null
  let tags: unknown = o.etiquetas ?? o.tags ?? []
  if (typeof tags === 'string') tags = tags.split(',')
  const etiquetas = Array.isArray(tags)
    ? tags
        .map((t) => String(t).trim().replace(/^#+/, ''))
        .filter(Boolean)
        .slice(0, 3)
    : []
  return {
    titulo: truncarTitulo(titulo, 60),
    etiquetas,
    carpeta: carpetaValida(o.carpeta ?? o.folder ?? 'Inbox'),
  }
}

/** Resultado de la llamada a la IA: texto, o el motivo por el que no hubo respuesta. */
export type RespuestaIa = { texto: string } | { error: 'tope' | 'otro' }
export type LlamarIa = (sistema: string, usuario: string) => Promise<RespuestaIa>

export type ResultadoOrdenarIa =
  | { ok: true; propuesta: PropuestaNota }
  | { ok: false; motivo: 'vacia' | 'secreto' | 'tope' | 'error' }

/**
 * Pide la propuesta una sola vez. No guarda nada. Si la IA no devuelve un JSON usable no
 * inventa título: devuelve error y el usuario guarda sin IA.
 */
export async function ordenarNotaIa(texto: string, llamar: LlamarIa): Promise<ResultadoOrdenarIa> {
  const raw = (texto || '').trim()
  if (!raw) return { ok: false, motivo: 'vacia' }
  if (parecesSecreto(raw)) return { ok: false, motivo: 'secreto' }
  const r = await llamar(PROMPT_NOTA_IA, raw)
  if ('error' in r) return { ok: false, motivo: r.error === 'tope' ? 'tope' : 'error' }
  const propuesta = parsearPropuesta(r.texto)
  if (!propuesta) return { ok: false, motivo: 'error' }
  return { ok: true, propuesta }
}
