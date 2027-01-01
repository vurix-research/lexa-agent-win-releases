/**
 * Reúne los datos del día para el bloque del diario a partir de los archivos locales de Lexa.
 * Solo lee; no llama a la red ni a la IA.
 */
import { promises as fs } from 'node:fs'
import { T } from './textos.js'
import * as historial from './historial.js'
import * as tareas from './tareas.js'
import * as grabaciones from './grabaciones.js'
import * as gasto from './gasto.js'
import { formatearUsd, truncar } from './util.js'
import { isoDia, type DatosDia } from './diario.js'
import { MAX_TITULO } from './obsidian.js'

export type RutasDiario = {
  historial: string
  ordenes: string
  tareas: string
  grabaciones: string
  uso: string
}

const hora = (d: Date): string => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

async function ordenesDelDia(path: string, dia: Date): Promise<string[]> {
  const iso = isoDia(dia)
  let texto = ''
  try {
    texto = await fs.readFile(path, 'utf8')
  } catch {
    return []
  }
  const out: string[] = []
  for (const linea of texto.split(/\r?\n/)) {
    if (!linea.trim()) continue
    let o: { fecha?: string; frase?: string }
    try {
      o = JSON.parse(linea) as { fecha?: string; frase?: string }
    } catch {
      continue
    }
    const f = new Date(String(o.fecha ?? ''))
    if (Number.isNaN(f.getTime()) || isoDia(f) !== iso) continue
    out.push(`- ${hora(f)} ${truncar(o.frase ?? '', MAX_TITULO + 24)}`)
  }
  return out.slice(-80)
}

export async function recolectarDatosDia(rutas: RutasDiario, dia: Date): Promise<DatosDia> {
  const iso = isoDia(dia)

  let palabras = 0
  let dictados = 0
  for (const e of await historial.leer(rutas.historial)) {
    if (String(e.fecha ?? '').slice(0, 10) !== iso) continue
    palabras += Number(e.palabras ?? String(e.texto ?? '').split(/\s+/).filter(Boolean).length) || 0
    dictados += 1
  }

  const ordenes = await ordenesDelDia(rutas.ordenes, dia)

  const llamadas: string[] = []
  for (const g of await grabaciones.listar(rutas.grabaciones)) {
    if (String(g.fecha ?? '').slice(0, 10) !== iso) continue
    const min = Math.max(1, Math.round((g.duracionSec ?? 0) / 60))
    llamadas.push(`- ${truncar(g.titulo, MAX_TITULO)} (${min} min)`)
  }

  const hechas = (await tareas.listar(rutas.tareas, 'hechas'))
    .filter((t) => String(t.hecha_en ?? '').slice(0, 10) === iso)
    .map((t) => `- ${t.texto}`)
  const pendientes = (await tareas.listar(rutas.tareas, 'hoy')).map((t) => `- ${t.texto}`)

  let gastoTxt = T.DIARIO_SIN_DATOS
  try {
    const g = await gasto.leerGasto(rutas.uso, dia)
    gastoTxt = T.DIARIO_GASTO_LINEA.replace('{usd}', formatearUsd(g.usd ?? 0, 4))
  } catch {
    // sin archivo de uso: queda «Sin datos»
  }

  return { palabras, dictados, ordenes, llamadas, hechas, pendientes, gasto: gastoTxt }
}
