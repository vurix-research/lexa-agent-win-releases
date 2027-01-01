/**
 * Respaldo Anthropic (Haiku) solo si ninguna regla local entiende la frase.
 * Respeta presupuesto y bloqueo de datos personales (puerto voz_llm).
 */
import {
  bloquearSiPersonal,
  consultarTexto,
  FaltaKey,
  iaLista,
  MODELO_HAIKU_DEFAULT,
  MSG_TOPE,
  type ConfigIA,
} from '../llm.js'
import { leer as leerPresupuesto } from '../presupuesto.js'
import { textosDe, type Idioma } from '../textos.js'

const SYSTEM = `Sos Lexa, asistente de voz en español rioplatense. Respondé en una o dos oraciones cortas.
No inventes acciones del sistema. Si pedís abrir algo, tareas o agenda, decí que lo haga con una orden clara
(por ejemplo "agregá una tarea de…" o "abrí youtube"). No uses herramientas. No pidas claves ni datos personales.
Contestá siempre en el idioma en que te habla la persona (si te habla en inglés, en inglés, con los ejemplos en inglés).`

export type LlmOpts = {
  key?: string | null
  /** Proveedor elegido en Ajustes (Claude, OpenAI, Gemini, OpenRouter, Ollama…). */
  ia?: ConfigIA | null
  gastadoMes?: number
  presupuestoUsd?: number
  /** Si false, no llama a la red (tests). */
  permitirRed?: boolean
  consultar?: typeof consultarTexto
  /** uso.jsonl: el gasto de la orden queda anotado y cuenta para el tope. */
  usoPath?: string | null
}

export async function respaldoLlm(
  frase: string,
  opts: LlmOpts = {},
  idioma: Idioma = 'es',
): Promise<{
  ok: boolean
  texto: string
  bloqueado?: boolean
  sinPresupuesto?: boolean
}> {
  const t = textosDe(idioma)
  const aviso = bloquearSiPersonal(frase)
  if (aviso) return { ok: false, texto: idioma === 'en' ? t.ORDEN_PRIVACIDAD : aviso, bloqueado: true }

  const envTope =
    opts.presupuestoUsd != null
      ? String(opts.presupuestoUsd)
      : process.env.LEXA_PRESUPUESTO_USD ?? null
  const presupuesto = leerPresupuesto({
    gastado: opts.gastadoMes ?? 0,
    ...(envTope != null ? { presupuestoEnv: envTope } : {}),
  })
  const tope = opts.presupuestoUsd ?? presupuesto.presupuesto
  const gastado = opts.gastadoMes ?? presupuesto.gastado
  if (gastado >= tope) {
    return { ok: false, texto: idioma === 'en' ? t.TOPE_API : MSG_TOPE, sinPresupuesto: true }
  }

  const key = (opts.key || '').trim()
  const lista = opts.ia ? iaLista(opts.ia) : Boolean(key)
  if (!lista) {
    return {
      ok: false,
      texto: t.ORDEN_SIN_IA,
    }
  }

  if (opts.permitirRed === false) {
    return { ok: false, texto: 'Sin red (modo prueba).' }
  }

  const fn = opts.consultar || consultarTexto
  try {
    const r = await fn(SYSTEM, frase, {
      key,
      ia: opts.ia ?? null,
      clase: 'rapido',
      modelo: MODELO_HAIKU_DEFAULT,
      max_tokens: 256,
      temperature: 0.2,
      nivel: 1,
      registrar: Boolean(opts.usoPath),
      usoPath: opts.usoPath ?? null,
      ...(opts.presupuestoUsd != null ? { presupuestoUsd: opts.presupuestoUsd } : {}),
      web_search: false,
      privacidad_web: true,
    })
    const texto = (r.texto || '').trim() || t.ORDEN_IA_VACIA
    return { ok: true, texto: texto.slice(0, 280) }
  } catch (e) {
    if (e instanceof FaltaKey) {
      return { ok: false, texto: e.message }
    }
    return {
      ok: false,
      texto: e instanceof Error ? e.message : t.ORDEN_IA_FALLO,
    }
  }
}
