/**
 * Ganchos para la prueba E2E de Windows. Solo se instalan con LEXA_E2E_HOOKS=1 (ver core/e2e.ts).
 * Exponen en globalThis.__lexaE2E lo que Playwright no puede alcanzar desde fuera:
 * la detección de ventana activa real (ventanaActiva.ts), la lectura descifrada de claves
 * (claves.ts) y si la bandeja existe.
 */
import { e2eActivo } from '../core/e2e.js'
import { ventanaDelDictado } from './ventanaActiva.js'
import { leerClaves, type Claves } from './claves.js'

export type GanchosE2E = {
  ventanaActiva: () => Promise<{ clase: string; titulo: string }>
  leerClaves: () => Promise<Claves>
  tieneBandeja: () => boolean
}

export function instalarGanchosE2E(opts: { tieneBandeja: () => boolean }): void {
  if (!e2eActivo()) return
  const ganchos: GanchosE2E = {
    ventanaActiva: () => ventanaDelDictado(),
    leerClaves,
    tieneBandeja: opts.tieneBandeja,
  }
  ;(globalThis as unknown as { __lexaE2E?: GanchosE2E }).__lexaE2E = ganchos
}
