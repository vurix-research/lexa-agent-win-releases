import { app, BrowserWindow, globalShortcut, Menu, Tray, nativeImage, nativeTheme } from 'electron'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { crearPildora, crearPanel, mostrarInactiva } from './ventanas.js'
import { crearTeclado, type TecladoStub } from './teclas.js'
import { bootstrapPrefs, registrarIpc } from './ipc.js'
import { crearDictado } from './dictado.js'
import { crearOrdenes } from './ordenes.js'
import { detenerVoz } from './hablar.js'
import { APP_ID } from '../shared/app.js'
import { USER_DATA_DIR, rutasDesde } from '../core/paths.js'
import { appendLog } from '../core/log.js'
import { avisoPendiente } from '../core/aviso.js'
import { iniciarActualizador } from './actualizador.js'
import { IPC, type ActualizacionEstado } from '../shared/ipc.js'
import { instalarGanchosE2E } from './e2e.js'
import { T } from '../core/textos.js'
import { ATAJO_GRABAR_LLAMADA } from '../core/grabacionLlamadaEstado.js'
import { alternarGrabacionLlamada } from './llamadas.js'
import { registrarCierreVision, registrarPanelVision } from './visionTarjeta.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const esSmoke =
  process.env.LEXA_SMOKE === '1' || process.argv.includes('--smoke')

// Carpeta fija %APPDATA%/LexaWin (antes del ready). LEXA_E2E_PERFIL: las pruebas usan una descartable.
try {
  app.setName('LexaWin')
  app.setPath('userData', process.env.LEXA_E2E_PERFIL || path.join(app.getPath('appData'), USER_DATA_DIR))
} catch {
  /* tests sin app lista */
}

// Single instance (salvo e2e/CI smoke paralelo).
const skipSingle =
  esSmoke ||
  process.env.LEXA_E2E_PANEL === '1' ||
  process.env.LEXA_DEV_PILDORA === '1' ||
  process.env.LEXA_FAKE_ASR === '1' ||
  process.env.CI === 'true'
if (!skipSingle) {
  const gotLock = app.requestSingleInstanceLock()
  if (!gotLock) {
    app.quit()
  }
}

app.setAppUserModelId(APP_ID)

let pildora: BrowserWindow | null = null
let panel: BrowserWindow | null = null
let tray: Tray | null = null

async function bootSmoke(): Promise<void> {
  registrarIpc()
  await bootstrapPrefs()
  const logPath = rutasDesde(app.getPath('userData')).log
  await appendLog(logPath, 'info', 'smoke ok')
  app.exit(0)
}

