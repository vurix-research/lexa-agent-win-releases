/**
 * Backend de las órdenes de voz sobre la agenda: Google si hay cuenta, si no agenda.json.
 * Cada cambio apila su deshacer en la misma pila que el panel y Ordenar (core/deshacerAgenda).
 */
import * as agenda from '../core/agenda.js'
import * as papelera from '../core/papelera.js'
import { pilaDeshacer } from '../core/deshacerAgenda.js'
import type { BackendAgenda } from '../core/agendaVoz.js'
import { T } from '../core/textos.js'
import { gcal } from './gcalServicio.js'
import { aEventoAgenda } from './gcalIpc.js'

function backendGoogle(): BackendAgenda {
  return {
    async buscar(desde, hasta) {
      await gcal.sincronizarSiHaceFalta().catch(() => undefined)
      return (await gcal.eventosRango(desde, hasta)).map((e) => aEventoAgenda(e))
    },
    async crear(p) {
      const ev = await gcal.crear({
        titulo: p.titulo,
        inicio: p.inicio,
        fin: p.fin,
        lugar: p.lugar,
        todoElDia: p.todoElDia,
      })
      return aEventoAgenda(ev)
    },
    async mover(id, inicio) {
      const ev = await gcal.actualizar(id, { inicio })
      if (!ev) throw new Error(T.AGV_NO_ENCONTRE.replace('{q}', ''))
      return aEventoAgenda(ev)
    },
    async borrar(id) {
      if (!(await gcal.borrar(id))) throw new Error(T.AGV_NO_ENCONTRE.replace('{q}', ''))
    },
  }
}

function backendLocal(agendaPath: string, papeleraPath: string): BackendAgenda {
  return {
    buscar: (desde, hasta) => agenda.eventosRango(agendaPath, desde, hasta),
    async crear(p) {
      const ev = await agenda.crear(agendaPath, {
        titulo: p.titulo,
        inicio: p.inicio.toISOString(),
        fin: p.fin ? p.fin.toISOString() : null,
        lugar: p.lugar,
        todo_el_dia: p.todoElDia,
      })
      pilaDeshacer.agregar({
        descripcion: `${T.CAL_CREADO}: ${ev.titulo}`,
        revertir: async () => {
          await agenda.borrar(agendaPath, ev.id)
        },
      })
      return ev
    },
    async mover(id, inicio) {
      const previo = await agenda.obtener(agendaPath, id)
      if (!previo) throw new Error(T.AGV_NO_ENCONTRE.replace('{q}', ''))
      const dur = new Date(previo.fin).getTime() - new Date(previo.inicio).getTime()
      const fin = new Date(inicio.getTime() + Math.max(dur, 0))
      const ev = await agenda.actualizar(agendaPath, id, { inicio: inicio.toISOString(), fin: fin.toISOString() })
      if (!ev) throw new Error(T.AGV_NO_ENCONTRE.replace('{q}', ''))
      pilaDeshacer.agregar({
        descripcion: `${T.CAL_EDITADO}: ${previo.titulo}`,
        revertir: async () => {
          await agenda.actualizar(agendaPath, id, { inicio: previo.inicio, fin: previo.fin })
        },
      })
      return ev
    },
    async borrar(id) {
      const ev = await agenda.borrar(agendaPath, id)
      if (!ev) throw new Error(T.AGV_NO_ENCONTRE.replace('{q}', ''))
      await papelera.tirar(papeleraPath, 'evento', { ...ev })
      pilaDeshacer.agregar({
        descripcion: `${T.CAL_BORRADO}: ${ev.titulo}`,
        revertir: async () => {
          await agenda.crear(agendaPath, {
            titulo: ev.titulo,
            inicio: ev.inicio,
            fin: ev.fin,
            lugar: ev.lugar,
            todo_el_dia: ev.todo_el_dia,
            recordar_min: ev.recordar_min ?? null,
            ...(ev.descripcion ? { descripcion: ev.descripcion } : {}),
          })
        },
      })
    },
  }
}

/** Elige el backend según haya cuenta de Google conectada. */
export async function backendAgenda(agendaPath: string, papeleraPath: string): Promise<BackendAgenda> {
  if ((await gcal.estado()).conectado) return backendGoogle()
  return backendLocal(agendaPath, papeleraPath)
}
