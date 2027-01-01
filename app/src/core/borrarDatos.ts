/** Borra datos locales del usuario (no toca claves.bin). */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { RutasDatos } from './paths.js'

const ARCHIVOS = [
  'tareas',
  'agenda',
  'historial',
  'ordenes',
  'uso',
  'prefs',
  'papelera',
  'aprendidas',
  'diccionario',
  'listas',
  'grabacionesIndex',
  'notasGrabaciones',
  'charla',
] as const

async function unlinkQuiet(p: string): Promise<boolean> {
  try {
    await fs.unlink(p)
    return true
  } catch {
    return false
  }
}

export async function borrarMisDatos(rutas: RutasDatos): Promise<{ borrados: number }> {
  let borrados = 0
  for (const k of ARCHIVOS) {
    const p = rutas[k]
    if (await unlinkQuiet(p)) borrados += 1
    await unlinkQuiet(`${p}.bak`)
    await unlinkQuiet(`${p}.tmp`)
  }
  for (const extra of ['estadisticas.jsonl']) {
    if (await unlinkQuiet(path.join(rutas.root, extra))) borrados += 1
  }
  try {
    const dir = rutas.grabacionesDir
    const names = await fs.readdir(dir)
    for (const n of names) {
      if (await unlinkQuiet(path.join(dir, n))) borrados += 1
    }
  } catch {
    /* sin carpeta */
  }
  return { borrados }
}
