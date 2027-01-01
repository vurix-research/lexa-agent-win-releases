/**
 * Post-proceso del dictado (orden como en voz-ia de Linux):
 *  1. Si la frase entera es un atajo, se pega su texto (sin IA).
 *  2. Estilo según la ventana activa.
 *  3. Atajos que aparecen dentro del texto se reemplazan local (0 tokens).
 *  4. Con estilo distinto de normal y IA disponible, el LLM reescribe con la regla del estilo.
 *     Si no contesta o no hay presupuesto, queda el texto local.
 *  5. Terminal: una sola línea. Atajos otra vez sobre el resultado.
 * Sin red ni disco acá: la IA entra inyectada (src/main/dictado.ts la arma con llm.ts).
 */
import { aplicarAtajos, atajoExacto, atajosEnTexto, paresAtajos, type Atajo } from './atajosTexto.js'
import { elegirEstilo, reglaEstilo, type Estilo, type Regla } from './estilosDictado.js'

/** `id` es la ventana en sí: distingue dos ventanas de la misma app. Falta si no se pudo saber. */
export type VentanaDictado = { clase: string; titulo: string; id?: string }

export type PostDictadoOpts = {
  atajos: Atajo[]
  reglas: Regla[]
  ventana: VentanaDictado
  /** Llamada al LLM (system, user) → texto. Null si no hay IA lista o no hay presupuesto. */
  ia?: ((system: string, user: string) => Promise<string>) | null
}

export type PostDictadoResultado = {
  texto: string
  fuente: 'atajo' | 'ia' | 'local'
  estilo: Estilo
}

export const PROMPT_BASE =
  'Corregí el dictado en español: ortografía, puntuación y mayúsculas. ' +
  'Quitá muletillas (eh, em, um) y repeticiones. No cambies el sentido ni agregues contenido. ' +
  'Devolvé solo el texto final, sin comillas ni explicaciones.'

const RELLENO = /(?<![\p{L}\p{N}])(?:eh+|e?m+|este|o sea|tipo|bueno|uh+m?|um+|like|you know)(?![\p{L}\p{N}])/gu
const AUTOCORRECCION =
  /(?<![\p{L}\p{N}_])(?:perd[oó]n|mejor dicho|quiero decir|o sea|digo|borr[aá]|corrijo|scratch that|i mean)(?![\p{L}\p{N}_])/iu
/** Palabras dichas; más corto, una corrección puede dejar muy poco. */
const MINIMO_DESDE = 12

function palabras(t: string): string[] {
  return t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
}

/**
 * La IA devolvió mucho menos de lo dicho (sin contar muletillas ni palabras repetidas): su versión no sirve.
 * Si la persona se corrigió al hablar («perdón», «mejor dicho») se acepta que quede menos. Puerto de voz-ia.
 */
export function pierdeTexto(frase: string, texto: string): boolean {
  const sinRelleno = palabras(palabras(frase).join(' ').replace(RELLENO, ' '))
  const dichas = sinRelleno.filter((p, i) => p !== sinRelleno[i - 1])
  if (dichas.length < MINIMO_DESDE) return false
  return palabras(texto).length < dichas.length * (AUTOCORRECCION.test(frase) ? 0.25 : 0.5)
}

export async function postprocesarDictado(frase: string, opts: PostDictadoOpts): Promise<PostDictadoResultado> {
  const pares = paresAtajos(opts.atajos)
  const exacto = atajoExacto(frase, pares)
  const estilo = elegirEstilo(opts.reglas, opts.ventana.clase, opts.ventana.titulo)
  if (exacto !== null) return { texto: exacto, fuente: 'atajo', estilo }

  const hallados = atajosEnTexto(frase, pares)
  const fraseLocal = aplicarAtajos(frase, pares)
  let texto = fraseLocal
  let fuente: PostDictadoResultado['fuente'] = 'local'

  if (opts.ia && estilo !== 'normal') {
    const system = armarSystem(estilo, hallados.length > 0)
    try {
      const salida = (await opts.ia(system, fraseLocal)).trim()
      if (salida && !pierdeTexto(fraseLocal, salida)) {
        texto = salida
        fuente = 'ia'
      }
    } catch {
      /* sin IA: queda el texto local */
    }
  }

  if (estilo === 'terminal') texto = texto.split(/\s+/).filter(Boolean).join(' ')
  texto = aplicarAtajos(texto, pares)
  return { texto, fuente, estilo }
}

export function armarSystem(estilo: Estilo, hayAtajos: boolean): string {
  const partes = [PROMPT_BASE]
  const regla = reglaEstilo(estilo)
  if (regla) partes.push(regla)
  if (hayAtajos) partes.push('Los bloques de texto ya armados (firmas, enlaces, saludos) dejalos tal cual.')
  return partes.join(' ')
}
