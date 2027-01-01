/** Tipos de intención nivel 0 y resultado de una orden. */

export type Intencion =
  | 'clima'
  | 'hora'
  | 'fecha'
  | 'abrir'
  | 'tarea_crear'
  | 'tarea_listar'
  | 'tarea_completar'
  | 'agenda_crear'
  | 'agenda_listar'
  | 'agenda_mover'
  | 'agenda_borrar'
  | 'agenda_deshacer'
  | 'llm'
  | 'aprendida'
  | 'nota_cerebro'
  | 'nota_buscar'
  | 'clic'
  | 'mirar'
  | 'compu'
  | 'desconocido'

export type IntencionMatch = {
  intent: Intencion
  /** Texto útil para la acción (ciudad, título, query…). */
  q: string
  /** Extra (filtro, app id, etc.). */
  extra: string
  /** true = regla local; false = iría a LLM. */
  local: boolean
}

export type OrdenResultado = {
  intent: Intencion
  local: boolean
  /** Respuesta breve para la píldora. */
  texto: string
  ok: boolean
}
