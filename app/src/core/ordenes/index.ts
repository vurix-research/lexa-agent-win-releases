/** Órdenes Lexa: aprendidas → clasificar local → ejecutar; LLM si no hay match. */
import { clasificar } from './clasificar.js'
import { ejecutarLocal, type RutasDatos } from './ejecutar.js'
import { respaldoLlm, type LlmOpts } from './llmRespaldo.js'
import type { OrdenResultado } from './tipos.js'
import * as aprendidas from '../aprendidas.js'
import { idiomaDeFrase } from '../idioma.js'
import { textosDe, type Idioma } from '../textos.js'
import { limpiarIngles } from './ingles.js'
import { procesarAgendaVoz, resolverPendienteAgenda, type BackendAgenda } from '../agendaVoz.js'

export type { Intencion, IntencionMatch, OrdenResultado } from './tipos.js'
export { clasificar, FRASES_PARIDAD } from './clasificar.js'
export type { RutasDatos } from './ejecutar.js'

export type ProcesarOpts = {
  rutas: RutasDatos
  ahora?: Date
  llm?: LlmOpts
  /** Si true (default), intenta Haiku cuando local falla. */
  usarLlm?: boolean
  /** Ruta a aprendidas.json (Enseñarle). */
  aprendidasPath?: string
  /** Agenda de voz (Google o local, según la cuenta). Sin esto, las órdenes de agenda usan solo agenda.json. */
  agenda?: {
    backend: () => Promise<BackendAgenda>
    deshacer: () => Promise<string | null>
    /** Reloj para vencer preguntas pendientes (pruebas). Por defecto, Date.now. */
    ahoraMs?: () => number
  }
}

const INTENCIONES_AGENDA = new Set(['agenda_crear', 'agenda_listar', 'agenda_mover', 'agenda_borrar', 'agenda_deshacer'])

/** «when I say work mode, open…»: la frase que se aprende y lo que tiene que hacer. */
const RE_ENSENAR_EN = /^when(?:ever)? i say ["“«]?(.+?)["”»]?(?:\s*[,:]\s*|\s+(?=(?:open|set|take|add|remind|schedule)\b))(.+)$/i

/** Las órdenes de una frase aprendida en inglés: «open the calculator and my downloads» son dos. */
function ordenesDe(orden: string): string[] | null {
  // La que no se entiende sola hereda el «open»: «my downloads».
  const partes = orden.split(/\s*,\s*(?:and |then )?|\s+(?:and then|and|then)\s+/i).filter(Boolean)
  if (partes.some((p) => imposible(p, 'en'))) return null
  const listas = partes.map((p) => (clasificar(p, 'en').local ? p : `open ${p}`))
  if (listas.every((p) => clasificar(p, 'en').local)) return listas
  // «add salt and pepper to my list»: el «and» era parte de una sola orden.
  return clasificar(orden, 'en').local ? [orden] : null
}

/** Cerrar, volumen, etc.: no se aprende lo que no se puede hacer. */
function imposible(orden: string, idioma: Idioma): boolean {
  const { extra } = clasificar(orden, idioma)
  return extra === 'cerrar' || extra === 'no_windows'
}

const RE_ENSENAR_ES = /^cuando (?:yo )?dig[ao] ["“«]?(.+?)["”»]?(?:\s*[,:]\s*|\s+(?=(?:abr|agreg|anot|pon|cerr|cierr)))(.+?)[.!]*$/i

export async function procesarFrase(frase: string, opts: ProcesarOpts): Promise<OrdenResultado> {
  // El idioma se decide por cada frase; la respuesta a una pregunta pendiente usa el del pedido.
  const idioma: Idioma = idiomaDeFrase(frase)
  const t = textosDe(idioma)
  const ctxAgenda = opts.agenda ? { ...opts.agenda, ahora: opts.ahora ?? new Date() } : null
  if (ctxAgenda) {
    // Una pregunta pendiente (¿Muevo…? sí/no, ¿A qué hora?) la contesta esta frase.
    const respuesta = await resolverPendienteAgenda(frase, ctxAgenda)
    if (respuesta) return respuesta
  }
  if (opts.aprendidasPath) {
    const ensenar = idioma === 'en' ? limpiarIngles(frase).match(RE_ENSENAR_EN) : frase.trim().match(RE_ENSENAR_ES)
    if (ensenar) {
      const [, dicho, orden] = ensenar
      const entiendo = idioma === 'en' ? Boolean(ordenesDe(orden!)) : clasificar(orden!, 'es').local && !imposible(orden!, 'es')
      if (!entiendo) {
        return { intent: 'aprendida', local: true, ok: false, texto: t.ORDEN_NO_APRENDI.replace('{orden}', () => orden!) }
      }
      await aprendidas.agregar(opts.aprendidasPath, dicho!, orden!, opts.ahora)
      return { intent: 'aprendida', local: true, ok: true, texto: t.ORDEN_APRENDIDA.replace('{frase}', () => dicho!).replace('{orden}', () => orden!) }
    }
    const orden =
      (await aprendidas.buscar(opts.aprendidasPath, frase)) ??
      // La voz suele agregar un punto («Work mode.»).
      (idioma === 'en' ? await aprendidas.buscar(opts.aprendidasPath, limpiarIngles(frase)) : null)
    if (orden) {
      const idiomaOrden = idiomaDeFrase(orden, idioma)
      const varias = idiomaOrden === 'en' ? ordenesDe(orden) : null
      if (varias && varias.length > 1) {
        const hechas: OrdenResultado[] = []
        for (const o of varias) hechas.push(await ejecutarLocal(clasificar(o, 'en'), opts.rutas, opts.ahora, 'en'))
        return { intent: 'aprendida', local: true, ok: hechas.every((h) => h.ok), texto: hechas.map((h) => h.texto).join(' ') }
      }
      const match = clasificar(orden, idiomaOrden)
      if (match.local && match.intent !== 'desconocido') {
        const r = await ejecutarLocal(match, opts.rutas, opts.ahora, idiomaOrden)
        return { ...r, intent: r.intent, local: true, texto: r.texto || `Aprendida: ${orden}` }
      }
      return { intent: 'aprendida', local: true, ok: true, texto: `Orden aprendida: ${orden}` }
    }
  }
  const match = clasificar(frase, idioma)
  if (ctxAgenda && INTENCIONES_AGENDA.has(match.intent)) {
    return procesarAgendaVoz(match, ctxAgenda, idioma)
  }
  if (match.local && match.intent !== 'desconocido') {
    return ejecutarLocal(match, opts.rutas, opts.ahora, idioma)
  }
  // «open Firefox»: no está en la lista, y la IA tampoco puede abrirlo.
  if (match.extra === 'abrir') {
    return { intent: 'desconocido', local: false, ok: false, texto: t.ORDEN_NO_PERMITIDA }
  }
  if (opts.usarLlm === false) {
    return {
      intent: 'desconocido',
      local: false,
      ok: false,
      texto: t.ORDEN_NO_ENTENDI,
    }
  }
  const r = await respaldoLlm(frase, opts.llm || { permitirRed: false }, idioma)
  return {
    intent: r.ok ? 'llm' : 'desconocido',
    local: false,
    ok: r.ok,
    texto: r.texto,
  }
}
