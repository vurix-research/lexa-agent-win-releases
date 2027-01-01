/**
 * Flujo F12: graba como el dictado → transcribe → reglas locales / LLM → píldora.
 */
import { app, shell, type BrowserWindow } from 'electron'
import path from 'node:path'
import { IPC, type DictadoResultado, type PildoraEstado, type Tema } from '../shared/ipc'
import { procesarFrase } from '../core/ordenes/index.js'
import { setAbrirImpl, type DestinoAbrir } from '../core/abrir.js'
import { rutasDesde } from '../core/paths.js'
import { cargarPrefs } from '../core/prefs.js'
import { setSesionDictado } from './ipc.js'
import { mostrarInactiva } from './ventanas.js'
import { configIaActual } from './claves.js'
import { iaLista, iaOpciones } from '../core/llm.js'
import { nativeTheme } from 'electron'
import { truncar } from '../core/util.js'
import { T } from '../core/textos.js'
import { appendJsonl } from '../core/store.js'
import { gastoParaIa } from '../core/gasto.js'
import { intentarOrdenVisual } from './ordenesVisuales.js'
import { backendAgenda } from './agendaVoz.js'
import { pilaDeshacer } from '../core/deshacerAgenda.js'
import { deshacerOrden } from './deshacerOrden.js'

export type OrdenesCtrl = {
  start: () => void
  stopAndProcess: () => Promise<void>
  cancel: () => void
  /** Suelta la píldora (la va a usar el dictado): sin ocultado pendiente y con su alto normal. */
  soltar: () => void
  /** Alternado / globalShortcut: toggle. */
  tap: () => void
  dispose: () => void
}

async function rutasDatos() {
  const r = rutasDesde(app.getPath('userData'))
  return {
    tareasPath: r.tareas,
    agendaPath: r.agenda,
    aprendidasPath: r.aprendidas,
    cerebroCarpeta: (await cargarPrefs(r.prefs)).cerebroCarpeta,
  }
}

function wireAbrir(): void {
  setAbrirImpl(async (d: DestinoAbrir) => {
    try {
      if (d.url) {
        await shell.openExternal(d.url)
        return true
      }
      if (d.app) {
        const err = await shell.openPath(d.app)
        return !err
      }
      return false
    } catch {
      return false
    }
  })
}

/** Agenda para las órdenes de voz: Google si hay cuenta, si no la local; deshacer comparte la pila del panel. */
function agendaVoz() {
  const r = rutasDesde(app.getPath('userData'))
  return {
    backend: () => backendAgenda(r.agenda, r.papelera),
    deshacer: () => pilaDeshacer.deshacer(),
  }
}

