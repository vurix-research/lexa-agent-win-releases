/**
 * Flujo de dictado E2: tecla → píldora → MediaRecorder (renderer) → Groq → pegar.
 */
import { app, nativeTheme, type BrowserWindow } from 'electron'
import path from 'node:path'
import { IPC, type DictadoResultado, type PildoraEstado, type Tema } from '../shared/ipc'
import { copiarSinPegar, pegarTexto } from './pegar.js'
import type { Teclado } from './teclas.js'
import { mostrarInactiva } from './ventanas.js'
import { setSesionDictado } from './ipc.js'
import { cambioDeVentana, cerrarCapturaVentana, iniciarCapturaVentana, ventanaDeSesionDictado } from './ventanaActiva.js'
import { agregar as agregarHistorial } from '../core/historial.js'
import { T } from '../core/textos.js'
import { intentarEdicionDictado, depsEdicionReales, recordarPegado } from './edicionDictado.js'
import { configIaActual } from './claves.js'
import { rutasDesde } from '../core/paths.js'

export type DictadoCtrl = {
  start: () => void
  stopAndPaste: () => Promise<void>
  cancel: () => void
  dispose: () => void
}

export function crearDictado(opts: {
  pildora: BrowserWindow
  teclado: Teclado
  /** Antes de mostrar la píldora para dictar. */
  alEmpezar?: () => void
  modo?: 'mantenido' | 'alternado'
}): DictadoCtrl {
  let grabando = false
  let cancelado = false
  let esperandoAudio: ((r: DictadoResultado) => void) | null = null

  const tema = (): Tema => (nativeTheme.shouldUseDarkColors ? 'oscuro' : 'claro')

  const publicar = (partial: Partial<PildoraEstado>) => {
    const estado: PildoraEstado = {
      visible: partial.visible ?? grabando,
      titulo: partial.titulo ?? (grabando ? T.PILDORA_DICTANDO : T.VENTANA),
      grabando,
      cancelable: grabando,
      tema: tema(),
      ...(partial.aviso != null ? { aviso: partial.aviso } : {}),
    }
    if (!opts.pildora.isDestroyed()) {
      opts.pildora.webContents.send(IPC.pildoraEstado, estado)
    }
  }

  const start = () => {
    if (grabando) return
    opts.alEmpezar?.()
    grabando = true
    cancelado = false
    setSesionDictado({
      cancelado: false,
      onResultado: (r) => esperandoAudio?.(r),
      postproceso: true,
    })
    // La ventana activa es la de ahora (no la de cuando se suelta la tecla): se mira al empezar.
    iniciarCapturaVentana()
    mostrarInactiva(opts.pildora)
    publicar({ visible: true, titulo: T.PILDORA_DICTANDO, aviso: T.PILDORA_ESC_CANCELA })
    // Pedir al renderer que empiece a grabar.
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
    publicar({ visible: false })
    setSesionDictado(null)
    cerrarCapturaVentana()
  }

  const stopAndPaste = async () => {
    if (!grabando) return
    try {
      await terminarDictado()
    } finally {
      // Si ya empezó otro dictado, el sondeo es de ese.
      if (!grabando) cerrarCapturaVentana()
    }
  }

  const terminarDictado = async () => {
    grabando = false
    publicar({ visible: true, titulo: T.PILDORA_TRANSCRIBIENDO, grabando: false as unknown as boolean })
    // Forzar flag grabando false en UI
    if (!opts.pildora.isDestroyed()) {
      opts.pildora.webContents.send(IPC.pildoraEstado, {
        visible: true,
        titulo: T.PILDORA_TRANSCRIBIENDO,
        grabando: false,
        cancelable: true,
        tema: tema(),
      } satisfies PildoraEstado)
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

    if (resultado.ok && resultado.texto) {
      const otraVentana = await cambioDeVentana()
      // Editar el último dictado ("borrá eso", "reescribí…"): no se pega ni entra al historial.
      const ventanaEdit = await ventanaDeSesionDictado()
      const edicion = await intentarEdicionDictado(
        resultado.texto,
        // Otra ventana de la misma app no es donde está lo dictado: no se borra nada ahí.
        otraVentana ? '(otra ventana)' : ventanaEdit.clase,
        depsEdicionReales(
          opts.teclado,
          configIaActual,
          rutasDesde(app.getPath('userData')).uso,
        ),
      )
      if (edicion.manejado) {
        publicar({ visible: true, titulo: edicion.mensaje, aviso: '' })
        setTimeout(() => {
          if (!opts.pildora.isDestroyed()) opts.pildora.hide()
        }, 2500)
        setSesionDictado(null)
        return
      }
      try {
        await agregarHistorial(path.join(app.getPath('userData'), 'historial.jsonl'), {
          texto: resultado.texto,
          app: 'dictado',
          ...(resultado.oido ? { oido: resultado.oido } : {}),
        })
      } catch {
        /* no bloquear el pegado */
      }
      // Como Linux: si no se sabe en qué ventana está, no se tipea; el texto queda en el portapapeles.
      const ventana = await ventanaDeSesionDictado()
      if (!ventana.clase || otraVentana) {
        await copiarSinPegar(resultado.texto)
        publicar({ visible: true, titulo: otraVentana ? T.PILDORA_OTRA_VENTANA : T.PILDORA_SIN_VENTANA, aviso: '' })
        setTimeout(() => {
          if (!opts.pildora.isDestroyed()) opts.pildora.hide()
        }, 3500)
        setSesionDictado(null)
        return
      }
      const pegado = await pegarTexto(resultado.texto, opts.teclado)
      // Solo se recuerda lo que de verdad se tipeó: si no, "borrá eso" borraría otra cosa.
      if (pegado.tap) recordarPegado(resultado.texto, ventana.clase)
    } else if (resultado.error) {
      publicar({
        visible: true,
        titulo: 'No pude dictar',
        aviso: resultado.error.slice(0, 80),
      })
      setTimeout(() => {
        if (!opts.pildora.isDestroyed()) opts.pildora.hide()
      }, 2200)
      setSesionDictado(null)
      return
    }
    if (!opts.pildora.isDestroyed()) opts.pildora.hide()
    setSesionDictado(null)
  }

  return {
    start,
    stopAndPaste,
    cancel,
    dispose: () => {
      cancel()
    },
  }
}
