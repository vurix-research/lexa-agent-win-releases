/**
 * Grabación de llamadas en dos pistas (Windows): micrófono = "Yo", audio del sistema = "Otra persona".
 * Puerto de la parte de pistas de flow_lexa.grabador/transcribir. Puro: sin Electron ni DOM.
 */
import { marcaTiempo } from './util.js'
import type { Segmento } from './transcribir.js'

export type EtiquetasHablante = { yo: string; otra: string }

/** Nombres de pista para el idioma activo (es: Yo / Otra persona; en: Me / Other person). */
export function etiquetasHablante(t: { LLAM_YO: string; LLAM_OTRA: string }): EtiquetasHablante {
  return { yo: t.LLAM_YO, otra: t.LLAM_OTRA }
}

/**
 * Une los segmentos de las dos pistas en orden de tiempo, con quien habló en cada uno.
 * En empate de tiempo va primero "Yo". Descarta segmentos sin texto y normaliza espacios.
 */
export function combinarPistas(
  yo: Segmento[] | null | undefined,
  otra: Segmento[] | null | undefined,
  etiquetas: EtiquetasHablante,
): Segmento[] {
  const marcados: Array<{ seg: Segmento; orden: number }> = []
  const añadir = (lista: Segmento[] | null | undefined, quien: string, orden: number) => {
    for (const s of lista ?? []) {
      const texto = String(s.texto ?? '').split(/\s+/).filter(Boolean).join(' ')
      if (!texto) continue
      const t = Number.isFinite(Number(s.t)) ? Math.max(0, Number(s.t)) : 0
      marcados.push({ seg: { t, marca: marcaTiempo(t), quien, texto }, orden })
    }
  }
  añadir(yo, etiquetas.yo, 0)
  añadir(otra, etiquetas.otra, 1)
  marcados.sort((a, b) => a.seg.t - b.seg.t || a.orden - b.orden)
  return marcados.map((m) => m.seg)
}
