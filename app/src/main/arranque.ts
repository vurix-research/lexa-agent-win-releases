import { app } from 'electron'
import path from 'node:path'
import { APP_ID } from '../shared/app.js'

/**
 * Autoarranque con path correcto empaquetado (exe) o en dev (electron + app path).
 * Al desinstalar, el NSIS quita la entrada del Run; acá solo se configura desde Ajustes.
 */
export function configurarAutoarranque(habilitado: boolean): void {
  try {
    if (app.isPackaged) {
      // Entradas de inicio de este mismo programa con otro nombre (de versiones anteriores): fuera.
      for (const e of app.getLoginItemSettings({ path: process.execPath }).launchItems ?? []) {
        if (e.scope === 'user' && e.name !== APP_ID) app.setLoginItemSettings({ openAtLogin: false, path: process.execPath, name: e.name })
      }
      app.setLoginItemSettings({
        openAtLogin: habilitado,
        path: process.execPath,
        args: [],
      })
      return
    }
    // Dev: Electron.exe + ruta al main empaquetado por Vite / proyecto.
    const entry = path.join(app.getAppPath(), 'dist-electron', 'main', 'index.js')
    app.setLoginItemSettings({
      openAtLogin: habilitado,
      path: process.execPath,
      args: [entry],
    })
  } catch {
    /* Linux / tests */
  }
}

export function autoarranqueActivo(): boolean {
  try {
    return Boolean(app.getLoginItemSettings().openAtLogin)
  } catch {
    return false
  }
}

/** Quita el login item (p. ej. antes de borrar datos / salir limpio). */
export function quitarAutoarranque(): void {
  configurarAutoarranque(false)
}
