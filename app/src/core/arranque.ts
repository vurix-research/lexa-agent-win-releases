/** Primer arranque guiado (puerto de flow_lexa.arranque, pasos de Windows). Lógica pura. */

/** Pasos del recorrido, en orden: micrófono, claves, F12 y Ctrl derecho. */
export const PASOS_ARRANQUE = ['microfono', 'claves', 'teclas'] as const
export type PasoArranque = (typeof PASOS_ARRANQUE)[number]

/** Paso visible, acotado a [0, total - 1]. */
export function pasoAcotado(paso: number, total = PASOS_ARRANQUE.length): number {
  if (!Number.isFinite(paso)) return 0
  return Math.max(0, Math.min(Math.trunc(paso), total - 1))
}

export function esUltimoPaso(paso: number, total = PASOS_ARRANQUE.length): boolean {
  return pasoAcotado(paso, total) === total - 1
}
