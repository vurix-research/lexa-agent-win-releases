/**
 * Máquina de estados de la grabación de llamadas/clases (Windows). Pura: la renderer le pasa eventos
 * y pinta según la fase. El aviso de consentimiento va antes de la primera grabación de la sesión.
 */
export type FaseGrabacion = 'inactiva' | 'consentimiento' | 'pidiendo' | 'grabando' | 'guardando'

export type EstadoGrabacion = {
  fase: FaseGrabacion
  /** El usuario ya aceptó el aviso de consentimiento en esta sesión de la app. */
  consentido: boolean
  /** Hay pista de sistema (la otra persona). Si no, solo micrófono. */
  conSistema: boolean
  /** Momento de inicio (ms desde epoch) para el tiempo transcurrido. */
  inicioMs: number | null
}

export type EventoGrabacion =
  | { tipo: 'pedir' }
  | { tipo: 'aceptarConsentimiento' }
  | { tipo: 'cancelarConsentimiento' }
  | { tipo: 'iniciada'; conSistema: boolean; ahoraMs: number }
  | { tipo: 'fallo' }
  | { tipo: 'detener' }
  | { tipo: 'guardada' }
  | { tipo: 'errorGuardar' }

/** Atajo global (Electron accelerator) para empezar o parar una llamada. Linux no tiene uno: va por la paleta y `flow-lexa grabar`. */
export const ATAJO_GRABAR_LLAMADA = 'Ctrl+Alt+R'

export function estadoInicial(consentido = false): EstadoGrabacion {
  return { fase: 'inactiva', consentido, conSistema: false, inicioMs: null }
}

/** Siguiente estado. Los eventos que no aplican a la fase actual no cambian nada. */
export function transicionGrabacion(s: EstadoGrabacion, ev: EventoGrabacion): EstadoGrabacion {
  switch (ev.tipo) {
    case 'pedir':
      if (s.fase !== 'inactiva') return s
      return s.consentido ? { ...s, fase: 'pidiendo' } : { ...s, fase: 'consentimiento' }
    case 'aceptarConsentimiento':
      if (s.fase !== 'consentimiento') return s
      return { ...s, fase: 'pidiendo', consentido: true }
    case 'cancelarConsentimiento':
      if (s.fase !== 'consentimiento') return s
      return { ...s, fase: 'inactiva' }
    case 'iniciada':
      if (s.fase !== 'pidiendo') return s
      return { ...s, fase: 'grabando', conSistema: ev.conSistema, inicioMs: ev.ahoraMs }
    case 'fallo':
      if (s.fase !== 'pidiendo') return s
      return { ...s, fase: 'inactiva', conSistema: false, inicioMs: null }
    case 'detener':
      if (s.fase !== 'grabando') return s
      return { ...s, fase: 'guardando' }
    case 'guardada':
    case 'errorGuardar':
      if (s.fase !== 'guardando') return s
      return { ...s, fase: 'inactiva', inicioMs: null }
  }
}

/** Segundos transcurridos desde el inicio (0 si no está grabando). */
export function segundosGrabados(s: EstadoGrabacion, ahoraMs: number): number {
  if (s.fase !== 'grabando' || s.inicioMs == null) return 0
  return Math.max(0, Math.floor((ahoraMs - s.inicioMs) / 1000))
}
