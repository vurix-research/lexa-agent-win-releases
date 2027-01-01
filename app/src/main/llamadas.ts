/**
 * Grabaciones (Windows): transcribir con Groq, resumir con Lexa, exportar y papelera de notas.
 * Lógica en src/core/llamadas*.ts; aquí solo lo que necesita Electron, claves y presupuesto.
 */
import { app, BrowserWindow, desktopCapturer, dialog, ipcMain, session } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { IPC, type NotasPanel, type ResultadoNotasPanel } from '../shared/ipc.js'
import { rutasDesde } from '../core/paths.js'
import * as grabaciones from '../core/grabaciones.js'
import * as notas from '../core/llamadas.js'
import { combinarPistas, etiquetasHablante } from '../core/llamadasPistas.js'
import { marcaSeg } from '../core/llamadasAudio.js'
import * as tr from '../core/llamadasTranscripcion.js'
import * as res from '../core/llamadasResumen.js'
import * as exp from '../core/llamadasExportar.js'
import * as papelera from '../core/papelera.js'
import * as tareas from '../core/tareas.js'
import { cargarPrefs } from '../core/prefs.js'
import { leerGastoMes, presupuestoMes } from '../core/gasto.js'
import { cabeEnTope, usdOido } from '../core/tope.js'
import { consultarTexto, iaLista, iaOpciones, permitir } from '../core/llm.js'
import { appendLog } from '../core/log.js'
import type { Segmento } from '../core/transcribir.js'
import { T } from '../core/textos.js'
import { claveGroq, configIaActual } from './claves.js'
import { costoGroqUsd, pideConfirmarGroq, registrarGroq, segundosDeWav16 } from '../core/gastoGroq.js'

function rutas() {
  return rutasDesde(app.getPath('userData'))
}

