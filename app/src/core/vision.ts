/**
 * Mirar la pantalla (puerto de voice/bin/voz-ojos, Linux): "mirá la pantalla [y decime…]".
 * Puro: interpreta la frase y arma el mensaje con la captura para el modelo de visión.
 */
import { normalizarTexto } from './clic.js'
import { idiomaDeFrase } from './idioma.js'

export const PREGUNTA_VISION_DEFECTO = '¿Qué hay en la pantalla?'

export const SYSTEM_VISION = `Sos Lexa, asistente de voz en español rioplatense (voseo).
Te paso una captura de la pantalla de la persona y lo que te pregunta.
Respondé en dos a cuatro oraciones cortas, claras, sin relleno ni emojis.
Si pregunta qué hay, decí qué programa o página es y lo importante que se ve.
No inventes lo que no se ve. Respondé en el idioma de la pregunta.`

const RE_MIRAR =
  /^(?:mira|mirame|mirar|fijate|fijate en|fijate bien en|look at|check)\s+(?:la\s+|mi\s+|my\s+|the\s+)?(?:pantalla|screen)(?:\s+(.+))?$/
const RE_QUE_HAY =
  /^(?:que\s+(?:hay|ves|veo|tengo)|que\s+es\s+lo\s+que\s+(?:hay|ves))\s+(?:en\s+)?(?:la\s+|mi\s+)?pantalla(?:\s+(.+))?$/
const RE_EN =
  /^(?:what(?:'s|’s| s| is| do i see| can you see)?\s+(?:on|in)\s+(?:my\s+|the\s+)?screen)(?:\s+(.+))?$/
/** «what does this error on my screen say»: la pregunta es la frase entera. */
const RE_EN_DICE = /^(what\s+(?:does|is)\b.+\bon\s+(?:my|the)\s+screen(?:\s+(?:say|mean|saying))?)$/

/** Pregunta sobre la pantalla si la frase lo pide; null si no es una orden de mirar. */
export function parsearMirar(frase: string): { pregunta: string } | null {
  const n = normalizarTexto(frase)
  if (!n) return null
  const m = RE_MIRAR.exec(n) || RE_QUE_HAY.exec(n) || RE_EN.exec(n) || RE_EN_DICE.exec(n)
  if (!m) return null
  const resto = (m[1] || '')
    .replace(/^(?:y\s+)?(?:decime|decir|dime|contame|explicame|decirme)\s+/, '')
    .replace(/^y\s+/, '')
    .trim()
  return { pregunta: resto || (idiomaDeFrase(frase) === 'en' ? "What's on the screen?" : PREGUNTA_VISION_DEFECTO) }
}

export type MensajeVision = Array<{ role: 'user'; content: Array<Record<string, unknown>> }>

/** Mensaje para el modelo: la captura (JPEG en base64) y la pregunta. */
export function armarMensajeVision(pregunta: string, jpegBase64: string): MensajeVision {
  return [
    {
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpegBase64 } },
        { type: 'text', text: pregunta },
      ],
    },
  ]
}

/** Tamaño de la miniatura: ancho máximo 1600 px, sin agrandar. */
export function tamanoCaptura(ancho: number, alto: number): { width: number; height: number } {
  const w = Math.max(1, Math.round(ancho))
  const h = Math.max(1, Math.round(alto))
  if (w <= 1600) return { width: w, height: h }
  return { width: 1600, height: Math.round((h * 1600) / w) }
}

/** Ventanas que nunca se capturan (parte del título, en minúsculas): gestores de contraseñas y Proton Mail. */
const PRIVADAS = ['keepass', 'bitwarden', 'proton pass', 'protonpass', '1password', 'lastpass', 'dashlane', 'proton mail', 'protonmail', 'mail.proton']

/** true si hay a la vista una ventana que no se mira. */
export function hayPrivada(titulos: string[]): boolean {
  return titulos.some((t) => PRIVADAS.some((p) => t.toLowerCase().includes(p)))
}