async function boot(): Promise<void> {
  if (esSmoke) {
    await bootSmoke()
    return
  }

  // Sin barra File/Edit/View… (paridad con la app GTK).
  Menu.setApplicationMenu(null)

  registrarIpc()
  const prefs = await bootstrapPrefs()

  pildora = crearPildora()
  panel = crearPanel()
  panel.setTitle(T.APP)
  registrarPanelVision(() => panel)
  registrarCierreVision()
  iniciarActualizador((e: ActualizacionEstado) => {
    if (panel && !panel.isDestroyed()) panel.webContents.send(IPC.actualizacionCambio, e)
  })

  const teclado = await crearTeclado()
  const dictado = crearDictado({ pildora, teclado, alEmpezar: () => ordenes.soltar() })
  const ordenes = crearOrdenes({
    pildora,
    cancelarDictado: () => dictado.cancel(),
  })

  // Ganchos de la prueba E2E de Windows (inertes sin LEXA_E2E_HOOKS=1).
  instalarGanchosE2E({ tieneBandeja: () => tray !== null })

  // Exponer stub para smoke e2e / Linux.
  ;(globalThis as unknown as { __lexaTeclado?: unknown }).__lexaTeclado = teclado
  ;(globalThis as unknown as { __lexaDictado?: unknown }).__lexaDictado = dictado
  ;(globalThis as unknown as { __lexaOrdenes?: unknown }).__lexaOrdenes = ordenes
  ;(globalThis as unknown as { __lexaPanel?: unknown }).__lexaPanel = panel

  await teclado.start({
    onDictadoDown: () => dictado.start(),
    onDictadoUp: () => {
      void dictado.stopAndPaste()
    },
    onDictadoTap: () => {
      const g = globalThis as unknown as { __lexaAltOn?: boolean }
      if (!g.__lexaAltOn) {
        g.__lexaAltOn = true
        dictado.start()
      } else {
        g.__lexaAltOn = false
        void dictado.stopAndPaste()
      }
    },
    onOrdenDown: () => {
      detenerVoz()
      ordenes.start()
    },
    onOrdenUp: () => {
      void ordenes.stopAndProcess()
    },
    onOrdenTap: () => ordenes.tap(),
    onEsc: () => {
      detenerVoz()
      ordenes.cancel()
      dictado.cancel()
    },
  })

  // Dev / e2e: mostrar píldora al arrancar (criterio E2).
  if (process.env.LEXA_DEV_PILDORA === '1') {
    mostrarInactiva(pildora)
    pildora.webContents.once('did-finish-load', () => {
      dictado.start()
    })
  }

  // Panel: e2e/capturas, primer arranque (aviso), LEXA_DEV_PANEL, o Linux.
  const primerAviso = avisoPendiente(prefs.avisoAceptado)
  const mostrarPanel =
    primerAviso ||
    process.env.LEXA_E2E_PANEL === '1' ||
    process.env.LEXA_DEV_PANEL === '1' ||
    (process.platform !== 'win32' && process.env.LEXA_DEV_PILDORA !== '1')
  if (mostrarPanel) {
    panel.once('ready-to-show', () => panel?.show())
    panel.show()
  }

  // Bandeja con Salir
  try {
    // Packaged: build/ is not inside the app, so the icon ships as a resource (package.json extraResources).
    const icon = app.isPackaged ? path.join(process.resourcesPath, 'icon.png') : path.join(__dirname, '../../build/icon.png')
    tray = new Tray(nativeImage.createFromPath(icon).resize({ width: 32, height: 32 }))
  } catch {
    /* sin icono aún */
  }
  if (tray) {
    tray.setToolTip(T.APP)
    tray.setContextMenu(
      Menu.buildFromTemplate([
        {
          label: T.TRAY_ABRIR,
          click: () => panel?.show(),
        },
        {
          label: T.TRAY_PILDORA,
          click: () => {
            if (pildora) {
              mostrarInactiva(pildora)
              dictado.start()
            }
          },
        },
        {
          label: T.TRAY_ORDEN,
          click: () => ordenes.tap(),
        },
        {
          label: T.ACC_GRABAR,
          click: () => alternarGrabacionLlamada(panel),
        },
        { type: 'separator' },
        {
          label: T.TRAY_SALIR,
          click: () => {
            void appendLog(rutasDesde(app.getPath('userData')).log, 'info', 'salir desde bandeja')
            app.quit()
          },
        },
      ]),
    )
    tray.on('double-click', () => panel?.show())
  }

  // Atajo global para grabar o parar una llamada. Si otra app ya lo tiene, se queda sin atajo (la bandeja sigue).
  try {
    globalShortcut.register(ATAJO_GRABAR_LLAMADA, () => alternarGrabacionLlamada(panel))
  } catch {
    /* sin atajo */
  }

  nativeTheme.on('updated', () => {
    /* el renderer pide tema por IPC */
  })

  void (teclado as TecladoStub)
}

app.whenReady().then(() => {
  void boot().catch((err) => {
    const msg = String(err instanceof Error ? err.message : err)
    try {
      void appendLog(rutasDesde(app.getPath('userData')).log, 'error', `boot: ${msg}`)
    } catch {
      /* ignore */
    }
    if (esSmoke) app.exit(1)
  })
})

app.on('will-quit', () => {
  detenerVoz()
})

app.on('window-all-closed', () => {
  /* keep tray */
})

app.on('second-instance', () => {
  panel?.show()
  panel?.focus()
})