function errorTexto(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

/** Modelo de resumen con el presupuesto mensual, igual que el resto de la app. Null si no se puede. */
async function consultorIA(): Promise<{ consultar: (s: string, u: string) => Promise<string> } | { error: string }> {
  const r = rutas()
  const cfg = await configIaActual()
  if (!iaLista(cfg)) return { error: T.LLAM_ERR_SIN_IA }
  const tope = presupuestoMes()
  const consultar = async (system: string, user: string): Promise<string> => {
    const gasto = await leerGastoMes(r.uso, new Date(), tope)
    if (!(await permitir(tope, Number(gasto.usd_mes) || 0))) throw new Error(T.TOPE_API)
    const out = await consultarTexto(system, user, {
      ...iaOpciones(cfg),
      clase: 'charla',
      usoPath: r.uso,
      registrar: true,
      web_search: false,
      privacidad_web: true,
      presupuestoUsd: tope,
    })
    return out.texto ?? ''
  }
  return { consultar }
}

async function panel(grabacionId: number): Promise<NotasPanel> {
  const r = rutas()
  const [n, cfg, prefs, g] = await Promise.all([
    notas.obtener(r.notasGrabaciones, grabacionId),
    configIaActual(),
    cargarPrefs(r.prefs),
    grabaciones.obtener(r.grabacionesIndex, grabacionId),
  ])
  const base = n ?? notas.notasVacias(grabacionId)
  return {
    grabacionId,
    estado: base.estado,
    misNotas: base.misNotas,
    transcripcion: base.transcripcion
      ? base.transcripcion.map((s) => ({ t: s.t, marca: marcaSeg(s.t), texto: s.texto, ...(s.quien ? { quien: s.quien } : {}) }))
      : null,
    transcritaEn: base.transcritaEn,
    tipo: base.tipo,
    titulo: base.titulo,
    resumen: base.resumen,
    decisiones: base.decisiones,
    tareas: base.tareas,
    resumidaEn: base.resumidaEn,
    error: base.error,
    iaLista: iaLista(cfg),
    resumirAuto: prefs.resumirLlamadasAuto,
    dosPistas: Boolean(g?.pistaOtraRel),
  }
}

/** Resumen con la IA y guardado. Devuelve el error para mostrar, o null si salió bien. */
async function resumirAhora(grabacionId: number): Promise<string | null> {
  const r = rutas()
  const n = await notas.obtener(r.notasGrabaciones, grabacionId)
  if (!n?.transcripcion?.length) return T.LLAM_TRANS_VACIA
  const ia = await consultorIA()
  if ('error' in ia) return ia.error
  try {
    const texto = notas.transcripcionComoTexto(n)
    const salida = await res.resumirTranscripcion({ transcripcion: texto, misNotas: n.misNotas, consultar: ia.consultar })
    if (!salida) return T.LLAM_RESUMEN_VACIO
    await notas.guardarResumen(r.notasGrabaciones, grabacionId, salida)
    return null
  } catch (err) {
    const msg = errorTexto(err)
    await appendLog(r.log, 'error', `resumen grabacion: ${msg}`)
    return msg
  }
}

/** Tras transcribir: si Ajustes › Grabaciones lo pide, resume solo (sin tocar nada si falla). */
async function resumirSiAuto(grabacionId: number): Promise<void> {
  const prefs = await cargarPrefs(rutas().prefs)
  if (!prefs.resumirLlamadasAuto) return
  await resumirAhora(grabacionId)
}

/**
 * Segmentos de trozos que llegan de a uno, por grabación, hasta el último trozo.
 * Una grabación en dos pistas manda los trozos de las dos (indice/total son globales).
 */
type TrozosAcumulados = { yo: Segmento[]; otra: Segmento[] }
const trozosPendientes = new Map<number, TrozosAcumulados>()

async function transcribirTrozo(
  grabacionId: number,
  indice: number,
  total: number,
  offset: number,
  wav: ArrayBuffer,
  pista: 'yo' | 'otra' = 'yo',
): Promise<ResultadoNotasPanel> {
  const r = rutas()
  const key = await claveGroq()
  if (!key) return { ok: false, error: T.ERR_FALTA_GROQ }
  if (!(await cabeEnTope(r.uso, presupuestoMes(), usdOido('groq', segundosDeWav16(wav.byteLength))))) {
    return { ok: false, error: T.TOPE_API_TRANS }
  }
  try {
    const segs = await tr.transcribirTrozoGroq({
      apiKey: key,
      audio: Buffer.from(wav),
      filename: `trozo-${pista}-${indice}.wav`,
      mime: 'audio/wav',
      offset,
    })
    await registrarGroq(r.uso, segundosDeWav16(wav.byteLength))
    const previos = indice === 0 ? { yo: [], otra: [] } : trozosPendientes.get(grabacionId) ?? { yo: [], otra: [] }
    const acumulado: TrozosAcumulados = { ...previos, [pista]: [...previos[pista], ...segs] }
    if (indice < total - 1) {
      trozosPendientes.set(grabacionId, acumulado)
      return { ok: true }
    }
    trozosPendientes.delete(grabacionId)
    const g = await grabaciones.obtener(r.grabacionesIndex, grabacionId)
    const todos = g?.pistaOtraRel
      ? combinarPistas(acumulado.yo, acumulado.otra, etiquetasHablante(T))
      : tr.unirSegmentos([acumulado.yo])
    await notas.guardarTranscripcion(r.notasGrabaciones, grabacionId, todos)
    await resumirSiAuto(grabacionId)
    return { ok: true, notas: await panel(grabacionId) }
  } catch (err) {
    trozosPendientes.delete(grabacionId)
    const msg = errorTexto(err)
    await appendLog(r.log, 'error', `transcribir trozo ${indice + 1}/${total}: ${msg}`)
    await notas.marcarError(r.notasGrabaciones, grabacionId, msg)
    return { ok: false, error: msg }
  }
}

/**
 * Segundos de audio que Groq cobra por una transcripción entera, y si hay que confirmar antes
 * (costo estimado > USD 0,05, como Linux). Dos pistas = el audio de las dos.
 */
function costoTranscripcion(g: grabaciones.Grabacion): { segundos: number; usd: number; pide: boolean } {
  const dur = Number(g.duracionSec) || 0
  const segundos = g.pistaOtraRel ? dur * 2 : dur
  const usd = costoGroqUsd(segundos)
  return { segundos, usd, pide: pideConfirmarGroq(usd) }
}

/** Llamada en dos pistas: cada pista va a Groq por separado y se unen por tiempo con quién habló. */
async function transcribirDosPistas(grabacionId: number, g: grabaciones.Grabacion): Promise<ResultadoNotasPanel> {
  const r = rutas()
  try {
    const key = await claveGroq()
    const falso = !key && process.env.LEXA_FAKE_ASR === '1'
    if (!key && !falso) return { ok: false, error: T.ERR_FALTA_GROQ }
    let yo: Segmento[]
    let otra: Segmento[]
    if (falso) {
      yo = [{ t: 0, quien: '', texto: 'texto de prueba (ASR falso)' }]
      otra = [{ t: 1, quien: '', texto: 'respuesta de prueba (ASR falso)' }]
    } else {
      const [stYo, stOtra] = await Promise.all([
        fs.stat(path.join(r.grabacionesDir, g.pathRel)),
        fs.stat(path.join(r.grabacionesDir, g.pistaOtraRel ?? '')),
      ])
      // Una pista pasa el límite de Groq: la renderer la parte en trozos (como la de micrófono).
      if (tr.necesitaTrozos(stYo.size) || tr.necesitaTrozos(stOtra.size)) return { ok: true, necesitaTrozos: true }
      const bytesYo = await fs.readFile(path.join(r.grabacionesDir, g.pathRel))
      const bytesOtra = await fs.readFile(path.join(r.grabacionesDir, g.pistaOtraRel ?? ''))
      if (!(await cabeEnTope(r.uso, presupuestoMes(), 2 * usdOido('groq', Number(g.duracionSec) || 0)))) {
        return { ok: false, error: T.TOPE_API_TRANS }
      }
      yo = await tr.transcribirTrozoGroq({ apiKey: key, audio: bytesYo, filename: g.pathRel, mime: g.mime })
      await registrarGroq(r.uso, Number(g.duracionSec) || 0)
      otra = await tr.transcribirTrozoGroq({ apiKey: key, audio: bytesOtra, filename: g.pistaOtraRel ?? '', mime: g.mime })
      await registrarGroq(r.uso, Number(g.duracionSec) || 0)
    }
    await notas.guardarTranscripcion(r.notasGrabaciones, grabacionId, combinarPistas(yo, otra, etiquetasHablante(T)))
    await resumirSiAuto(grabacionId)
    return { ok: true, notas: await panel(grabacionId) }
  } catch (err) {
    const msg = errorTexto(err)
    await appendLog(r.log, 'error', `transcribir dos pistas: ${msg}`)
    await notas.marcarError(r.notasGrabaciones, grabacionId, msg)
    return { ok: false, error: msg }
  }
}

async function transcribirEntera(grabacionId: number, confirmado = false): Promise<ResultadoNotasPanel> {
  const r = rutas()
  const g = await grabaciones.obtener(r.grabacionesIndex, grabacionId)
  if (!g) return { ok: false, error: T.ERR_NO_RESUMEN }
  // Antes de gastar en Groq: si pasa de USD 0,05, la renderer pide confirmación y vuelve con confirmado.
  const costo = costoTranscripcion(g)
  if (costo.pide && !confirmado) return { ok: false, pideConfirmar: true, costoEstimado: costo.usd }
  if (g.pistaOtraRel) return transcribirDosPistas(grabacionId, g)
  const abs = path.join(r.grabacionesDir, g.pathRel)
  const st = await fs.stat(abs)
  if (tr.necesitaTrozos(st.size)) return { ok: true, necesitaTrozos: true }
  const key = await claveGroq()
  try {
    let segs: Segmento[]
    if (!key && process.env.LEXA_FAKE_ASR === '1') {
      segs = [{ t: 0, quien: '', texto: 'texto de prueba (ASR falso)' }]
    } else if (!key) {
      return { ok: false, error: T.ERR_FALTA_GROQ }
    } else if (!(await cabeEnTope(r.uso, presupuestoMes(), usdOido('groq', Number(g.duracionSec) || 0)))) {
      return { ok: false, error: T.TOPE_API_TRANS }
    } else {
      segs = await tr.transcribirTrozoGroq({
        apiKey: key,
        audio: await fs.readFile(abs),
        filename: g.pathRel,
        mime: g.mime,
      })
      await registrarGroq(r.uso, Number(g.duracionSec) || 0)
    }
    await notas.guardarTranscripcion(r.notasGrabaciones, grabacionId, segs)
    await resumirSiAuto(grabacionId)
    return { ok: true, notas: await panel(grabacionId) }
  } catch (err) {
    const msg = errorTexto(err)
    await appendLog(r.log, 'error', `transcribir grabacion: ${msg}`)
    await notas.marcarError(r.notasGrabaciones, grabacionId, msg)
    return { ok: false, error: msg }
  }
}

async function imprimirPdf(html: string): Promise<Buffer> {
  const win = new BrowserWindow({
    show: false,
    webPreferences: { javascript: false, sandbox: true, contextIsolation: true },
  })
  try {
    await win.loadURL(`data:text/html;charset=utf-8;base64,${Buffer.from(html, 'utf8').toString('base64')}`)
    return await win.webContents.printToPDF({ printBackground: true, pageSize: 'A4' })
  } finally {
    win.destroy()
  }
}

/** Mueve una grabación a la papelera: sale del índice, pero el audio y las notas se guardan. */
export async function mandarGrabacionAPapelera(grabacionId: number): Promise<boolean> {
  const r = rutas()
  const g = await grabaciones.quitarDelIndice(r.grabacionesIndex, grabacionId)
  if (!g) return false
  const n = await notas.quitar(r.notasGrabaciones, grabacionId)
  await papelera.tirar(r.papelera, 'grabacion', { titulo: g.titulo, grabacion: { ...g }, notas: n ? { ...n } : null })
  return true
}

/** Restaura una grabación de la papelera con sus notas (con id nuevo en el índice). */
export async function restaurarGrabacion(payload: Record<string, unknown>): Promise<void> {
  const r = rutas()
  const g = payload.grabacion as grabaciones.Grabacion | undefined
  if (!g) return
  const nueva = await grabaciones.crear(r.grabacionesIndex, {
    titulo: g.titulo,
    pathRel: g.pathRel,
    pistaOtraRel: g.pistaOtraRel,
    fecha: g.fecha,
    duracionSec: g.duracionSec,
    bytes: g.bytes,
    mime: g.mime,
  })
  const n = payload.notas as notas.NotasGrabacion | null | undefined
  if (n) await notas.reinsertar(r.notasGrabaciones, nueva.id, n)
}

/** Antes de vaciar la papelera: borra también el audio de las grabaciones que hay ahí. */
export async function borrarAudiosDePapelera(): Promise<void> {
  const r = rutas()
  for (const it of await papelera.listar(r.papelera)) {
    if (it.tipo !== 'grabacion') continue
    const g = it.payload.grabacion as grabaciones.Grabacion | undefined
    for (const rel of [g?.pathRel, g?.pistaOtraRel]) {
      if (rel) await fs.unlink(path.join(r.grabacionesDir, rel)).catch(() => undefined)
    }
  }
}

/**
 * Audio del sistema para grabar llamadas: Electron (Windows) da el loopback de la salida de audio.
 * Si no hay pantalla o falla, se niega y la renderer graba solo el micrófono.
 */
function registrarLoopbackSistema(): void {
  session.defaultSession.setDisplayMediaRequestHandler(async (_req, callback) => {
    try {
      const fuentes = await desktopCapturer.getSources({ types: ['screen'] })
      const video = fuentes[0]
      if (!video) return callback({})
      callback({ video, audio: 'loopback' })
    } catch {
      callback({})
    }
  })
}

/** Guarda una llamada en dos pistas (micrófono = "Yo", sistema = "Otra persona") como grabación. */
async function guardarLlamada(yo: Buffer, otra: Buffer | null, mime: string, duracionSec: number): Promise<number> {
  const r = rutas()
  if (!yo.length) throw new Error(T.REC_ERR_MIC)
  const ext = mime.includes('ogg') ? 'ogg' : 'webm'
  const stamp = Date.now()
  const nombreYo = `llamada-${stamp}-yo.${ext}`
  await grabaciones.guardarAudio(r.grabacionesDir, nombreYo, yo)
  let nombreOtra: string | undefined
  if (otra?.length) {
    nombreOtra = `llamada-${stamp}-otra.${ext}`
    await grabaciones.guardarAudio(r.grabacionesDir, nombreOtra, otra)
  }
  const g = await grabaciones.crear(r.grabacionesIndex, {
    titulo: `${T.TITULO_LLAMADA} ${new Date().toLocaleString(undefined)}`,
    pathRel: nombreYo,
    pistaOtraRel: nombreOtra,
    duracionSec: Number.isFinite(duracionSec) && duracionSec > 0 ? Math.round(duracionSec) : undefined,
    bytes: yo.length + (otra?.length ?? 0),
    mime: mime || 'audio/webm',
  })
  return g.id
}

/**
 * Bandeja y atajo global: muestra el panel (el aviso de consentimiento y la grabación viven ahí)
 * y le pide empezar o parar. Si el panel no existe, no hace nada.
 */
export function alternarGrabacionLlamada(panel: BrowserWindow | null): void {
  if (!panel || panel.isDestroyed()) return
  panel.show()
  panel.webContents.send(IPC.panelGrabacionLlamadaAlternar)
}

export function registrarNotasGrabaciones(): void {
  registrarLoopbackSistema()
  ipcMain.handle(IPC.panelGrabacionLlamadaGuardar, async (_e, yo: ArrayBuffer, otra: ArrayBuffer | null, mime: string, duracionSec: number) =>
    guardarLlamada(
      Buffer.from(yo),
      otra ? Buffer.from(otra) : null,
      String(mime || ''),
      Number(duracionSec),
    ),
  )
  ipcMain.handle(IPC.panelNotasObtener, async (_e, id: number) => panel(Number(id)))

  ipcMain.handle(IPC.panelNotasAudio, async (_e, id: number, pista?: string): Promise<Uint8Array | null> => {
    const r = rutas()
    const g = await grabaciones.obtener(r.grabacionesIndex, Number(id))
    if (!g) return null
    const rel = pista === 'otra' ? g.pistaOtraRel : g.pathRel
    if (!rel) return null
    const bytes = await fs.readFile(path.join(r.grabacionesDir, rel))
    return new Uint8Array(bytes)
  })

  ipcMain.handle(IPC.panelNotasMisNotas, async (_e, id: number, texto: string) => {
    await notas.guardarMisNotas(rutas().notasGrabaciones, Number(id), String(texto ?? ''))
    return panel(Number(id))
  })

  ipcMain.handle(IPC.panelNotasTranscribir, async (_e, id: number, confirmado?: boolean) =>
    transcribirEntera(Number(id), confirmado === true),
  )

  ipcMain.handle(
    IPC.panelNotasTrozo,
    async (_e, id: number, indice: number, total: number, offset: number, wav: ArrayBuffer, pista?: string) =>
      transcribirTrozo(Number(id), Number(indice), Number(total), Number(offset), wav, pista === 'otra' ? 'otra' : 'yo'),
  )

  ipcMain.handle(IPC.panelNotasResumir, async (_e, id: number): Promise<ResultadoNotasPanel> => {
    const err = await resumirAhora(Number(id))
    if (err) return { ok: false, error: err }
    return { ok: true, notas: await panel(Number(id)) }
  })

  ipcMain.handle(
    IPC.panelNotasTareaMarcar,
    async (_e, id: number, tareaId: number, hecha: boolean): Promise<NotasPanel | null> => {
      const n = await notas.marcarTarea(rutas().notasGrabaciones, Number(id), Number(tareaId), Boolean(hecha))
      return n ? panel(Number(id)) : null
    },
  )

  ipcMain.handle(
    IPC.panelNotasTareasAgregar,
    async (_e, id: number, tareaIds: number[]): Promise<ResultadoNotasPanel> => {
      const r = rutas()
      const n = await notas.obtener(r.notasGrabaciones, Number(id))
      if (!n) return { ok: false, error: T.ERR_NO_RESUMEN }
      const elegidas = n.tareas.filter((t) => (tareaIds || []).includes(t.id) && !t.agregada)
      for (const t of elegidas) {
        await tareas.crear(r.tareas, t.texto, { responsable: t.responsable === 'Yo' ? '' : t.responsable })
      }
      await notas.marcarAgregadas(r.notasGrabaciones, Number(id), elegidas.map((t) => t.id))
      return { ok: true, agregadas: elegidas.length, notas: await panel(Number(id)) }
    },
  )

  ipcMain.handle(
    IPC.panelNotasExportar,
    async (_e, id: number, formato: 'md' | 'pdf'): Promise<string | null> => {
      const r = rutas()
      const g = await grabaciones.obtener(r.grabacionesIndex, Number(id))
      if (!g) return null
      const n = await notas.obtener(r.notasGrabaciones, Number(id))
      const datos = { titulo: g.titulo, fecha: g.fecha, duracionSec: g.duracionSec }
      const ext = formato === 'pdf' ? 'pdf' : 'md'
      const { canceled, filePath } = await dialog.showSaveDialog({
        title: T.LLAM_EXPORTAR_MD,
        defaultPath: `${exp.nombreArchivo(n?.titulo || g.titulo, g.fecha)}.${ext}`,
        filters: [ext === 'pdf' ? { name: 'PDF', extensions: ['pdf'] } : { name: 'Markdown', extensions: ['md'] }],
      })
      if (canceled || !filePath) return null
      if (ext === 'pdf') {
        await fs.writeFile(filePath, await imprimirPdf(exp.htmlGrabacion(datos, n)))
      } else {
        await fs.writeFile(filePath, exp.markdownGrabacion(datos, n), 'utf8')
      }
      return filePath
    },
  )
}
