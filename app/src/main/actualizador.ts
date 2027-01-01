/**
 * Actualizaciones automáticas (electron-updater, GitHub vurix-research/lexa-windows).
 * Antes de bajar nada comprueba la firma de latest.yml (src/core/firmaActualizacion.ts): sin firma de Lexa no se instala.
 * Solo en la app empaquetada: sin empaquetar es no-op. Descarga en silencio; el panel
 * muestra el aviso cuando termina y el usuario decide reiniciar. Errores: solo log.
 */
import { app, ipcMain } from 'electron'
import { autoUpdater } from 'electron-updater'
import { IPC, type ActualizacionEstado } from '../shared/ipc.js'
import { rutasDesde } from '../core/paths.js'
import { appendLog } from '../core/log.js'
import {
  INTERVALO_COMPROBAR_MS,
  PRIMERA_COMPROBACION_MS,
  estadoInicial,
  puedeBuscar,
} from '../core/actualizaciones.js'
import { firmaValida } from '../core/firmaActualizacion.js'

type Cambio = (e: ActualizacionEstado) => void

let estado: ActualizacionEstado = estadoInicial('', false)
let notificar: Cambio = () => {}
let manual = false

function log(level: string, msg: string): void {
  void appendLog(rutasDesde(app.getPath('userData')).log, level, `actualizador: ${msg}`).catch(() => {})
}

function cambiar(p: Partial<ActualizacionEstado>): void {
  estado = { ...estado, ...p }
  notificar(estado)
}

/** Un fallo corta la búsqueda o la descarga en curso; solo se muestra si el usuario la pidió. */
function fallo(msg: string): void {
  log('warn', msg)
  if (estado.estado !== 'buscando' && estado.estado !== 'bajando') return
  if (manual) {
    cambiar({ estado: 'sin_conexion' })
  } else {
    cambiar({ estado: 'reposo', progreso: 0 })
  }
  manual = false
}

async function comprobar(pedidaPorUsuario: boolean): Promise<ActualizacionEstado> {
  if (!app.isPackaged) return estado
  if (!puedeBuscar(estado)) return estado
  manual = pedidaPorUsuario
  cambiar({ estado: 'buscando' })
  try {
    await autoUpdater.checkForUpdates()
  } catch (err) {
    fallo(err instanceof Error ? err.message : String(err))
  }
  return estado
}

/** Arranca el actualizador: primera comprobación a los pocos segundos y luego cada 6 h. */
export function iniciarActualizador(onCambio: Cambio): void {
  notificar = onCambio
  const version = app.getVersion()
  estado = estadoInicial(version, app.isPackaged)
  if (!app.isPackaged) return

  autoUpdater.autoDownload = false // primero la firma
  autoUpdater.logger = {
    info: (m: unknown) => log('info', String(m)),
    warn: (m: unknown) => log('warn', String(m)),
    error: (m: unknown) => log('error', String(m)),
    debug: () => {},
  }

  autoUpdater.on('update-available', (info) => {
    if (!firmaValida(info)) {
      fallo(`la versión ${info.version} no tiene la firma de Lexa: no la bajo`)
      return
    }
    cambiar({ estado: 'bajando', nueva: info.version, progreso: 0 })
    // Los errores de la descarga también llegan por el evento 'error'.
    autoUpdater.downloadUpdate().catch((err: unknown) => fallo(err instanceof Error ? err.message : String(err)))
  })
  autoUpdater.on('download-progress', (p) => {
    if (estado.estado === 'bajando') cambiar({ progreso: Math.round(p.percent) })
  })
  autoUpdater.on('update-not-available', () => {
    cambiar({ estado: 'al_dia', nueva: '', progreso: 0 })
  })
  autoUpdater.on('update-downloaded', (info) => {
    log('info', `versión ${info.version} descargada`)
    cambiar({ estado: 'lista', nueva: info.version, progreso: 100 })
  })
  autoUpdater.on('error', (err) => {
    fallo(err?.message ?? 'error desconocido')
  })

  setTimeout(() => void comprobar(false), PRIMERA_COMPROBACION_MS).unref()
  setInterval(() => void comprobar(false), INTERVALO_COMPROBAR_MS).unref()
}

/** Reinicia Lexa e instala la versión ya descargada (solo si hay una lista). */
export function instalarActualizacion(): void {
  if (estado.estado !== 'lista') return
  log('info', 'reiniciando para instalar')
  autoUpdater.quitAndInstall(false, true)
}

export function registrarIpcActualizacion(): void {
  ipcMain.handle(IPC.actualizacionEstado, (): ActualizacionEstado => estado)
  ipcMain.handle(IPC.actualizacionBuscar, (): Promise<ActualizacionEstado> => comprobar(true))
  ipcMain.handle(IPC.actualizacionInstalar, (): void => instalarActualizacion())
}
