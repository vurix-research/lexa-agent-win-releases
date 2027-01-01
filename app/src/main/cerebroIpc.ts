/** IPC de Obsidian: elegir carpeta (diálogo de Windows), escribir el diario y el cierre automático a las 21. */
import { app, dialog, ipcMain, shell } from 'electron'
import path from 'node:path'
import { IPC } from '../shared/ipc'
import { rutasDesde } from '../core/paths.js'
import { cargarPrefs } from '../core/prefs.js'
import {
  carpetaValida,
  carpetaVaultValida,
  estaDentroDelVault,
  guardarNota,
  uriObsidian,
} from '../core/obsidian.js'
import { ordenarNotaIa, type LlamarIa, type PropuestaNota } from '../core/notasIa.js'
import { configIaActual } from './claves.js'
import { MODELO_HAIKU_DEFAULT, consultarTexto, iaLista, iaOpciones, permitir } from '../core/llm.js'
import { gastoParaIa } from '../core/gasto.js'
import { HORA_CIERRE, cierreSiToca, escribirDiario } from '../core/diario.js'
import { recolectarDatosDia, type RutasDiario } from '../core/diarioDatos.js'
import { fechaLarga } from '../core/util.js'
import { T } from '../core/textos.js'

const INTERVALO_MS = 60_000
let timer: ReturnType<typeof setInterval> | null = null

function rutasDiario(userData: string): RutasDiario {
  const r = rutasDesde(userData)
  return {
    historial: r.historial,
    ordenes: r.ordenes,
    tareas: r.tareas,
    grabaciones: r.grabacionesIndex,
    uso: r.uso,
  }
}

async function vaultActual(userData: string): Promise<string> {
  const r = rutasDesde(userData)
  return carpetaVaultValida((await cargarPrefs(r.prefs)).cerebroCarpeta)
}

async function tickDiario(): Promise<void> {
  const userData = app.getPath('userData')
  const ahora = new Date()
  if (ahora.getHours() < HORA_CIERRE) return
  await cierreSiToca({
    vault: await vaultActual(userData),
    ahora,
    stampPath: path.join(userData, 'diario.stamp'),
    titulo: fechaLarga(ahora),
    recolectar: (dia) => recolectarDatosDia(rutasDiario(userData), dia),
  })
}

/** Propuesta que llega del panel: se revisa de nuevo antes de usarla (la IA no es confiable). */
function propuestaSegura(raw: unknown): PropuestaNota | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const o = raw as Record<string, unknown>
  const titulo = typeof o.titulo === 'string' ? o.titulo.trim().slice(0, 60) : ''
  const etiquetas = Array.isArray(o.etiquetas)
    ? o.etiquetas.filter((t): t is string => typeof t === 'string').slice(0, 3)
    : []
  if (!titulo && !etiquetas.length && !o.carpeta) return undefined
  return { titulo, etiquetas, carpeta: carpetaValida(o.carpeta) }
}