export function crearOrdenes(opts: {
  pildora: BrowserWindow
  /** Cancelar dictado si estaba activo. */
  cancelarDictado?: () => void
}): OrdenesCtrl {
  wireAbrir()
  let grabando = false
  let cancelado = false
  let esperandoAudio: ((r: DictadoResultado) => void) | null = null

  const tema = (): Tema => (nativeTheme.shouldUseDarkColors ? 'oscuro' : 'claro')

  const publicar = (partial: Partial<PildoraEstado> & { titulo: string }) => {
    const estado: PildoraEstado = {
      visible: partial.visible ?? true,
      titulo: partial.titulo,
      grabando: partial.grabando ?? false,
      cancelable: partial.cancelable ?? false,
      tema: tema(),
      ...(partial.aviso != null ? { aviso: partial.aviso } : {}),
    }
    if (!opts.pildora.isDestroyed()) {
      opts.pildora.webContents.send(IPC.pildoraEstado, estado)
    }
  }

  /** Alto de la píldora según lo que hay que leer: una línea son 72 px. */
  const ajustarAlto = (texto = '') => {
    if (opts.pildora.isDestroyed()) return
    const lineas = Math.min(6, Math.max(1, Math.ceil(texto.length / 28)))
    opts.pildora.setBounds({ ...opts.pildora.getBounds(), height: 72 + (lineas - 1) * 22 })
  }

  let oculta: ReturnType<typeof setTimeout> | undefined
  const ocultarLuego = (ms = 2800) => {
    clearTimeout(oculta)
    oculta = setTimeout(() => {
      if (opts.pildora.isDestroyed()) return
      opts.pildora.hide()
      ajustarAlto()
    }, ms)
  }

  const start = () => {
    if (grabando) return
    clearTimeout(oculta)
    ajustarAlto()
    opts.cancelarDictado?.()
    grabando = true
    cancelado = false
    setSesionDictado({
      cancelado: false,
      onResultado: (r) => esperandoAudio?.(r),
    })
    mostrarInactiva(opts.pildora)
    publicar({
      visible: true,
      titulo: T.PILDORA_ESCUCHA,
      aviso: T.PILDORA_ESC_CANCELA,
      grabando: true,
      cancelable: true,
    })
    if (!opts.pildora.isDestroyed()) {
      opts.pildora.webContents.send(IPC.grabacionIniciar)
    }
  }

  const cancel = () => {
    if (!grabando) return
    cancelado = true
    setSesionDictado({ cancelado: true, onResultado: () => {} })
    grabando = false
    if (!opts.pildora.isDestroyed()) {
      opts.pildora.webContents.send(IPC.grabacionDetener, { cancelar: true })
      opts.pildora.hide()
    }
    setSesionDictado(null)
  }

  const stopAndProcess = async () => {
    if (!grabando) return
    grabando = false
    publicar({
      visible: true,
      titulo: T.PILDORA_ENTENDIENDO,
      aviso: '',
      grabando: false,
      cancelable: true,
    })
    if (!opts.pildora.isDestroyed()) {
      opts.pildora.webContents.send(IPC.grabacionDetener, { cancelar: false })
    }

    const resultado = await new Promise<DictadoResultado>((resolve) => {
      const timer = setTimeout(() => resolve({ ok: false, error: T.ERR_SIN_AUDIO }), 30_000)
      esperandoAudio = (r) => {
        clearTimeout(timer)
        esperandoAudio = null
        resolve(r)
      }
    })

    if (cancelado || resultado.cancelado) {
      opts.pildora.hide()
      setSesionDictado(null)
      return
    }

    if (!resultado.ok || !resultado.texto?.trim()) {
      publicar({
        visible: true,
        titulo: T.PILDORA_NO_ENTENDI,
        aviso: (resultado.error || T.PILDORA_SIN_TEXTO).slice(0, 80),
        grabando: false,
        cancelable: false,
      })
      ocultarLuego()
      setSesionDictado(null)
      return
    }

    const frase = resultado.texto.trim()
    publicar({
      visible: true,
      titulo: T.PILDORA_PROCESANDO,
      aviso: truncar(frase, 40),
      grabando: false,
      cancelable: false,
    })

    let espera = 3200
    try {
      const cfg = await configIaActual()
      const rutas = await rutasDatos()
      const visual = await intentarOrdenVisual(frase)
      const r =
        visual ??
        (await deshacerOrden.correr([rutas.tareasPath, rutas.agendaPath], async () => procesarFrase(frase, {
          rutas,
          aprendidasPath: rutas.aprendidasPath,
          agenda: agendaVoz(),
          usarLlm: true,
          llm: {
            ...iaOpciones(cfg),
            permitirRed: iaLista(cfg),
            ...(await gastoParaIa(rutasDesde(app.getPath('userData')).uso)),
            usoPath: rutasDesde(app.getPath('userData')).uso,
          },
        }))).resultado
      try {
        await appendJsonl(path.join(app.getPath('userData'), 'ordenes.jsonl'), {
          fecha: new Date().toISOString(),
          frase,
          intent: r.intent,
          ok: r.ok,
          local: r.local,
        })
      } catch {
        /* ignore */
      }
      const respuesta = truncar(r.texto, 160)
      ajustarAlto(respuesta)
      // Una respuesta larga queda más tiempo.
      espera = Math.min(12_000, 3200 + respuesta.length * 50)
      publicar({
        visible: true,
        titulo: respuesta || (r.ok ? T.PILDORA_LISTO_CORTO : T.PILDORA_NO_PUDE),
        aviso: r.local ? T.PILDORA_LOCAL : r.intent === 'llm' ? T.PILDORA_IA : '',
        grabando: false,
        cancelable: false,
      })
    } catch (e) {
      publicar({
        visible: true,
        titulo: T.PILDORA_ERROR,
        aviso: String(e instanceof Error ? e.message : e).slice(0, 80),
        grabando: false,
        cancelable: false,
      })
    }
    ocultarLuego(espera)
    setSesionDictado(null)
  }

  const tap = () => {
    if (grabando) void stopAndProcess()
    else start()
  }

  const soltar = () => {
    clearTimeout(oculta)
    ajustarAlto()
  }

  return {
    start,
    stopAndProcess,
    cancel,
    soltar,
    tap,
    dispose: () => cancel(),
  }
}
