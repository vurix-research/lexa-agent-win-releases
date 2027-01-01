import { contextBridge, ipcRenderer } from 'electron'
import {
  IPC,
  type NotasPanel,
  type ResultadoNotasPanel,
  type TarjetaVisionPanel,
  type ActualizacionEstado,
  type AvisoEstado,
  type ClavesEstado,
  type ClavesGuardarPayload,
  type ClavesGuardarResultado,
  type ProbarResultado,
  type DictadoResultado,
  type EntradaHistPanel,
  type EventoPanel,
  type GrabacionPanel,
  type HitBuscarPanel,
  type ItemPapeleraPanel,
  type PropuestaNotaPanel,
  type LexaApi,
  type OrdenPanelResultado,
  type PanelAgenda,
  type EstadoIcalPanel,
  type CalendariosGcalPanel,
  type EstadoGcalPanel,
  type OrdenGcalPanel,
  type ResultadoGcalPanel,
  type ResultadoIcalPanel,
  type AtajoPanel,
  type ReglaEstiloPanel,
  type SimulacionDictadoPanel,
  type PanelInicio,
  type PanelLexa,
  type PanelTareas,
  type PildoraEstado,
  type PrefsPanel,
  type TareaPanel,
  type Tema,
} from '../shared/ipc'

const api: Omit<LexaApi, 'idioma' | 'reiniciarApp'> = {
  onPildoraEstado(cb) {
    const handler = (_: Electron.IpcRendererEvent, e: PildoraEstado) => cb(e)
    ipcRenderer.on(IPC.pildoraEstado, handler)
    return () => ipcRenderer.removeListener(IPC.pildoraEstado, handler)
  },
  cancelarDictado() {
    ipcRenderer.send(IPC.pildoraCancelar)
  },
  async enviarAudio(buf, mime) {
    return ipcRenderer.invoke(IPC.grabacionChunk, buf, mime) as Promise<DictadoResultado>
  },
  async getTema() {
    return ipcRenderer.invoke(IPC.tema) as Promise<Tema>
  },
  async setTema(tema) {
    return ipcRenderer.invoke(IPC.temaSet, tema) as Promise<Tema>
  },
  async conexionesEstado() {
    return ipcRenderer.invoke(IPC.conexionesEstado)
  },
  async conectar(p) {
    return ipcRenderer.invoke(IPC.conexionesConectar, p)
  },
  async desconectar(rol) {
    return ipcRenderer.invoke(IPC.conexionesDesconectar, rol)
  },
  async modelosOllama() {
    return ipcRenderer.invoke(IPC.conexionesOllama)
  },
  async pegarClave() {
    return ipcRenderer.invoke(IPC.conexionesPegar)
  },
  async abrirPaginaClave(servicio) {
    return ipcRenderer.invoke(IPC.conexionesAbrir, servicio)
  },
  async getClavesEstado() {
    return ipcRenderer.invoke(IPC.clavesEstado) as Promise<ClavesEstado>
  },
  async guardarClaves(p: ClavesGuardarPayload) {
    return ipcRenderer.invoke(IPC.clavesGuardar, p) as Promise<ClavesGuardarResultado>
  },
  async probarIA(p: { proveedor: string; clave?: string; modelo?: string; url?: string }) {
    return ipcRenderer.invoke(IPC.clavesProbarIA, p) as Promise<ProbarResultado>
  },
  async probarGroq(clave: string) {
    return ipcRenderer.invoke(IPC.clavesProbarGroq, clave) as Promise<ProbarResultado>
  },
  async conseguirClave(proveedor: string) {
    return ipcRenderer.invoke(IPC.clavesConseguir, proveedor) as Promise<boolean>
  },
  async getPanelInicio() {
    return ipcRenderer.invoke(IPC.panelInicio) as Promise<PanelInicio>
  },
  async getPanelLexa() {
    return ipcRenderer.invoke(IPC.panelLexa) as Promise<PanelLexa>
  },
  async getHistorial(q?: string) {
    return ipcRenderer.invoke(IPC.panelHistorial, q) as Promise<EntradaHistPanel[]>
  },
  async copiarTexto(texto: string) {
    await ipcRenderer.invoke(IPC.panelCopiar, texto)
  },
  async getPrefs() {
    return ipcRenderer.invoke(IPC.panelPrefs) as Promise<PrefsPanel>
  },
  async setPrefs(p) {
    return ipcRenderer.invoke(IPC.panelPrefsSet, p) as Promise<PrefsPanel>
  },
  async borrarDatos() {
    return ipcRenderer.invoke(IPC.panelBorrarDatos) as Promise<{ borrados: number }>
  },
  async getAvisoEstado() {
    return ipcRenderer.invoke(IPC.panelAvisoEstado) as Promise<AvisoEstado>
  },
  async aceptarAviso() {
    return ipcRenderer.invoke(IPC.panelAvisoAceptar) as Promise<AvisoEstado>
  },
  async getVersion() {
    return ipcRenderer.invoke(IPC.panelVersion) as Promise<string>
  },
  async getActualizacion() {
    return ipcRenderer.invoke(IPC.actualizacionEstado) as Promise<ActualizacionEstado>
  },
  async buscarActualizacion() {
    return ipcRenderer.invoke(IPC.actualizacionBuscar) as Promise<ActualizacionEstado>
  },
  async instalarActualizacion() {
    await ipcRenderer.invoke(IPC.actualizacionInstalar)
  },
  onActualizacion(cb) {
    const handler = (_: Electron.IpcRendererEvent, e: ActualizacionEstado) => cb(e)
    ipcRenderer.on(IPC.actualizacionCambio, handler)
    return () => ipcRenderer.removeListener(IPC.actualizacionCambio, handler)
  },
  onTarjetaVision(cb) {
    const handler = (_: Electron.IpcRendererEvent, t: TarjetaVisionPanel) => cb(t)
    ipcRenderer.on(IPC.panelVisionTarjeta, handler)
    return () => ipcRenderer.removeListener(IPC.panelVisionTarjeta, handler)
  },
  cerrarTarjetaVision() {
    ipcRenderer.send(IPC.panelVisionCerrar)
  },
  async reclamarRecordatoriosPerdidos() {
    return ipcRenderer.invoke(IPC.panelRecordatoriosPerdidos) as Promise<number>
  },
  async abrirCarpetaLogs() {
    await ipcRenderer.invoke(IPC.panelAbrirLogs)
  },
  async getAgenda(vista) {
    return ipcRenderer.invoke(IPC.panelAgenda, vista) as Promise<PanelAgenda>
  },
  async crearEvento(p) {
    return ipcRenderer.invoke(IPC.panelAgendaCrear, p) as Promise<EventoPanel>
  },
  async actualizarEvento(id, patch) {
    return ipcRenderer.invoke(IPC.panelAgendaActualizar, id, patch) as Promise<EventoPanel | null>
  },
  async borrarEvento(id) {
    return ipcRenderer.invoke(IPC.panelAgendaBorrar, id) as Promise<boolean>
  },
  async getTareas(filtro, q) {
    return ipcRenderer.invoke(IPC.panelTareas, filtro, q) as Promise<PanelTareas>
  },
  async crearTarea(texto) {
    return ipcRenderer.invoke(IPC.panelTareaCrear, texto) as Promise<TareaPanel>
  },
  async marcarTarea(id, hecha) {
    return ipcRenderer.invoke(IPC.panelTareaMarcar, id, hecha) as Promise<TareaPanel | null>
  },
  async borrarTarea(id) {
    return ipcRenderer.invoke(IPC.panelTareaBorrar, id) as Promise<boolean>
  },
  async actualizarTarea(id, patch) {
    return ipcRenderer.invoke(IPC.panelTareaActualizar, id, patch) as Promise<TareaPanel | null>
  },
  async getPapelera() {
    return ipcRenderer.invoke(IPC.panelPapelera) as Promise<ItemPapeleraPanel[]>
  },
  async restaurarPapelera(id) {
    return ipcRenderer.invoke(IPC.panelPapeleraRestaurar, id) as Promise<boolean>
  },
  async vaciarPapelera() {
    return ipcRenderer.invoke(IPC.panelPapeleraVaciar) as Promise<number>
  },
  async getGrabaciones() {
    return ipcRenderer.invoke(IPC.panelGrabaciones) as Promise<GrabacionPanel[]>
  },
  async renombrarGrabacion(id, titulo) {
    return ipcRenderer.invoke(IPC.panelGrabacionRenombrar, id, titulo) as Promise<GrabacionPanel | null>
  },
  async borrarGrabacion(id) {
    return ipcRenderer.invoke(IPC.panelGrabacionBorrar, id) as Promise<boolean>
  },
  async exportarGrabacion(id) {
    return ipcRenderer.invoke(IPC.panelGrabacionExportar, id) as Promise<string | null>
  },
  async pathGrabacion(id) {
    return ipcRenderer.invoke(IPC.panelGrabacionPath, id) as Promise<string | null>
  },
  async notasGrabacion(id) {
    return ipcRenderer.invoke(IPC.panelNotasObtener, id) as Promise<NotasPanel>
  },
  async guardarMisNotas(id, texto) {
    return ipcRenderer.invoke(IPC.panelNotasMisNotas, id, texto) as Promise<NotasPanel>
  },
  async transcribirGrabacion(id, confirmado) {
    return ipcRenderer.invoke(IPC.panelNotasTranscribir, id, confirmado === true) as Promise<ResultadoNotasPanel>
  },
  async enviarTrozoGrabacion(id, indice, total, offsetSeg, wav, pista) {
    return ipcRenderer.invoke(IPC.panelNotasTrozo, id, indice, total, offsetSeg, wav, pista ?? 'yo') as Promise<ResultadoNotasPanel>
  },
  async resumirGrabacion(id) {
    return ipcRenderer.invoke(IPC.panelNotasResumir, id) as Promise<ResultadoNotasPanel>
  },
  async marcarTareaGrabacion(id, tareaId, hecha) {
    return ipcRenderer.invoke(IPC.panelNotasTareaMarcar, id, tareaId, hecha) as Promise<NotasPanel | null>
  },
  async agregarTareasGrabacion(id, tareaIds) {
    return ipcRenderer.invoke(IPC.panelNotasTareasAgregar, id, tareaIds) as Promise<ResultadoNotasPanel>
  },
  async exportarNotasGrabacion(id, formato) {
    return ipcRenderer.invoke(IPC.panelNotasExportar, id, formato) as Promise<string | null>
  },
  async audioGrabacion(id, pista) {
    return ipcRenderer.invoke(IPC.panelNotasAudio, id, pista ?? 'yo') as Promise<Uint8Array | null>
  },
  async guardarGrabacionLlamada(yo, otra, mime, duracionSec) {
    return ipcRenderer.invoke(IPC.panelGrabacionLlamadaGuardar, yo, otra, mime, duracionSec) as Promise<number>
  },
  onAlternarGrabacionLlamada(cb) {
    const handler = () => cb()
    ipcRenderer.on(IPC.panelGrabacionLlamadaAlternar, handler)
    return () => ipcRenderer.removeListener(IPC.panelGrabacionLlamadaAlternar, handler)
  },
  async buscarGlobal(q) {
    return ipcRenderer.invoke(IPC.panelBuscar, q) as Promise<HitBuscarPanel[]>
  },
  async resumenDia(conIa) {
    return ipcRenderer.invoke(IPC.panelResumenDia, conIa) as Promise<{ texto: string; conIa: boolean }>
  },
  async hablarOrden(audio, mime) {
    return ipcRenderer.invoke(IPC.panelHablarOrden, audio, mime) as Promise<OrdenPanelResultado>
  },
  async hablarHoy() {
    return ipcRenderer.invoke(IPC.panelHablarHoy) as Promise<boolean>
  },
  async detenerVoz() {
    return ipcRenderer.invoke(IPC.panelHablarDetener) as Promise<boolean>
  },
  async ordenTexto(texto) {
    return ipcRenderer.invoke(IPC.panelOrdenTexto, texto)
  },
  async deshacerOrden() {
    return ipcRenderer.invoke(IPC.panelDeshacerOrden)
  },
  async getAprendidas() {
    return ipcRenderer.invoke(IPC.panelAprendidas)
  },
  async borrarAprendida(frase) {
    return ipcRenderer.invoke(IPC.panelAprendidaBorrar, frase)
  },
  async ensenar(frase, orden) {
    return ipcRenderer.invoke(IPC.panelEnsenar, frase, orden) as Promise<boolean>
  },
  async setModoCharla(on) {
    return ipcRenderer.invoke(IPC.panelCharlaSet, on) as Promise<boolean>
  },
  async charlaHablar(texto) {
    return ipcRenderer.invoke(IPC.panelCharlaHablar, texto) as Promise<{ ok: boolean; texto: string }>
  },
  async getDiccionario() {
    return ipcRenderer.invoke(IPC.panelDiccionario) as Promise<Array<[string, string]>>
  },
  async setDiccionarioPar(mal, bien) {
    await ipcRenderer.invoke(IPC.panelDiccionarioSet, mal, bien)
  },
  async borrarDiccionarioPar(mal) {
    return ipcRenderer.invoke(IPC.panelDiccionarioBorrar, mal) as Promise<boolean>
  },
  async icalEstado() {
    return ipcRenderer.invoke(IPC.panelIcalEstado) as Promise<EstadoIcalPanel>
  },
  async icalProbar(url) {
    return ipcRenderer.invoke(IPC.panelIcalProbar, url) as Promise<ResultadoIcalPanel>
  },
  async icalGuardar(url) {
    return ipcRenderer.invoke(IPC.panelIcalGuardar, url) as Promise<ResultadoIcalPanel>
  },
  async icalQuitar() {
    return ipcRenderer.invoke(IPC.panelIcalQuitar) as Promise<boolean>
  },
  async icalSetHosts(hosts) {
    return ipcRenderer.invoke(IPC.panelIcalHostsSet, hosts) as Promise<EstadoIcalPanel>
  },
  async icalSincronizar() {
    return ipcRenderer.invoke(IPC.panelIcalSincronizar) as Promise<EstadoIcalPanel>
  },
  async gcalEstado() {
    return ipcRenderer.invoke(IPC.panelGcalEstado) as Promise<EstadoGcalPanel>
  },
  async gcalGuardarCliente(clientId, clientSecret) {
    return ipcRenderer.invoke(IPC.panelGcalCliente, clientId, clientSecret) as Promise<EstadoGcalPanel>
  },
  async gcalConectar() {
    return ipcRenderer.invoke(IPC.panelGcalConectar) as Promise<ResultadoGcalPanel>
  },
  async gcalDesconectar() {
    return ipcRenderer.invoke(IPC.panelGcalDesconectar) as Promise<EstadoGcalPanel>
  },
  async gcalSincronizar() {
    return ipcRenderer.invoke(IPC.panelGcalSincronizar) as Promise<EstadoGcalPanel>
  },
  async gcalOrdenar(conIa, confirmado) {
    return ipcRenderer.invoke(IPC.panelGcalOrdenar, conIa, confirmado) as Promise<OrdenGcalPanel>
  },
  async agendaDeshacer() {
    return ipcRenderer.invoke(IPC.panelAgendaDeshacer) as Promise<{ ok: boolean; mensaje: string }>
  },
  async gcalCalendarios() {
    return ipcRenderer.invoke(IPC.panelGcalCalendarios) as Promise<CalendariosGcalPanel>
  },
  async gcalElegirCalendarios(ids, escritura) {
    return ipcRenderer.invoke(IPC.panelGcalElegirCalendarios, ids, escritura) as Promise<EstadoGcalPanel>
  },
  async gcalAplicar(ids) {
    return ipcRenderer.invoke(IPC.panelGcalAplicar, ids) as Promise<number>
  },
  async exportarTareasIcs() {
    return ipcRenderer.invoke(IPC.panelTareasIcs) as Promise<{ ok: boolean; mensaje: string; ruta: string | null }>
  },
  async getAtajos() {
    return ipcRenderer.invoke(IPC.panelAtajos) as Promise<AtajoPanel[]>
  },
  async agregarAtajo(disparador, texto) {
    return ipcRenderer.invoke(IPC.panelAtajosAgregar, disparador, texto) as Promise<{ ok: boolean; error?: string; atajo?: AtajoPanel }>
  },
  async borrarAtajo(id) {
    return ipcRenderer.invoke(IPC.panelAtajosBorrar, id) as Promise<boolean>
  },
  async getEstilos() {
    return ipcRenderer.invoke(IPC.panelEstilos) as Promise<ReglaEstiloPanel[]>
  },
  async agregarEstilo(patron, estilo) {
    return ipcRenderer.invoke(IPC.panelEstilosAgregar, patron, estilo) as Promise<{ ok: boolean; error?: string; regla?: ReglaEstiloPanel }>
  },
  async borrarEstilo(id) {
    return ipcRenderer.invoke(IPC.panelEstilosBorrar, id) as Promise<boolean>
  },
  async simularDictado(frase, ventana) {
    return ipcRenderer.invoke(IPC.panelDictadoSimular, frase, ventana) as Promise<SimulacionDictadoPanel>
  },
  async elegirCarpetaCerebro() {
    return ipcRenderer.invoke(IPC.cerebroElegir) as Promise<string | null>
  },
  async escribirDiarioHoy() {
    return ipcRenderer.invoke(IPC.diarioEscribir) as Promise<{ ok: boolean; texto: string }>
  },
  async guardarNotaCerebro(texto, propuesta) {
    return ipcRenderer.invoke(IPC.cerebroNotaGuardar, texto, propuesta ?? null) as Promise<{ ok: boolean; texto: string }>
  },
  async ordenarNotaCerebro(texto) {
    return ipcRenderer.invoke(IPC.cerebroNotaOrdenarIa, texto) as Promise<{
      ok: boolean
      texto: string
      propuesta: PropuestaNotaPanel | null
    }>
  },
  async abrirNotaCerebro(ruta) {
    return ipcRenderer.invoke(IPC.cerebroAbrirNota, ruta) as Promise<boolean>
  },
  async exportarDatos() {
    return ipcRenderer.invoke(IPC.panelExportarDatos) as Promise<string | null>
  },
  async parseTarea(texto) {
    return ipcRenderer.invoke(IPC.panelParseTarea, texto) as Promise<{
      ok: boolean
      texto: string
      aviso: string
      prioridad: string
    }>
  },
  async parseEvento(texto) {
    return ipcRenderer.invoke(IPC.panelParseEvento, texto) as Promise<{
      ok: boolean
      titulo: string
      inicio: string | null
      fin: string | null
      lugar: string
      todo_el_dia: boolean
      aviso: string
    }>
  },
}

// Idioma de arranque: lo pone la app en additionalArguments (main/ventanas.ts).
const idiomaArg = process.argv.find((a) => a.startsWith('--lexa-idioma='))?.slice('--lexa-idioma='.length)
const idioma: 'es' | 'en' = idiomaArg === 'en' ? 'en' : 'es'
const reiniciarApp = (): Promise<void> => ipcRenderer.invoke(IPC.panelReiniciarApp).then(() => undefined)

contextBridge.exposeInMainWorld('lexa', { ...api, idioma, reiniciarApp })

ipcRenderer.on(IPC.grabacionIniciar, () => {
  document.dispatchEvent(new CustomEvent('lexa:grabacion', { detail: { start: true } }))
})

ipcRenderer.on(IPC.grabacionDetener, (_e, opts: { cancelar?: boolean }) => {
  document.dispatchEvent(
    new CustomEvent('lexa:grabacion', { detail: { start: false, cancelar: Boolean(opts?.cancelar) } }),
  )
})

declare global {
  interface Window {
    lexa: LexaApi
  }
}
