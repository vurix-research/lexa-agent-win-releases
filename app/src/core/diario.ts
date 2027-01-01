/**
 * Diario del día en <Obsidian>/Diario/AAAA-MM-DD.md (equivalente a flow_lexa/diario.py).
 *
 * Solo reescribe el bloque entre <!-- flow-lexa:inicio --> y <!-- flow-lexa:fin -->.
 * Lo que escribió la persona afuera del bloque no se toca. Sin IA: son conteos locales,
 * así que no consume el presupuesto de la API.
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { T } from './textos.js'
import { carpetaVaultValida, dentroDe, finDeLinea, normalizarSaltos } from './obsidian.js'

export const MARCA_INICIO = '<!-- flow-lexa:inicio -->'
export const MARCA_FIN = '<!-- flow-lexa:fin -->'
/** Hora local a partir de la cual se escribe el diario automáticamente (una vez por día). */
export const HORA_CIERRE = 21

export type DatosDia = {
  palabras: number
  dictados: number
  /** Líneas ya formateadas, p. ej. "- 10:02 poné la luz · listo". */
  ordenes: string[]
  /** Líneas ya formateadas, p. ej. "- [[2026-12-14-llamada]] (5 min)". */
  llamadas: string[]
  /** Tareas hechas hoy: "- texto". */
  hechas: string[]
  /** Tareas pendientes de hoy: "- texto". */
  pendientes: string[]
  /** Una línea de gasto ya formateada. */
  gasto: string
}

export function isoDia(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** Bloque automático (LF). Las etiquetas salen del catálogo de idioma activo. */
export function armarBloque(d: DatosDia): string {
  const lista = (items: string[]) => (items.length ? items : [`- ${T.DIARIO_NINGUNA_LISTA}`])
  const lineas: string[] = [MARCA_INICIO, `## ${T.DIARIO_H_PALABRAS}`]
  if (d.dictados > 0) {
    lineas.push(T.DIARIO_PALABRAS_N.replace('{n}', String(d.palabras)).replace('{d}', String(d.dictados)))
  } else {
    lineas.push(T.DIARIO_SIN_DICTADOS)
  }
  lineas.push('', `## ${T.DIARIO_H_ORDENES}`)
  lineas.push(...(d.ordenes.length ? d.ordenes : [T.DIARIO_NINGUNA]))
  lineas.push('', `## ${T.DIARIO_H_LLAMADAS}`)
  lineas.push(...(d.llamadas.length ? d.llamadas : [T.DIARIO_NINGUNA]))
  lineas.push('', `## ${T.DIARIO_H_TAREAS}`)
  lineas.push(`${T.DIARIO_HECHAS}`, ...lista(d.hechas))
  lineas.push(`${T.DIARIO_PENDIENTES}`, ...lista(d.pendientes))
  lineas.push('', `## ${T.DIARIO_H_GASTO}`, d.gasto || T.DIARIO_SIN_DATOS)
  lineas.push(MARCA_FIN)
  return lineas.join('\n') + '\n'
}

/**
 * Inserta o reemplaza el bloque en `existente` (LF). Si no hay marcas, lo pone bajo el título
 * de la primera línea (# ...) o al principio. Nunca borra texto del usuario.
 */
export function fundirBloque(existente: string, bloque: string): string {
  const texto = normalizarSaltos(existente)
  const i = texto.indexOf(MARCA_INICIO)
  const j = texto.indexOf(MARCA_FIN)
  if (i >= 0 && j > i) {
    let j2 = j + MARCA_FIN.length
    if (j2 < texto.length && texto[j2] === '\n') j2 += 1
    return texto.slice(0, i) + bloque + texto.slice(j2)
  }
  if (!texto.trim()) return bloque
  if (texto.trimStart().startsWith('#')) {
    const nl = texto.indexOf('\n')
    if (nl >= 0) {
      const cabeza = texto.slice(0, nl + 1)
      const resto = texto.slice(nl + 1)
      return cabeza + '\n' + bloque + resto
    }
  }
  return bloque + '\n' + texto
}

/** Escribe el archivo del día de forma atómica (tmp + rename), con el fin de línea que ya tenía. */
async function escribirAtomico(dest: string, texto: string): Promise<void> {
  const tmp = `${dest}.${process.pid}.tmp`
  await fs.writeFile(tmp, texto, 'utf8')
  await fs.rename(tmp, dest)
}

export type EscribirDiarioOpts = {
  vault: string
  fecha: Date
  datos: DatosDia
  /** Título del archivo cuando todavía no existe (p. ej. la fecha larga). */
  titulo: string
}

export type ResultadoDiario = { ok: true; path: string } | { ok: false; motivo: 'sin_carpeta' | 'error'; detalle?: string }

/** Crea o actualiza Diario/AAAA-MM-DD.md. */
export async function escribirDiario(opts: EscribirDiarioOpts): Promise<ResultadoDiario> {
  const vault = carpetaVaultValida(opts.vault)
  if (!vault) return { ok: false, motivo: 'sin_carpeta' }
  try {
    const dir = dentroDe(vault, 'Diario')
    const dest = dentroDe(dir, `${isoDia(opts.fecha)}.md`)
    await fs.mkdir(dir, { recursive: true })
    let crudo = ''
    try {
      crudo = await fs.readFile(dest, 'utf8')
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
    }
    const eol = crudo ? finDeLinea(crudo) : '\n'
    const base = crudo.trim() ? crudo : `# ${opts.titulo}\n\n`
    const nuevo = fundirBloque(base, armarBloque(opts.datos))
    await escribirAtomico(dest, normalizarSaltos(nuevo).replace(/\n/g, eol))
    return { ok: true, path: dest }
  } catch (e) {
    return { ok: false, motivo: 'error', detalle: (e as Error).message }
  }
}

export type CierreOpts = {
  vault: string
  ahora: Date
  /** Archivo con la fecha ya escrita (una vez por día). */
  stampPath: string
  titulo: string
  /** Reúne los datos del día; se llama solo cuando toca escribir. */
  recolectar: (dia: Date) => Promise<DatosDia>
  forzar?: boolean
}

/** Al llegar a HORA_CIERRE escribe el diario de hoy, como mucho una vez por día. */
export async function cierreSiToca(opts: CierreOpts): Promise<ResultadoDiario | null> {
  if (!opts.forzar && opts.ahora.getHours() < HORA_CIERRE) return null
  if (!carpetaVaultValida(opts.vault)) return null
  const iso = isoDia(opts.ahora)
  if (!opts.forzar) {
    try {
      if ((await fs.readFile(opts.stampPath, 'utf8')).trim() === iso) return null
    } catch {
      // sin stamp: toca escribir
    }
  }
  const r = await escribirDiario({
    vault: opts.vault,
    fecha: opts.ahora,
    datos: await opts.recolectar(opts.ahora),
    titulo: opts.titulo,
  })
  if (r.ok) {
    await fs.mkdir(path.dirname(opts.stampPath), { recursive: true })
    await fs.writeFile(opts.stampPath, iso + '\n', 'utf8')
  }
  return r
}
