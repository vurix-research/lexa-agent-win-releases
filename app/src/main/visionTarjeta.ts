/**
 * Tarjeta de "Mirá la pantalla" (Windows): muestra la pregunta, la respuesta y la miniatura.
 * La miniatura vive solo en RAM mientras la tarjeta esté abierta; al cerrarla se borra (como Linux).
 */
import { BrowserWindow, ipcMain } from 'electron'
import { IPC, type TarjetaVisionPanel } from '../shared/ipc.js'

let actual: TarjetaVisionPanel | null = null
let panelRef: () => BrowserWindow | null = () => null

/** Lo llama el arranque: dice cómo llegar al panel. */
export function registrarPanelVision(get: () => BrowserWindow | null): void {
  panelRef = get
}

export function registrarCierreVision(): void {
  ipcMain.on(IPC.panelVisionCerrar, () => {
    actual = null
  })
}

export function mostrarTarjetaVision(datos: TarjetaVisionPanel): void {
  actual = datos
  const p = panelRef()
  if (!p || p.isDestroyed()) return
  p.show()
  p.webContents.send(IPC.panelVisionTarjeta, datos)
}

/** Para pruebas y para saber si hay una miniatura en RAM. */
export function tarjetaVisionActual(): TarjetaVisionPanel | null {
  return actual
}
