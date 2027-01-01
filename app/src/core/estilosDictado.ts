/**
 * Estilos del dictado según la app activa: mail, chat, terminal, código o normal.
 * Puerto de flow_lexa.store (ESTILOS_DEFAULT, listar/agregar/borrar) y de
 * dictation/bin/voz_dictado.py (_regla_de_patron, elegir_estilo, regla_estilo).
 * En Windows, «class» es el nombre del proceso (sin .exe) y «title» el título de la ventana.
 */
import { leerJson, escribirJson } from './store.js'

export const ESTILOS_VALIDOS = ['mail', 'chat', 'terminal', 'codigo', 'normal'] as const
export type Estilo = (typeof ESTILOS_VALIDOS)[number]

export type Regla = { id: number; patron: string; estilo: Estilo }
export type ReglasStore = { nextId: number; items: Regla[] }

export const MAX_REGLAS = 100
export const REGEX_MAX_LEN = 256
const TITULO_MAX = 1024

/** Reglas de fábrica para Windows, en el mismo orden que Linux (gana la primera que calza). */
export const REGLAS_DEFAULT: Array<[string, Estilo]> = [
  ['title:nvim|neovim|(^| )vim( |$)', 'codigo'],
  ['class:code|cursor|codium|devenv|rider64|pycharm64|idea64', 'codigo'],
  ['class:thunderbird|outlook|olk|hxoutlook|mailspring', 'mail'],
  ['title:proton\\.me|mail\\.google|gmail|outlook\\.live|mail\\.proton', 'mail'],
  ['class:discord|telegram|slack|signal|element', 'chat'],
  ['title:whatsapp|web\\.whatsapp', 'chat'],
  ['class:windowsterminal|powershell|pwsh|cmd|wezterm|alacritty|warp|mintty', 'terminal'],
  ['*', 'normal'],
]

/** Igual que Linux: cuantificadores anidados (ReDoS) y patrones largos se descartan. */
const RE_PELIGROSA = /\([^)]*[+*][^)]*\)[+*]|([+.*])\1|[+*]\{/

/** Sin archivo (primera vez): las reglas de fábrica, con ids 1..n. */
export async function cargarReglas(path: string): Promise<ReglasStore> {
  const raw = await leerJson<ReglasStore | null>(path, null)
  if (!raw || !Array.isArray(raw.items)) {
    const items = REGLAS_DEFAULT.map(([patron, estilo], i) => ({ id: i + 1, patron, estilo }))
    return { nextId: items.length + 1, items }
  }
  const items = raw.items.filter(
    (x): x is Regla =>
      typeof x?.id === 'number' &&
      typeof x.patron === 'string' &&
      (ESTILOS_VALIDOS as readonly string[]).includes(x.estilo),
  )
  const maxId = items.reduce((m, x) => Math.max(m, x.id), 0)
  return { nextId: Math.max(Number(raw.nextId) || 1, maxId + 1), items }
}

export async function listarReglas(path: string): Promise<Regla[]> {
  return (await cargarReglas(path)).items
}

export async function agregarRegla(path: string, patron: string, estilo: string): Promise<Regla> {
  const p = String(patron || '').trim()
  if (!p) throw new Error('Falta el patrón.')
  if (p.length > REGEX_MAX_LEN) throw new Error('El patrón es demasiado largo.')
  if (!(ESTILOS_VALIDOS as readonly string[]).includes(estilo)) throw new Error('Estilo inválido.')
  if (!compilarPatron(stripCampo(p).izq)) {
    if (stripCampo(p).izq !== '*') throw new Error('El patrón no es una expresión válida.')
  }
  const store = await cargarReglas(path)
  if (store.items.length >= MAX_REGLAS) throw new Error(`Hay ${MAX_REGLAS} reglas: borrá alguna antes.`)
  const nueva: Regla = { id: store.nextId, patron: p, estilo: estilo as Estilo }
  store.nextId += 1
  // El comodín * va siempre al final: una regla agregada después de él nunca calzaría.
  const comodin = store.items.findIndex((r) => stripCampo(r.patron).izq === '*')
  if (comodin >= 0) store.items.splice(comodin, 0, nueva)
  else store.items.push(nueva)
  await escribirJson(path, store)
  return nueva
}

export async function borrarRegla(path: string, id: number): Promise<boolean> {
  const store = await cargarReglas(path)
  const antes = store.items.length
  store.items = store.items.filter((x) => x.id !== id)
  if (store.items.length === antes) return false
  await escribirJson(path, store)
  return true
}

function stripCampo(patron: string): { campo: 'ambos' | 'class' | 'title'; izq: string } {
  const low = patron.toLowerCase()
  if (low.startsWith('class:')) return { campo: 'class', izq: patron.slice(6).trim() }
  if (low.startsWith('title:')) return { campo: 'title', izq: patron.slice(6).trim() }
  return { campo: 'ambos', izq: patron }
}

/** RegExp sin distinguir mayúsculas, o null si no sirve o es peligrosa. */
export function compilarPatron(izq: string): RegExp | null {
  if (!izq || izq.length > REGEX_MAX_LEN || RE_PELIGROSA.test(izq)) return null
  try {
    return new RegExp(izq, 'i')
  } catch {
    return null
  }
}

/** Primera regla que calza con la ventana activa. Sin reglas o sin calce: normal. */
export function elegirEstilo(reglas: Regla[], clase: string, titulo: string): Estilo {
  const c = (clase || '').slice(0, TITULO_MAX)
  const t = (titulo || '').slice(0, TITULO_MAX)
  for (const r of reglas.slice(0, MAX_REGLAS)) {
    const { campo, izq } = stripCampo(r.patron)
    if (izq === '*') return r.estilo
    const rx = compilarPatron(izq)
    if (!rx) continue
    if (campo === 'class' && c && rx.test(c)) return r.estilo
    if (campo === 'title' && t && rx.test(t)) return r.estilo
    if (campo === 'ambos' && ((c && rx.test(c)) || (t && rx.test(t)))) return r.estilo
  }
  return 'normal'
}

/** Línea de instrucción para el prompt del LLM (vacía para normal). */
export function reglaEstilo(estilo: Estilo): string {
  switch (estilo) {
    case 'mail':
      return 'Estilo MAIL: tono claro y cortés. Párrafos con saludo y cierre si corresponde (Hola / Saludos). No inventes datos ni una firma con nombre.'
    case 'chat':
      return 'Estilo CHAT: casual y corto. Sin mayúscula inicial forzada ni punto final.'
    case 'terminal':
      return 'Estilo TERMINAL: una sola línea, sin puntuación extra ni saltos de línea.'
    case 'codigo':
      return 'Estilo CÓDIGO: literal, sin reformular. Respetá nombres técnicos, funciones, flags, rutas y mayúsculas de código.'
    default:
      return ''
  }
}