export function registrarCerebroIpc(): void {
  ipcMain.handle(IPC.cerebroElegir, async (): Promise<string | null> => {
    const r = await dialog.showOpenDialog({
      title: T.OBSIDIAN_CARPETA,
      properties: ['openDirectory', 'createDirectory'],
    })
    if (r.canceled || !r.filePaths[0]) return null
    return carpetaVaultValida(r.filePaths[0]) || null
  })

  ipcMain.handle(IPC.diarioEscribir, async (): Promise<{ ok: boolean; texto: string }> => {
    const userData = app.getPath('userData')
    const vault = await vaultActual(userData)
    if (!vault) return { ok: false, texto: T.OBSIDIAN_SIN_CARPETA }
    const ahora = new Date()
    const res = await escribirDiario({
      vault,
      fecha: ahora,
      datos: await recolectarDatosDia(rutasDiario(userData), ahora),
      titulo: fechaLarga(ahora),
    })
    if (!res.ok) return { ok: false, texto: T.DIARIO_NO_PUDE }
    return { ok: true, texto: T.DIARIO_OK.replace('{nombre}', path.basename(res.path)) }
  })

  ipcMain.handle(
    IPC.cerebroNotaGuardar,
    async (_e, texto: unknown, propuesta: unknown): Promise<{ ok: boolean; texto: string }> => {
      const vault = await vaultActual(app.getPath('userData'))
      if (!vault) return { ok: false, texto: T.OBSIDIAN_SIN_CARPETA }
      const p = propuestaSegura(propuesta)
      const r = await guardarNota({
        vault,
        texto: String(texto ?? ''),
        origen: 'panel',
        ...(p?.titulo ? { titulo: p.titulo } : {}),
        ...(p?.etiquetas.length ? { etiquetas: p.etiquetas } : {}),
        ...(p ? { carpeta: p.carpeta } : {}),
      })
      if (r.ok) return { ok: true, texto: T.NOTA_EN_RUTA.replace('{ruta}', () => `${r.carpeta}/${r.nombre}`) }
      const aviso =
        r.motivo === 'secreto' ? T.PARECE_CLAVE_GUARDE
          : r.motivo === 'sin_carpeta' ? T.OBSIDIAN_SIN_CARPETA
            : r.motivo === 'vacia' ? T.NOTA_ORDEN_SIN_TEXTO
              : T.NO_PUDE_GUARDAR
      return { ok: false, texto: aviso }
    },
  )

  ipcMain.handle(
    IPC.cerebroNotaOrdenarIa,
    async (_e, texto: unknown): Promise<{ ok: boolean; texto: string; propuesta: PropuestaNota | null }> => {
      const userData = app.getPath('userData')
      const prefs = await cargarPrefs(rutasDesde(userData).prefs)
      const fallo = (msg: string) => ({ ok: false, texto: msg, propuesta: null })
      if (!prefs.cerebroIa) return fallo(T.NOTA_IA_APAGADA)
      const cfg = await configIaActual()
      if (!iaLista(cfg)) return fallo(T.NOTA_IA_SIN_CLAVE)
      const r = rutasDesde(userData)
      const ahora = new Date()
      const { gastadoMes, presupuestoUsd } = await gastoParaIa(r.uso, ahora)
      if (!(await permitir(presupuestoUsd, gastadoMes))) return fallo(T.TOPE_API)
      const llamar: LlamarIa = async (sistema, usuario) => {
        try {
          const res = await consultarTexto(sistema, usuario, {
            ...iaOpciones(cfg),
            clase: 'rapido',
            modelo: MODELO_HAIKU_DEFAULT,
            usoPath: r.uso,
            registrar: true,
            web_search: false,
            privacidad_web: true,
            presupuestoUsd,
            max_tokens: 400,
          })
          return { texto: res.texto ?? '' }
        } catch {
          return { error: 'otro' }
        }
      }
      const res = await ordenarNotaIa(String(texto ?? ''), llamar)
      if (!res.ok) {
        const msg =
          res.motivo === 'vacia' ? T.NOTA_ORDEN_SIN_TEXTO
            : res.motivo === 'secreto' ? T.PARECE_CLAVE_GUARDE
              : res.motivo === 'tope' ? T.TOPE_API
                : T.NO_PUDE_ORDENAR_NOTA
        return fallo(msg)
      }
      return { ok: true, texto: '', propuesta: res.propuesta }
    },
  )

  ipcMain.handle(IPC.cerebroAbrirNota, async (_e, ruta: unknown): Promise<boolean> => {
    const vault = await vaultActual(app.getPath('userData'))
    const p = typeof ruta === 'string' ? ruta : ''
    if (!vault || !/\.md$/i.test(p) || !estaDentroDelVault(vault, p)) return false
    await shell.openExternal(uriObsidian(path.resolve(p)))
    return true
  })

  if (timer) clearInterval(timer)
  timer = setInterval(() => {
    tickDiario().catch(() => {
      /* el diario no debe romper la app; se reintenta en el próximo tick */
    })
  }, INTERVALO_MS)
  timer.unref?.()
}
