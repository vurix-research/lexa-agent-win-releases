/** Ajustes › Conexiones: estado, «Conectar» (probar y recién ahí guardar), elegir y desconectar. */
import { app, clipboard, ipcMain, shell } from 'electron'
import { IPC, type ConectarPedido, type ConexionesEstado, type ConexionResultado } from '../shared/ipc.js'
import { rutasDesde } from '../core/paths.js'
import { cargarPrefs, guardarPrefs, type Prefs } from '../core/prefs.js'
import { iaLista } from '../core/llm.js'
import { aplicarGuardadoIa } from '../core/proveedores.js'
import { conectar, desconectar } from '../core/conexionesGuardar.js'
import { modelosOllama, urlClave, type Rol } from '../core/conexiones.js'
import { appendLog } from '../core/log.js'
import { claveDeServicio, clavesCifradas, configIaActual, guardarClaves, leerClaves, mascara } from './claves.js'

function rutas() {
  return rutasDesde(app.getPath('userData'))
}

export async function estadoConexiones(): Promise<ConexionesEstado> {
  const c = await leerClaves()
  const cfg = await configIaActual()
  const prefs = await cargarPrefs(rutas().prefs)
  const tiene = (s: string) => Boolean(claveDeServicio(c, s))
  return {
    cifradas: clavesCifradas(),
    oido: { servicio: prefs.oido, conectado: tiene(prefs.oido) },
    cerebro: {
      servicio: iaLista(cfg) ? cfg.proveedor : '',
      conectado: iaLista(cfg),
      mascara: cfg.key && cfg.key !== 'sin-clave' ? mascara(cfg.key) : '',
      modelo: cfg.modelo,
      url: cfg.url,
    },
    voz: { servicio: prefs.voz, conectado: prefs.voz === 'compu' || tiene(prefs.voz) },
    conClave: {
      oido: ['groq', 'openai', 'eleven'].filter(tiene),
      cerebro: cfg.key && cfg.key !== 'sin-clave' ? [cfg.proveedor] : [],
      voz: ['xai', 'eleven'].filter(tiene),
    },
  }
}

export function registrarIpcConexiones(): void {
  ipcMain.handle(IPC.conexionesEstado, () => estadoConexiones())

  ipcMain.handle(IPC.conexionesConectar, async (_e, p: ConectarPedido): Promise<ConexionResultado> => {
    const r = rutas()
    const prefs = await cargarPrefs(r.prefs)
    const c = await leerClaves()
    const res = await conectar(c, prefs, p, { guardarIa: aplicarGuardadoIa, claveDe: claveDeServicio })
    if (res.claves) await guardarClaves(res.claves)
    if (res.prefs) await guardarPrefs(r.prefs, res.prefs as Prefs)
    if (res.ok) await appendLog(r.log, 'info', `conexión ${p.rol}=${p.servicio} (valores no registrados)`)
    return { ok: res.ok, mensaje: res.mensaje, estado: await estadoConexiones() }
  })

  ipcMain.handle(IPC.conexionesDesconectar, async (_e, rol: Rol): Promise<ConexionesEstado> => {
    const r = rutas()
    const res = desconectar(await leerClaves(), await cargarPrefs(r.prefs), rol)
    await guardarClaves(res.claves)
    await guardarPrefs(r.prefs, res.prefs)
    await appendLog(r.log, 'info', `desconectado ${rol}`)
    return estadoConexiones()
  })

  ipcMain.handle(IPC.conexionesOllama, () => modelosOllama())
  ipcMain.handle(IPC.conexionesPegar, async () => (await clipboard.readText()).trim().slice(0, 600))
  ipcMain.handle(IPC.conexionesAbrir, async (_e, servicio: string): Promise<boolean> => {
    const url = urlClave(String(servicio))
    if (!url) return false
    try {
      await shell.openExternal(url)
      return true
    } catch {
      return false
    }
  })
}
