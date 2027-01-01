/**
 * «Deshacer la última orden»: foto de las tareas y la agenda antes de la orden. Deshacer las
 * vuelve a como estaban solo si nadie las tocó después, así no se pierde un cambio posterior.
 * Lo que se hizo en Google Calendar se revierte con la pila de la Agenda. Vive en memoria.
 */
import { promises as fs } from 'node:fs'
import { escribirAtomico } from './store.js'
import type { PilaDeshacer } from './deshacerAgenda.js'

async function leer(p: string): Promise<string | null> {
  try {
    return await fs.readFile(p, 'utf8')
  } catch {
    return null
  }
}

export function crearDeshacerOrden(pila: PilaDeshacer) {
  let ultima: (() => Promise<boolean>) | null = null
  return {
    /** Corre una orden y, si cambió algo, la deja lista para deshacer. */
    async correr<T>(rutas: string[], orden: () => Promise<T>): Promise<{ resultado: T; sePuede: boolean }> {
      const antes = await Promise.all(rutas.map(leer))
      const lotes = pila.tamano()
      const resultado = await orden()
      const despues = await Promise.all(rutas.map(leer))
      const cambiadas = rutas.flatMap((r, i) => (antes[i] === despues[i] ? [] : [{ ruta: r, antes: antes[i] ?? null, despues: despues[i] ?? null }]))
      if (pila.tamano() > lotes) {
        ultima = async () => (await pila.deshacer()) !== null
      } else if (cambiadas.length) {
        ultima = async () => {
          for (const c of cambiadas) if ((await leer(c.ruta)) !== c.despues) return false
          for (const c of cambiadas) {
            if (c.antes === null) await fs.rm(c.ruta, { force: true })
            else await escribirAtomico(c.ruta, c.antes)
          }
          return true
        }
      } else {
        // Una orden que no cambió nada no tapa la anterior, pero tampoco ofrece deshacer.
        return { resultado, sePuede: false }
      }
      return { resultado, sePuede: true }
    },
    async deshacer(): Promise<boolean> {
      const f = ultima
      ultima = null
      return f ? f() : false
    },
  }
}
