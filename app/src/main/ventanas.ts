import { BrowserWindow, nativeTheme, screen } from 'electron'
import { IDIOMA_ACTUAL } from '../core/textos.js'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

function preloadPath(): string {
  return path.join(__dirname, '../preload/index.mjs')
}

function rendererUrl(page: string): string {
  if (process.env.VITE_DEV_SERVER_URL) {
    return `${process.env.VITE_DEV_SERVER_URL}${page}`
  }
  return path.join(__dirname, `../../dist/${page}`)
}

export function crearPildora(): BrowserWindow {
  const display = screen.getPrimaryDisplay()
  const { width } = display.workAreaSize
  const win = new BrowserWindow({
    width: 360,
    height: 72,
    x: Math.round(width / 2 - 180),
    y: 48,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: false,
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      additionalArguments: [`--lexa-idioma=${IDIOMA_ACTUAL}`],
    },
    ...(process.platform === 'win32'
      ? { backgroundMaterial: 'acrylic' as const }
      : {}),
  })

  win.setAlwaysOnTop(true, 'screen-saver')
  const url = rendererUrl('pildora.html')
  if (url.startsWith('http')) void win.loadURL(url)
  else void win.loadFile(url)

  return win
}

export function mostrarInactiva(win: BrowserWindow): void {
  if (typeof win.showInactive === 'function') win.showInactive()
  else win.show()
}

export function crearPanel(): BrowserWindow {
  // Opaque background, same colors as the page (panel.css). No mica / transparent color:
  // on Windows a transparent window cannot be maximized (Electron docs, PR #28207).
  const fondo = nativeTheme.shouldUseDarkColors ? '#0c0d10' : '#f1f1f4'
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: 'Lexa Agent',
    autoHideMenuBar: true,
    backgroundColor: fondo,
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      additionalArguments: [`--lexa-idioma=${IDIOMA_ACTUAL}`],
    },
  })
  win.setMenuBarVisibility(false)
  const url = rendererUrl('panel.html')
  if (url.startsWith('http')) void win.loadURL(url)
  else void win.loadFile(url)
  return win
}
