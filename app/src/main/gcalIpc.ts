/**
 * IPC de Google Calendar y de la exportación de tareas a .ics. Solo proceso main.
 * La lógica vive en gcalServicio.ts (cuenta y agenda) y en core/ (mapeo, orden, ics).
 */
import { dialog, type IpcMain } from 'electron'
import { promises as fs } from 'node:fs'
import {
  IPC,
  type CalendariosGcalPanel,
  type EstadoGcalPanel,
  type OrdenGcalPanel,
  type ResultadoGcalPanel,
} from '../shared/ipc.js'
import { T } from '../core/textos.js'
import { gcal } from './gcalServicio.js'
import * as agenda from '../core/agenda.js'
import { type EventoGcal } from '../core/gcal.js'
import { tareasAIcs } from '../core/icsExportar.js'
import * as tareas from '../core/tareas.js'
import { leerGastoMes, presupuestoMes } from '../core/gasto.js'
import {
  MODELO_HAIKU_DEFAULT,
  PRECIOS,
  calcularUsd,
  consultarTexto,
  iaLista,
  iaOpciones,
  permitir,
  type ConfigIA,
} from '../core/llm.js'

export type RutasGcal = { uso: string; tareas: string }

/** Evento de Google en la forma de la agenda (id numérico estable para la UI). */
export function aEventoAgenda(e: EventoGcal & { panelId?: number }): agenda.Evento {
  return {
    id: e.panelId ?? 0,
    titulo: e.titulo,
    inicio: e.inicio,
    fin: e.fin,
    lugar: e.lugar,
    todo_el_dia: e.todoElDia,
    creada: '',
    recordar_min: e.recordarMin,
    descripcion: e.descripcion,
    fuente: 'gcal',
  }
}

/** Eventos de Google para la agenda en un rango. Solo caché: no espera a la red. */
export async function eventosGcalAgenda(desde: Date, hasta: Date): Promise<agenda.Evento[]> {
  const evs = await gcal.eventosRango(desde, hasta)
  return evs.map(aEventoAgenda)
}

function estadoPanel(e: Awaited<ReturnType<typeof gcal.estado>>): EstadoGcalPanel {
  return { ...e }
}

async function presupuestoDisponible(usoPath: string): Promise<boolean> {
  const tope = presupuestoMes()
  const gasto = await leerGastoMes(usoPath, new Date(), tope)
  return permitir(tope, Number(gasto.usd_mes) || 0)
}

export function registrarGcalIpc(
  ipcMain: IpcMain,
  opts: { rutas: () => RutasGcal; configIa: () => Promise<ConfigIA> },
): void {
  ipcMain.handle(IPC.panelGcalEstado, async (): Promise<EstadoGcalPanel> => estadoPanel(await gcal.estado()))

  ipcMain.handle(IPC.panelGcalCliente, async (_e, id: string, secreto: string): Promise<EstadoGcalPanel> => {
    return estadoPanel(await gcal.guardarCliente(String(id ?? ''), String(secreto ?? '')))
  })

  ipcMain.handle(IPC.panelGcalConectar, async (): Promise<ResultadoGcalPanel> => {
    const r = await gcal.conectar()
    return { ok: r.ok, mensaje: r.mensaje, estado: estadoPanel(r.estado) }
  })

  ipcMain.handle(IPC.panelGcalDesconectar, async (): Promise<EstadoGcalPanel> =>
    estadoPanel(await gcal.desconectar()),
  )

  ipcMain.handle(IPC.panelGcalSincronizar, async (): Promise<EstadoGcalPanel> =>
    estadoPanel(await gcal.sincronizar()),
  )

  ipcMain.handle(
    IPC.panelGcalOrdenar,
    async (_e, conIa: boolean, confirmado: boolean): Promise<OrdenGcalPanel> => {
      const r = opts.rutas()
      const cfg = await opts.configIa()
      const usoIa = iaLista(cfg)
      const res = await gcal.ordenar({
        conIa: Boolean(conIa) && usoIa,
        confirmado: Boolean(confirmado),
        presupuestoPermite: () => presupuestoDisponible(r.uso),
        costoEstimado: (t) =>
          calcularUsd(
            MODELO_HAIKU_DEFAULT,
            { input_tokens: t.entrada, output_tokens: t.salida, cache_write_tokens: 0, cache_read_tokens: 0, web_search_requests: 0 },
            PRECIOS,
          ) ?? 0,
        llamarIa: async (system, user) => {
          const out = await consultarTexto(system, user, {
            ...iaOpciones(cfg),
            clase: 'rapido',
            modelo: MODELO_HAIKU_DEFAULT,
            usoPath: r.uso,
            registrar: true,
            web_search: false,
            privacidad_web: true,
            presupuestoUsd: presupuestoMes(),
            max_tokens: 800,
          })
          return out.texto ?? ''
        },
      })
      const aviso = Boolean(conIa) && !usoIa ? T.CAL_IA_NO_ORDENO : res.aviso
      return {
        propuestas: res.propuestas.map((p) => ({ id: p.id, tipo: p.tipo, texto: p.texto, accion: p.accion, ia: p.ia })),
        aviso,
        costo: res.costo,
        pideConfirmar: res.pideConfirmar,
      }
    },
  )

  ipcMain.handle(IPC.panelGcalCalendarios, async (): Promise<CalendariosGcalPanel> => gcal.calendarios())

  ipcMain.handle(
    IPC.panelGcalElegirCalendarios,
    async (_e, ids: string[], escritura: string): Promise<EstadoGcalPanel> =>
      estadoPanel(await gcal.elegirCalendarios(Array.isArray(ids) ? ids.map(String) : [], String(escritura ?? ''))),
  )

  ipcMain.handle(IPC.panelGcalAplicar, async (_e, ids: string[]): Promise<number> =>
    gcal.aplicar(Array.isArray(ids) ? ids.map(String) : []),
  )

  ipcMain.handle(
    IPC.panelTareasIcs,
    async (): Promise<{ ok: boolean; mensaje: string; ruta: string | null }> => {
      const r = opts.rutas()
      const store = await tareas.cargar(r.tareas)
      const conFecha = store.items.filter((t) => t.vencimiento)
      if (conFecha.length === 0) return { ok: false, mensaje: T.GCAL_EXPORTAR_VACIO, ruta: null }
      const { canceled, filePath } = await dialog.showSaveDialog({
        title: T.GCAL_EXPORTAR_ICS,
        defaultPath: 'tareas-lexa.ics',
        filters: [{ name: 'iCalendar', extensions: ['ics'] }],
      })
      if (canceled || !filePath) return { ok: false, mensaje: '', ruta: null }
      await fs.writeFile(filePath, tareasAIcs(conFecha), 'utf8')
      return { ok: true, mensaje: T.GCAL_EXPORTADO.replace('{n}', String(conFecha.length)), ruta: filePath }
    },
  )
}
