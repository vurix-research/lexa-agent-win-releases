/**
 * Editar el último dictado por voz (puerto de dictation/bin/voz_dictado.py y voz-ia, Linux 1.7.3):
 * "borrá eso" / "delete that" borra lo último pegado; "reescribí…" / "rewrite…" lo reescribe con IA.
 * Solo dentro de EDICION_SEGUNDOS y en la misma ventana. Puro: sin Electron ni red.
 */

export const EDICION_SEGUNDOS = 120
export const MAX_BORRADO_TERMINAL = 500
export const INSTRUCCION_REESCRIBIR_DEFECTO = 'Reescribilo más claro, sin agregar datos.'

const FRASES_BORRAR = new Set(['borra eso', 'borrar eso', 'borrá eso', 'scratch that', 'delete that'])
const RE_REESCRIBIR =
  /^(?:reescrib(?:i|ir|e)(?:lo|la|los|las)?|rewrite)(?:\s+(?:eso|esto|lo|la|it|that))?(?:\s+(.+))?$/

/**
 * Presets de "reescribí": "reescribí formal", "reescribí más corto"… usan una instrucción fija para la IA.
 * Las claves van normalizadas (sin tildes, minúsculas). Lo que no es preset sigue siendo instrucción libre.
 */
export const PRESETS_REESCRIBIR: ReadonlyArray<{ claves: readonly string[]; instruccion: string }> = [
  { claves: ['formal', 'mas formal', 'more formal'], instruccion: 'Reescribilo en un tono formal, sin agregar datos.' },
  { claves: ['corto', 'mas corto', 'breve', 'mas breve', 'short', 'shorter'], instruccion: 'Reescribilo más corto, sin perder datos.' },
  { claves: ['claro', 'mas claro', 'clearer'], instruccion: INSTRUCCION_REESCRIBIR_DEFECTO },
  { claves: ['informal', 'mas informal', 'casual'], instruccion: 'Reescribilo en un tono informal y cercano, sin agregar datos.' },
  { claves: ['amable', 'mas amable', 'friendly'], instruccion: 'Reescribilo con un tono amable, sin agregar datos.' },
  { claves: ['ingles', 'en ingles', 'to english', 'english'], instruccion: 'Traducilo al inglés, sin agregar datos.' },
]

/** Instrucción que se manda a la IA: el texto del preset si la frase es uno, si no la misma frase. */
export function instruccionParaIa(instruccion: string): string {
  const n = normalizarFrase(instruccion)
  const preset = PRESETS_REESCRIBIR.find((p) => p.claves.includes(n))
  return preset ? preset.instruccion : instruccion
}

const CLASES_TERMINAL = [
  'windowsterminal', 'powershell', 'pwsh', 'cmd', 'wezterm', 'alacritty', 'mintty', 'conemu', 'terminal', 'kitty', 'putty',
]

export type ComandoEdicion = { tipo: 'borrar' } | { tipo: 'reescribir'; instruccion: string }

export type UltimoPegado = { texto: string; clase: string; ts: number }

export type MotivoContexto = 'sin_dictado' | 'sin_ventana' | 'otra_ventana'
export type ContextoEdicion =
  | { ok: true; ultimo: UltimoPegado }
  | { ok: false; motivo: MotivoContexto }
  /** Pasó el plazo: la frase vuelve a ser un dictado normal. */
  | { ok: false; motivo: 'vencio' }

/** Minúsculas, sin tildes ni signos al inicio o al final. */
export function normalizarFrase(texto: string): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[¿¡?!.,;:…]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Si el dictado entero es un comando de edición, lo devuelve; si no, null. */
export function reconocerEdicion(frase: string): ComandoEdicion | null {
  const n = normalizarFrase(frase)
  if (!n) return null
  if (FRASES_BORRAR.has(n)) return { tipo: 'borrar' }
  const m = RE_REESCRIBIR.exec(n)
  if (m) {
    const instruccion = (m[1] || '').trim()
    return { tipo: 'reescribir', instruccion: instruccion || INSTRUCCION_REESCRIBIR_DEFECTO }
  }
  return null
}

/** Cantidad de caracteres (un emoji cuenta como uno). */
export function contarCaracteres(texto: string): number {
  return Array.from(texto || '').length
}

export function esTerminal(clase: string): boolean {
  const c = (clase || '').toLowerCase()
  return CLASES_TERMINAL.some((t) => c.includes(t))
}

/** False si en una terminal pediría borrar más de MAX_BORRADO_TERMINAL caracteres. */
export function puedeBorrar(n: number, clase: string): boolean {
  if (n <= 0) return true
  return !(esTerminal(clase) && n > MAX_BORRADO_TERMINAL)
}

/** ¿Se puede editar lo último pegado desde esta ventana? */
export function contextoEdicion(
  ultimo: UltimoPegado | null,
  claseActual: string,
  ahora: number,
  segundos = EDICION_SEGUNDOS,
): ContextoEdicion {
  if (!ultimo) return { ok: false, motivo: 'sin_dictado' }
  const claseUlt = (ultimo.clase || '').trim()
  const claseAct = (claseActual || '').trim()
  if (!claseUlt || !claseAct) return { ok: false, motivo: 'sin_ventana' }
  if (claseUlt !== claseAct) return { ok: false, motivo: 'otra_ventana' }
  if (ahora - ultimo.ts >= segundos * 1000) return { ok: false, motivo: 'vencio' }
  return { ok: true, ultimo }
}
