/** historial.jsonl de dictados. Puerto de flow_lexa.historial. */
import { promises as fs } from 'node:fs'
import { escribirAtomico, appendJsonl } from './store.js'
import { normalizar } from './util.js'

export const MAX_HISTORIAL = 500

export type EntradaHistorial = {
  texto: string
  fecha: string
  app?: string
  segundos?: number
  palabras?: number
  /** Lo que se oyó, antes de limpiarlo. Solo si es distinto del texto. */
  oido?: string
  /** Índice de línea en el archivo (0 = más vieja). */
  _i?: number
}

export async function leer(path: string, n = MAX_HISTORIAL): Promise<EntradaHistorial[]> {
  let lineas: string[]
  try {
    const texto = await fs.readFile(path, 'utf8')
    lineas = texto.split(/\r?\n/)
  } catch {
    return []
  }
  const crudas: EntradaHistorial[] = []
  for (let i = 0; i < lineas.length; i++) {
    const line = (lineas[i] || '').trim()
    if (!line) continue
    try {
      const d = JSON.parse(line) as unknown
      if (d && typeof d === 'object' && !Array.isArray(d) && (d as EntradaHistorial).texto) {
        const e = d as EntradaHistorial
        e._i = i
        crudas.push(e)
      }
    } catch {
      /* skip */
    }
  }
  crudas.reverse()
  return crudas.slice(0, n)
}

export function buscar(q: string, entradas: EntradaHistorial[]): EntradaHistorial[] {
  const nq = normalizar(q)
  if (!nq) return [...entradas]
  return entradas.filter((e) => {
    const blob = normalizar(`${e.texto || ''} ${e.app || ''} ${e.fecha || ''}`)
    return blob.includes(nq)
  })
}

export async function agregar(
  path: string,
  entrada: { texto: string; app?: string; segundos?: number; fecha?: string; oido?: string },
): Promise<void> {
  const texto = String(entrada.texto || '')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ')
  if (!texto) return
  const palabras = texto.split(/\s+/).filter(Boolean).length
  const oido = String(entrada.oido || '').split(/\s+/).filter(Boolean).join(' ')
  await appendJsonl(path, {
    texto,
    fecha: entrada.fecha || new Date().toISOString(),
    app: entrada.app || '',
    segundos: entrada.segundos ?? 0,
    palabras,
    ...(oido && oido !== texto ? { oido } : {}),
  })
}

export async function borrar(path: string, indice: number): Promise<boolean> {
  let lineas: string[]
  try {
    const texto = await fs.readFile(path, 'utf8')
    lineas = texto.split(/\r?\n/)
  } catch {
    return false
  }
  if (indice < 0 || indice >= lineas.length) return false
  const nuevas = lineas.filter((_, i) => i !== indice)
  const out = nuevas.length ? `${nuevas.join('\n')}\n` : ''
  await escribirAtomico(path, out)
  return true
}
