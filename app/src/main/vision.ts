/**
 * Mirar la pantalla en Windows: una captura del monitor donde está el cursor (desktopCapturer),
 * a la IA de visión elegida y la respuesta se dice en voz alta y se muestra en la píldora.
 * La captura vive solo en memoria durante la consulta: no se escribe en disco y se descarta
 * al tener la respuesta. Respeta el presupuesto mensual antes de capturar.
 */
import { desktopCapturer, nativeImage, screen } from 'electron'
import {
  consultar,
  iaLista,
  iaOpciones,
  permitir,
  type ConfigIA,
  type ConsultarResultado,
} from '../core/llm.js'
import { gastoParaIa } from '../core/gasto.js'
import { armarMensajeVision, hayPrivada, SYSTEM_VISION, tamanoCaptura } from '../core/vision.js'
import { TA } from '../core/textosAsistente.js'
import type { Idioma } from '../core/textos.js'

/** JPEG en base64 de la pantalla donde está el cursor. null si no se pudo. */
export async function capturarPantallaActiva(): Promise<string | null> {
  try {
    const punto = screen.getCursorScreenPoint()
    const monitor = screen.getDisplayNearestPoint(punto)
    const tam = tamanoCaptura(monitor.size.width, monitor.size.height)
    const fuentes = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: tam })
    const fuente = fuentes.find((f) => f.display_id === String(monitor.id)) ?? fuentes[0]
    if (!fuente || fuente.thumbnail.isEmpty()) return null
    return fuente.thumbnail.toJPEG(80).toString('base64')
  } catch {
    return null
  }
}

/** Miniatura de la tarjeta: JPEG base64 de 360 px de ancho. Solo se guarda en RAM. */
export function miniaturaDe(capturaJpegB64: string): string | undefined {
  try {
    const img = nativeImage.createFromBuffer(Buffer.from(capturaJpegB64, 'base64'))
    if (img.isEmpty()) return undefined
    return img.resize({ width: 360 }).toJPEG(70).toString('base64')
  } catch {
    return undefined
  }
}

/** Títulos de las ventanas abiertas, para no mirar si hay una privada. null si no se pudo saber. */
export async function titulosDeVentanas(): Promise<string[] | null> {
  try {
    const f = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } })
    return f.map((v) => v.name)
  } catch {
    return null
  }
}

export type MirarDeps = {
  cfg: ConfigIA
  usoPath: string
  /** Títulos de las ventanas abiertas (en la app, titulosDeVentanas). */
  ventanas?: () => Promise<string[] | null>
  capturar: () => Promise<string | null>
  /** Miniatura para la tarjeta (en la app, miniaturaDe). Opcional: sin ella no hay tarjeta. */
  miniatura?: (capturaJpegB64: string) => string | undefined
  consultar?: typeof consultar
  /** Idioma de la frase, para los avisos. Por defecto, el de la app. */
  idioma?: Idioma
}

export type ResultadoMirar = { ok: boolean; texto: string; miniatura?: string }

/** Captura, pregunta a la IA de visión y devuelve la respuesta. Nunca lanza. */
export async function mirarPantalla(pregunta: string, deps: MirarDeps): Promise<ResultadoMirar> {
  const t = TA(deps.idioma)
  if (!iaLista(deps.cfg)) return { ok: false, texto: t.VISION_FALTA_IA }
  const { gastadoMes, presupuestoUsd } = await gastoParaIa(deps.usoPath)
  if (!(await permitir(presupuestoUsd, gastadoMes))) return { ok: false, texto: t.VISION_TOPE }
  if (deps.ventanas) {
    // Si no se sabe qué hay a la vista, tampoco se mira.
    const titulos = await deps.ventanas()
    if (!titulos || hayPrivada(titulos)) return { ok: false, texto: titulos ? t.VISION_PRIVADA : t.VISION_NO_PUDE }
  }
  let captura: string | null = await deps.capturar()
  if (!captura) return { ok: false, texto: t.VISION_NO_PUDE }
  const { key, ia } = iaOpciones(deps.cfg)
  const fn = deps.consultar ?? consultar
  try {
    const r: ConsultarResultado = await fn(SYSTEM_VISION, armarMensajeVision(pregunta, captura), {
      key,
      ia,
      clase: 'vision',
      max_tokens: 700,
      temperature: 0.2,
      nivel: 1,
      registrar: false,
      web_search: false,
      privacidad_web: true,
      usoPath: deps.usoPath,
    })
    const texto = (r.texto || '').trim()
    if (!texto) return { ok: false, texto: t.VISION_SIN_RESPUESTA }
    const miniatura = deps.miniatura?.(captura)
    return { ok: true, texto: texto.slice(0, 800), ...(miniatura ? { miniatura } : {}) }
  } catch {
    return { ok: false, texto: t.VISION_SIN_RESPUESTA }
  } finally {
    captura = null
  }
}
