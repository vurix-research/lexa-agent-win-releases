/** Lógica pura de las actualizaciones: versiones y textos. Sin Electron, testeable. */
import type { ActualizacionEstado } from '../shared/ipc'

export const INTERVALO_COMPROBAR_MS = 6 * 60 * 60 * 1000
export const PRIMERA_COMPROBACION_MS = 20 * 1000

export const ACT_BANNER = 'Hay una versión nueva de Lexa'
export const ACT_BANNER_BOTON = 'Reiniciar para actualizar'
export const ACT_BUSCAR = 'Buscar actualizaciones'
export const ACT_REINICIAR = 'Reiniciar para actualizar'
export const ACT_SIN_CONEXION = 'No pude comprobarlo ahora. Probá más tarde.'

export function estadoInicial(version: string, empacada: boolean): ActualizacionEstado {
  return {
    estado: empacada ? 'reposo' : 'desarrollo',
    version,
    nueva: '',
    progreso: 0,
  }
}

/** Compara x.y.z (ignora sufijos tipo -beta). Devuelve -1, 0 o 1. */
export function compararVersiones(a: string, b: string): number {
  const partes = (v: string): number[] => {
    const n = (v.trim().replace(/^v/i, '').split('-')[0] ?? '').split('.')
    return [0, 1, 2].map((i) => {
      const x = parseInt(n[i] ?? '0', 10)
      return Number.isFinite(x) ? x : 0
    })
  }
  const pa = partes(a)
  const pb = partes(b)
  for (let i = 0; i < 3; i++) {
    const x = pa[i] ?? 0
    const y = pb[i] ?? 0
    if (x !== y) return x < y ? -1 : 1
  }
  return 0
}

/** True si la versión candidata es más nueva que la instalada. */
export function hayVersionNueva(instalada: string, candidata: string): boolean {
  if (!candidata) return false
  return compararVersiones(candidata, instalada) > 0
}

/** Texto de la fila de Ajustes › General (versión + estado). */
export function textoActualizacion(e: ActualizacionEstado): string {
  switch (e.estado) {
    case 'desarrollo':
      return `Versión ${e.version}. Esta copia de Lexa se actualiza a mano.`
    case 'buscando':
      return `Versión ${e.version}. Buscando…`
    case 'bajando':
      return `Versión ${e.version}. Bajando ${e.nueva}… ${Math.max(0, Math.min(100, e.progreso))}%`
    case 'lista':
      return `Versión ${e.version}. Lista la ${e.nueva}: reiniciá Lexa para usarla.`
    case 'al_dia':
      return `Versión ${e.version}. Lexa está al día.`
    case 'sin_conexion':
      return `Versión ${e.version}. ${ACT_SIN_CONEXION}`
    case 'reposo':
    default:
      return `Versión ${e.version}. Lexa mira si hay novedades cada 6 horas.`
  }
}

/** Se puede pedir una búsqueda nueva salvo que ya haya una en curso o una lista para instalar. */
export function puedeBuscar(e: ActualizacionEstado): boolean {
  return e.estado !== 'buscando' && e.estado !== 'bajando' && e.estado !== 'lista' && e.estado !== 'desarrollo'
}
