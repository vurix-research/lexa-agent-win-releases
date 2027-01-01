/**
 * Pila de «Deshacer» de la Agenda. Cada entrada es un lote aplicado de una vez: un Ordenar
 * entero, una orden de voz (mover, borrar, agendar) o un cambio desde el panel. Deshacer
 * revierte el último lote en Google y en la caché local. Vive en memoria: se pierde al cerrar.
 */

export type LoteDeshacer = {
  /** Texto corto para la UI o la voz («Ordenar», «Borré la reunión»). */
  descripcion: string
  revertir: () => Promise<void>
}

export type PilaDeshacer = {
  agregar(lote: LoteDeshacer): void
  /** Revierte el último lote y devuelve su descripción; null si no hay nada. Si falla, el lote queda. */
  deshacer(): Promise<string | null>
  vacia(): boolean
  tamano(): number
}

export function crearPilaDeshacer(max = 20): PilaDeshacer {
  const pila: LoteDeshacer[] = []
  return {
    agregar(lote) {
      pila.push(lote)
      if (pila.length > max) pila.shift()
    },
    async deshacer() {
      const lote = pila[pila.length - 1]
      if (!lote) return null
      await lote.revertir()
      pila.pop()
      return lote.descripcion
    },
    vacia: () => pila.length === 0,
    tamano: () => pila.length,
  }
}

/** Pila compartida de la app (Google y voz usan la misma). */
export const pilaDeshacer: PilaDeshacer = crearPilaDeshacer()
