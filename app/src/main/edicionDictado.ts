/**
 * Editar el último dictado en Windows: "borrá eso" borra lo pegado (Retroceso con SendKeys de
 * PowerShell) y "reescribí…" lo reescribe con la IA elegida. Lo último pegado queda solo en RAM,
 * 2 minutos. Fuera de Windows o sin ventana conocida: avisa y no toca nada.
 */
import { execFile } from 'node:child_process'
import {
  consultarTexto,
  iaLista,
  iaOpciones,
  permitir,
  type ConfigIA,
  type ConsultarResultado,
} from '../core/llm.js'
import { gastoParaIa } from '../core/gasto.js'
import {
  contarCaracteres,
  contextoEdicion,
  instruccionParaIa,
  puedeBorrar,
  reconocerEdicion,
  type UltimoPegado,
} from '../core/edicionDictado.js'
import { TA } from '../core/textosAsistente.js'
import { pegarTexto } from './pegar.js'
import type { Teclado } from './teclas.js'

let ultimo: UltimoPegado | null = null

/** Llamar después de pegar un dictado (solo si el pegado se hizo). */
export function recordarPegado(texto: string, clase: string, ahora = Date.now()): void {
  ultimo = { texto: texto ?? '', clase: clase ?? '', ts: ahora }
}

export function olvidarPegado(): void {
  ultimo = null
}

export type ReescribirResultado = { texto?: string; error?: string }

export type EdicionDeps = {
  /** Manda n Retrocesos a la ventana activa. */
  borrarAtras: (n: number) => Promise<boolean>
  /** Pega el texto (con el mismo camino que el dictado). */
  pegar: (texto: string) => Promise<boolean>
  /** Reescribe el texto según la instrucción. Error con motivo si no se pudo. */
  reescribir: (instruccion: string, texto: string) => Promise<ReescribirResultado>
  ahora?: () => number
}

export type ResultadoEdicion = { manejado: false } | { manejado: true; mensaje: string }

/**
 * Si la frase es un comando de edición del último dictado, lo ejecuta y devuelve el aviso.
 * Si no lo es, o venció el plazo, devuelve manejado false (la frase sigue como dictado normal).
 */
export async function intentarEdicionDictado(
  frase: string,
  claseActual: string,
  deps: EdicionDeps,
): Promise<ResultadoEdicion> {
  const cmd = reconocerEdicion(frase)
  if (!cmd) return { manejado: false }
  const t = TA()
  const ctx = contextoEdicion(ultimo, claseActual, deps.ahora?.() ?? Date.now())
  if (!ctx.ok) {
    if (ctx.motivo === 'vencio') return { manejado: false }
    const msg =
      ctx.motivo === 'sin_dictado' ? t.EDIT_NO_HAY_DICTADO
      : ctx.motivo === 'otra_ventana' ? t.EDIT_OTRA_VENTANA
      : t.EDIT_SIN_VENTANA
    return { manejado: true, mensaje: msg }
  }
  const viejo = ctx.ultimo.texto
  const clase = ctx.ultimo.clase
  const n = contarCaracteres(viejo)

  if (cmd.tipo === 'borrar') {
    if (!puedeBorrar(n, clase)) return { manejado: true, mensaje: t.EDIT_TERMINAL_MAX }
    if (n > 0 && !(await deps.borrarAtras(n))) return { manejado: true, mensaje: t.EDIT_NO_BORRO }
    ultimo = { texto: '', clase, ts: ctx.ultimo.ts }
    return { manejado: true, mensaje: t.EDIT_BORRADO_OK }
  }

  // Reescribir: primero la IA (si falla, no se borra nada), después borrar y pegar lo nuevo.
  const r = await deps.reescribir(instruccionParaIa(cmd.instruccion), viejo)
  if (r.error) return { manejado: true, mensaje: r.error }
  const nuevo = (r.texto ?? '').trim()
  if (!nuevo) return { manejado: true, mensaje: t.EDIT_NO_REESCRIBO }
  if (!puedeBorrar(n, clase)) return { manejado: true, mensaje: t.EDIT_TERMINAL_MAX }
  if (n > 0 && !(await deps.borrarAtras(n))) return { manejado: true, mensaje: t.EDIT_NO_BORRO }
  if (!(await deps.pegar(nuevo))) return { manejado: true, mensaje: t.EDIT_NO_REESCRIBO }
  ultimo = { texto: nuevo, clase, ts: deps.ahora?.() ?? Date.now() }
  return { manejado: true, mensaje: t.EDIT_REESCRITO_OK }
}

const SYSTEM_REESCRIBIR = `Reescribís un texto que una persona dictó, según la instrucción que te da.
Devolvé solo el texto reescrito, sin comillas, sin introducción y sin explicación.
No agregues datos, nombres ni cifras que no estén en el texto. Mantené el idioma del texto.`

/** Reescritura con la IA elegida y el presupuesto mensual (mismo control que las órdenes). */
export async function reescribirConIa(
  instruccion: string,
  texto: string,
  opts: {
    cfg: ConfigIA
    usoPath: string
    consultar?: typeof consultarTexto
  },
): Promise<ReescribirResultado> {
  const t = TA()
  if (!iaLista(opts.cfg)) return { error: t.EDIT_FALTA_IA }
  const { gastadoMes, presupuestoUsd } = await gastoParaIa(opts.usoPath)
  if (!(await permitir(presupuestoUsd, gastadoMes))) return { error: t.EDIT_TOPE }
  const { key, ia } = iaOpciones(opts.cfg)
  const fn = opts.consultar ?? consultarTexto
  try {
    const r: ConsultarResultado = await fn(
      SYSTEM_REESCRIBIR,
      `Instrucción: ${instruccion}\n\nTexto:\n${texto}`,
      { key, ia, clase: 'rapido', max_tokens: 1024, temperature: 0.3, nivel: 1, registrar: true, web_search: false, privacidad_web: true, usoPath: opts.usoPath },
    )
    return { texto: r.texto }
  } catch {
    return { error: t.EDIT_NO_REESCRIBO }
  }
}

const MAX_BORRADO = 500

/** Retrocesos con SendKeys de PowerShell (sin módulos nativos). Máximo 500 por llamada. */
export function borrarAtrasWindows(n: number): Promise<boolean> {
  if (n <= 0) return Promise.resolve(true)
  if (process.platform !== 'win32') return Promise.resolve(false)
  const cant = Math.min(Math.floor(n), MAX_BORRADO)
  const script = `Add-Type -AssemblyName System.Windows.Forms\n[System.Windows.Forms.SendKeys]::SendWait('{BS ${cant}}')`
  const codigo = Buffer.from(script, 'utf16le').toString('base64')
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', codigo],
      { windowsHide: true, timeout: 8000 },
      (err) => resolve(!err),
    )
  })
}

/** Dependencias reales para el dictado (pegado con Ctrl+V, IA de Ajustes, presupuesto en uso.jsonl). */
export function depsEdicionReales(
  teclado: Teclado,
  cargarCfg: () => Promise<ConfigIA>,
  usoPath: string,
): EdicionDeps {
  return {
    borrarAtras: borrarAtrasWindows,
    pegar: async (texto) => (await pegarTexto(texto, teclado)).tap,
    reescribir: async (instruccion, texto) =>
      reescribirConIa(instruccion, texto, { cfg: await cargarCfg(), usoPath }),
  }
}
