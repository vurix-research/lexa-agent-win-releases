import { app, clipboard, dialog, ipcMain, nativeTheme, Notification, shell } from 'electron'
import {
  IPC,
  type AtajoPanel,
  type EstadoIcalPanel,
  type ReglaEstiloPanel,
  type ResultadoIcalPanel,
  type SimulacionDictadoPanel,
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
  type OrdenPanelResultado,
  type PanelAgenda,
  type PanelInicio,
  type PanelLexa,
  type PanelTareas,
  type PrefsPanel,
  type TareaPanel,
  type Tema,
} from '../shared/ipc'
import { claveGroq, clavesCifradas, configIaActual, guardarClaves, leerClaves, mascara } from './claves.js'
import { registrarIpcActualizacion } from './actualizador.js'
import { registrarCerebroIpc } from './cerebroIpc.js'
import { buscarNotas, carpetaVaultValida } from '../core/obsidian.js'
import { aplicarGuardadoIa, probarGroq, probarIA, urlConseguirClave } from '../core/proveedores.js'
import { oir } from './oido.js'
import { conectarCompu } from './compu.js'
import { ordenarPorUrgencia } from '../core/urgente.js'
import { deshacerOrden } from './deshacerOrden.js'
import { registrarIpcConexiones } from './conexionesIpc.js'
import { rutasDesde } from '../core/paths.js'
import * as tareas from '../core/tareas.js'
import * as agenda from '../core/agenda.js'
import * as hist from '../core/historial.js'
import * as papelera from '../core/papelera.js'
import * as grabaciones from '../core/grabaciones.js'
import {
  borrarAudiosDePapelera,
  mandarGrabacionAPapelera,
  registrarNotasGrabaciones,
  restaurarGrabacion,
} from './llamadas.js'
import * as aprendidas from '../core/aprendidas.js'
import * as diccionario from '../core/diccionario.js'
import * as buscar from '../core/buscar.js'
import * as charla from '../core/charla.js'
import { armarResumen, PROMPT_RESUMEN_IA } from '../core/hoy.js'
import { avisosParaMostrar, perdidosDesde, type MarcasRecordatorios } from '../core/recordatorios.js'
import { MAX_VOZ_HOY, MAX_VOZ_RECORDATORIO, puedeHablar } from '../core/voz.js'
import { detenerVoz, hablar } from './hablar.js'
import { calcular as calcStats } from '../core/estadisticas.js'
import { PERIODOS } from '../core/periodos.js'
import { panelLexaDesdePath } from '../core/panelLexa.js'
import { gastoParaIa, leerGastoMes, presupuestoMes } from '../core/gasto.js'
import { formatearEnv } from '../core/presupuesto.js'
import { cargarPrefs, guardarPrefs, sonidoRecordatorio, type Prefs } from '../core/prefs.js'
import { aplicarIdioma, elegirIdioma, IDIOMA_ACTUAL, localeIntl, T, textosDe } from '../core/textos.js'
import { idiomaDeFrase } from '../core/idioma.js'
import { borrarMisDatos } from '../core/borrarDatos.js'
import { fechaLarga, saludo } from '../core/util.js'
import { autoarranqueActivo, configurarAutoarranque } from './arranque.js'
import { AVISO_VERSION, PRIVACY_TABLA, avisoPendiente } from '../core/aviso.js'
import { appendLog } from '../core/log.js'
import { procesarFrase } from '../core/ordenes/index.js'
import { parseTarea } from '../core/tareaParse.js'
import { parseEvento } from '../core/calParse.js'
import * as ical from './calendarioIcal.js'
import { gcal } from './gcalServicio.js'
import { pilaDeshacer } from '../core/deshacerAgenda.js'
import { backendAgenda } from './agendaVoz.js'
import { aEventoAgenda, eventosGcalAgenda, registrarGcalIpc } from './gcalIpc.js'
import * as atajosTexto from '../core/atajosTexto.js'
import * as estilosDictado from '../core/estilosDictado.js'
import { postprocesarDictado } from '../core/dictadoPost.js'
import { ventanaDelDictado } from './ventanaActiva.js'
import { conHostDelLink, parsearHostsExtra } from '../core/ical.js'
import {
  MODELO_HAIKU_DEFAULT,
  MODELO_SONNET_DEFAULT,
  consultarTexto,
  iaOpciones,
  iaLista,
  permitir,
} from '../core/llm.js'
import { appendJsonl, escribirJson, leerJson } from '../core/store.js'
import { setAbrirImpl, type DestinoAbrir } from '../core/abrir.js'
import { readFileSync, promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export type DictadoSesion = {
  cancelado: boolean
  onResultado: (r: DictadoResultado) => void
  /** Dictado normal (no órdenes F12): atajos, estilos y limpieza con IA del estilo. */
  postproceso?: boolean
}

let sesion: DictadoSesion | null = null
let tickTimer: ReturnType<typeof setInterval> | null = null

export function setSesionDictado(s: DictadoSesion | null): void {
  sesion = s
}

function rutas() {
  return rutasDesde(app.getPath('userData'))
}

function versionApp(): string {
  try {
    if (app.isPackaged) return app.getVersion()
    throw new Error('dev')
  } catch {
    try {
      const pkg = JSON.parse(
        readFileSync(path.join(__dirname, '../../package.json'), 'utf8'),
      ) as { version?: string }
      return pkg.version || '0.0.0'
    } catch {
      return '0.0.0'
    }
  }
}

function skipAvisoForAutomation(): boolean {
  return (
    process.env.LEXA_SMOKE === '1' ||
    process.argv.includes('--smoke') ||
    process.env.LEXA_E2E_PANEL === '1' ||
    process.env.LEXA_DEV_PILDORA === '1' ||
    process.env.LEXA_FAKE_ASR === '1'
  )
}

function aplicarTemaNativo(tema: Tema): void {
  if (tema === 'sistema') nativeTheme.themeSource = 'system'
  else if (tema === 'oscuro') nativeTheme.themeSource = 'dark'
  else nativeTheme.themeSource = 'light'
}

function temaEfectivo(prefs: Prefs): Tema {
  if (prefs.tema === 'sistema') {
    return nativeTheme.shouldUseDarkColors ? 'oscuro' : 'claro'
  }
  return prefs.tema
}

function prefsPanel(prefs: Prefs, gastoApiMes: number): PrefsPanel {
  return {
    tema: prefs.tema,
    modoTecla: prefs.modoTecla,
    autoarranque: prefs.autoarranque,
    avisoAceptado: prefs.avisoAceptado,
    reducirMovimiento: prefs.reducirMovimiento,
    teclaDictado: prefs.teclaDictado,
    teclaOrdenes: prefs.teclaOrdenes,
    recordatorioSonido: prefs.recordatorioSonido,
    modoSilencio: prefs.modoSilencio,
    presupuestoApi: prefs.presupuestoApi,
    arranqueHecho: prefs.arranqueHecho,
    gastoApiMes,
    modoCharla: prefs.modoCharla,
    idioma: prefs.idioma,
    cerebroCarpeta: prefs.cerebroCarpeta,
    cerebroIa: prefs.cerebroIa,
    idiomaActivo: IDIOMA_ACTUAL,
    resumirLlamadasAuto: prefs.resumirLlamadasAuto,
    vozEve: prefs.vozEve,
    periodoNumeros: prefs.periodoNumeros,
    pasosOcultos: prefs.pasosOcultos,
  }
}

function mapEvento(e: agenda.Evento): EventoPanel {
  const out: EventoPanel = {
    id: e.id,
    titulo: e.titulo,
    inicio: e.inicio,
    fin: e.fin,
    lugar: e.lugar,
    todo_el_dia: e.todo_el_dia,
  }
  if (e.rrule) out.rrule = e.rrule
  if (e.rrule_texto) out.rrule_texto = e.rrule_texto
  if (e.recordar_min !== undefined) out.recordar_min = e.recordar_min
  if (e.descripcion) out.descripcion = e.descripcion
  if (e.fuente) out.fuente = e.fuente
  return out
}

function mapTarea(t: tareas.Tarea): TareaPanel {
  const out: TareaPanel = {
    id: t.id,
    texto: t.texto,
    hecha: t.hecha,
    vencimiento: t.vencimiento,
    prioridad: t.prioridad,
  }
  if (t.responsable) out.responsable = t.responsable
  if (t.proyecto) out.proyecto = t.proyecto
  if (t.rrule) out.rrule = t.rrule
  if (t.rrule_texto) out.rrule_texto = t.rrule_texto
  if (t.recordar_min !== undefined) out.recordar_min = t.recordar_min
  return out
}

async function estadoAviso(): Promise<AvisoEstado> {
  const prefs = await cargarPrefs(rutas().prefs)
  const pendiente = skipAvisoForAutomation() ? false : avisoPendiente(prefs.avisoAceptado)
  return {
    pendiente,
    version: AVISO_VERSION,
    tabla: PRIVACY_TABLA.map((f) => ({ ...f })),
  }
}

async function estadoClaves(): Promise<ClavesEstado> {
  const c = await leerClaves()
  const cfg = await configIaActual()
  const envG = (process.env.GROQ_API_KEY || '').trim()
  const guardada = (c.iaProveedor || '') === cfg.proveedor
  return {
    cifradas: clavesCifradas(),
    ia: {
      proveedor: cfg.proveedor,
      configurada: iaLista(cfg),
      mascara: cfg.key && cfg.key !== 'sin-clave' ? mascara(cfg.key) : '',
      modelo: guardada ? (c.iaModelo || '') : cfg.modelo,
      url: guardada ? (c.iaUrl || '') : cfg.url,
    },
    groq: envG || (c.groq || '').trim() ? 'configurada' : 'vacía',
    xai: (c.xai || '').trim() ? 'configurada' : 'vacía',
  }
}

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]

function isoDiaLocal(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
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

/** Día local [00:00, 24:00) de `d`. */
function rangoDia(d: Date): [Date, Date] {
  const a = new Date(d)
  a.setHours(0, 0, 0, 0)
  const b = new Date(a)
  b.setDate(b.getDate() + 1)
  return [a, b]
}

/** Eventos de agenda.json mezclados con las ocurrencias del link iCal (solo lectura). */
function conIcal(locales: agenda.Evento[], desde: Date, hasta: Date): agenda.Evento[] {
  const ext: agenda.Evento[] = ical.eventosIcalRango(desde, hasta).map((e) => ({ ...e, creada: '' }))
  return [...locales, ...ext].sort((a, b) => a.inicio.localeCompare(b.inicio))
}

async function hostsExtraActuales(): Promise<string[]> {
  return parsearHostsExtra((await cargarPrefs(rutas().prefs)).icalHostsExtra)
}

/** Baja el iCal si la caché está vencida. No espera: el panel muestra lo que hay. */
function refrescarIcalSegundoPlano(): void {
  void hostsExtraActuales()
    .then((h) => ical.refrescarIcal(false, h))
    .catch(() => undefined)
  void gcal.sincronizarSiHaceFalta().catch(() => undefined)
}

async function estadoPanelIcal(): Promise<EstadoIcalPanel> {
  const e = await ical.estadoIcal()
  return { ...e, hostsExtra: (await cargarPrefs(rutas().prefs)).icalHostsExtra }
}

async function panelInicio(): Promise<PanelInicio> {
  const r = rutas()
  const ahora = new Date()
  refrescarIcalSegundoPlano()
  const [agendaHoy, tareasHoy, hechas, stats, ultimos, gastoMes] = await Promise.all([
    agenda.listar(r.agenda, 'hoy', ahora),
    tareas.listar(r.tareas, 'hoy', ahora),
    tareas.hechasHoy(r.tareas, ahora),
    calcStats({ historialPath: r.historial, ordenesPath: r.ordenes, hoy: ahora }),
    hist.leer(r.historial, 3),
    leerGastoMes(r.uso, ahora, presupuestoMes()),
  ])
  const pendientes = ordenarPorUrgencia(tareasHoy, ahora)
  return {
    saludo: saludo(ahora),
    fecha: fechaLarga(ahora),
    agenda: conIcal([...agendaHoy, ...(await eventosGcalAgenda(...rangoDia(ahora)))], ...rangoDia(ahora)).map(mapEvento),
    tareas: pendientes.slice(0, 4).map(mapTarea),
    tareas_hechas: hechas,
    tareas_total: hechas + pendientes.length,
    stats: {
      palabras_semana: stats.palabras_semana,
      por_dia: stats.por_dia,
      numeros: stats.numeros,
      hay_ordenes: stats.hay_ordenes,
    },
    ultimosDictados: ultimos.map((e) => ({
      texto: e.texto,
      fecha: e.fecha,
      app: e.app || '',
      _i: e._i ?? 0,
    })),
    gasto: {
      usd_hoy: Number(gastoMes.usd) || 0,
      usd_mes: Number(gastoMes.usd_mes) || 0,
      tope_mes: Number(gastoMes.tope_mes) || presupuestoMes(),
      llamadas_hoy: Number(gastoMes.llamadas) || 0,
    },
  }
}

async function panelLexa(): Promise<PanelLexa> {
  const r = rutas()
  const ahora = new Date()
  const prefs = await cargarPrefs(r.prefs)
  const [data, gastoMes] = await Promise.all([
    panelLexaDesdePath(r.ordenes, ahora),
    leerGastoMes(r.uso, ahora, presupuestoMes()),
  ])
  return {
    ...data,
    estado: {
      ...data.estado,
      charla_txt: prefs.modoCharla ? T.LEXA_ENCENDIDO : T.LEXA_APAGADO,
    },
    usd_mes: Number(gastoMes.usd_mes) || 0,
    modoCharla: prefs.modoCharla,
  }
}

async function panelAgenda(vista: 'hoy' | 'semana' | 'mes' = 'semana'): Promise<PanelAgenda> {
  const r = rutas()
  const ahora = new Date()
  const hoyStr = isoDiaLocal(ahora)
  const lun = agenda.semanaLunes(ahora)
  const finSem = new Date(lun)
  finSem.setDate(finSem.getDate() + 7)
  const primerMes = new Date(ahora.getFullYear(), ahora.getMonth(), 1)
  const finMes = new Date(ahora.getFullYear(), ahora.getMonth() + 1, 1)
  const inicioMesGrid = agenda.semanaLunes(primerMes)
  const finMesGrid = new Date(inicioMesGrid)
  finMesGrid.setDate(finMesGrid.getDate() + 42)

  refrescarIcalSegundoPlano()
  const [evHoyL, evSemL, evMesL, proxL, vistaHoy, hechasHoy] = await Promise.all([
    agenda.listar(r.agenda, 'hoy', ahora),
    agenda.eventosRango(r.agenda, lun, finSem),
    agenda.eventosRango(r.agenda, inicioMesGrid, finMesGrid),
    agenda.proximo(r.agenda, ahora),
    tareas.vistaHoy(r.tareas, ahora),
    tareas.hechasHoy(r.tareas, ahora),
  ])
  const [gHoy, gSem, gMes, gProx] = await Promise.all([
    eventosGcalAgenda(...rangoDia(ahora)),
    eventosGcalAgenda(lun, finSem),
    eventosGcalAgenda(inicioMesGrid, finMesGrid),
    eventosGcalAgenda(ahora, new Date(ahora.getTime() + 60 * 86_400_000)),
  ])
  const evHoy = conIcal([...evHoyL, ...gHoy], ...rangoDia(ahora))
  const evSem = conIcal([...evSemL, ...gSem], lun, finSem)
  const evMes = conIcal([...evMesL, ...gMes], inicioMesGrid, finMesGrid)
  const proxIcal = ical
    .eventosIcalRango(ahora, new Date(ahora.getTime() + 60 * 86_400_000))
    .find((e) => new Date(e.inicio).getTime() >= ahora.getTime())
  const proxG = gProx.find((e) => new Date(e.inicio).getTime() >= ahora.getTime()) ?? null
  const proxLocal = proxG && (!proxL || proxG.inicio < proxL.inicio) ? proxG : proxL
  const prox: agenda.Evento | null =
    proxIcal && (!proxLocal || proxIcal.inicio < proxLocal.inicio) ? { ...proxIcal, creada: '' } : proxLocal

  const eventosVista =
    vista === 'hoy' ? evHoy : vista === 'semana' ? evSem : evMes.filter((e) => {
      const d = e.inicio.slice(0, 10)
      return d >= isoDiaLocal(primerMes) && d < isoDiaLocal(finMes)
    })

  const diasSemana = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(lun)
    d.setDate(d.getDate() + i)
    const fecha = isoDiaLocal(d)
    return {
      fecha,
      label: `${T.DIAS_CORTO[i]} ${d.getDate()}`,
      esHoy: fecha === hoyStr,
      eventos: evSem.filter((e) => e.inicio.slice(0, 10) === fecha).map(mapEvento),
    }
  })

  const diasMes = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(inicioMesGrid)
    d.setDate(d.getDate() + i)
    const fecha = isoDiaLocal(d)
    return {
      fecha,
      label: String(d.getDate()),
      esHoy: fecha === hoyStr,
      eventos: evMes.filter((e) => e.inicio.slice(0, 10) === fecha).map(mapEvento),
    }
  })

  const serieSemana = diasSemana.map((d) => d.eventos.length)
  const pendHoy = vistaHoy.hoy.length + vistaHoy.vencidas.length + vistaHoy.sinFecha.length

  return {
    vista,
    pestana: 'calendario',
    eventosHoy: evHoy.map(mapEvento),
    eventosVista: eventosVista.map(mapEvento),
    diasSemana,
    diasMes,
    mesLabel: `${MESES[ahora.getMonth()]} ${ahora.getFullYear()}`,
    proximo: prox ? mapEvento(prox) : null,
    stats: {
      tareasHoy: pendHoy,
      vencidas: vistaHoy.vencidas.length,
      hechasHoy,
      totalDia: pendHoy + hechasHoy,
      eventosSemana: evSem.length,
      serieSemana,
    },
  }
}

async function panelTareas(
  filtro: 'hoy' | 'proximas' | 'hechas' = 'hoy',
  q = '',
): Promise<PanelTareas> {
  const r = rutas()
  const ahora = new Date()
  const hoyStr = isoDiaLocal(ahora)
  let grupos: Array<{ titulo: string; items: TareaPanel[] }> = []
  if (filtro === 'hoy') {
    const v = await tareas.vistaHoy(r.tareas, ahora)
    if (v.vencidas.length) {
      grupos.push({ titulo: `Vencidas · ${v.vencidas.length}`, items: v.vencidas.map(mapTarea) })
    }
    if (v.hoy.length) {
      grupos.push({ titulo: `${T.TAREAS_GRUPO_HOY} · ${v.hoy.length}`, items: v.hoy.map(mapTarea) })
    }
    if (v.sinFecha.length) {
      grupos.push({ titulo: `${T.TAREAS_SIN_FECHA} · ${v.sinFecha.length}`, items: v.sinFecha.map(mapTarea) })
    }
  } else if (filtro === 'proximas') {
    const items = await tareas.listar(r.tareas, 'proximas')
    if (items.length) grupos = [{ titulo: `${T.TAREAS_GRUPO_PROX} · ${items.length}`, items: items.map(mapTarea) }]
  } else {
    const items = await tareas.listar(r.tareas, 'hechas')
    if (items.length) grupos = [{ titulo: `Hechas · ${items.length}`, items: items.map(mapTarea) }]
  }
  if (q.trim()) {
    const n = q
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
    grupos = grupos
      .map((g) => ({
        ...g,
        items: g.items.filter((t) =>
          `${t.texto} ${t.responsable || ''} ${t.proyecto || ''}`
            .normalize('NFD')
            .replace(/\p{M}/gu, '')
            .toLowerCase()
            .includes(n),
        ),
      }))
      .filter((g) => g.items.length)
  }
  const store = await tareas.cargar(r.tareas)
  const hechas = store.items.filter((t) => t.hecha).length
  const total = store.items.length
  void hoyStr
  return { filtro, q, grupos, hechas, total }
}

/** Anota en uso.jsonl el gasto estimado de Groq de un dictado (por palabras). Si falla, no corta el dictado. */
function mapGrab(g: grabaciones.Grabacion, root: string): GrabacionPanel {
  const abs = path.join(root, g.pathRel)
  const out: GrabacionPanel = {
    id: g.id,
    titulo: g.titulo,
    fecha: g.fecha,
    pathRel: g.pathRel,
    fileUrl: pathToFileURL(abs).href,
  }
  if (g.duracionSec != null) out.duracionSec = g.duracionSec
  if (g.bytes != null) out.bytes = g.bytes
  if (g.mime) out.mime = g.mime
  if (g.pistaOtraRel) out.dosPistas = true
  return out
}

function notificar(titulo: string, cuerpo: string, sonido: boolean): void {
  try {
    if (!Notification.isSupported()) return
    const n = new Notification({ title: titulo, body: cuerpo, silent: !sonido })
    n.show()
  } catch {
    /* sin notificaciones */
  }
}

function registroVoz(nivel: string, msg: string): void {
  void appendLog(rutas().log, nivel, msg)
}

let tickRecordatoriosEnCurso = false
/** Recordatorios perdidos mientras la PC dormía, pendientes de avisar al abrir el panel. */
let recordatoriosPerdidos = 0
let vivoEscritoMs = 0

/** Avisa de cada recordatorio una sola vez (marca persistida antes de mostrarlo). */
async function tickRecordatorios(): Promise<void> {
  if (tickRecordatoriosEnCurso) return
  tickRecordatoriosEnCurso = true
  try {
    const r = rutas()
    const prefs = await cargarPrefs(r.prefs)
    const [storeA, storeT, marcas, vivo] = await Promise.all([
      agenda.cargar(r.agenda),
      tareas.cargar(r.tareas),
      leerJson<MarcasRecordatorios>(r.recordatoriosMarcas, {}),
      leerJson<{ ms?: number }>(r.recordatoriosVivo, {}),
    ])
    const ahora = new Date()
    // Desde la última vez viva (la PC pudo dormir): lo que venció ahí y no se avisó, cuenta como perdido.
    const desde = new Date(Number(vivo.ms) || ahora.getTime())
    const perd = perdidosDesde({ eventos: storeA.eventos, tareas: storeT.items, ahora, desde, marcas })
    recordatoriosPerdidos += perd.perdidos.length
    const { disparar, marcas: nuevas } = avisosParaMostrar({
      eventos: storeA.eventos,
      tareas: storeT.items,
      ahora,
      marcas: perd.marcas,
    })
    if (ahora.getTime() - vivoEscritoMs > 60_000) {
      vivoEscritoMs = ahora.getTime()
      await escribirJson(r.recordatoriosVivo, { ms: ahora.getTime() })
    }
    if (disparar.length || perd.perdidos.length || Object.keys(nuevas).length !== Object.keys(marcas).length) {
      await escribirJson(r.recordatoriosMarcas, nuevas)
    }
    for (const a of disparar) {
      notificar(a.titulo, a.cuerpo, sonidoRecordatorio(prefs))
      if (puedeHablar({ plataforma: process.platform, modoSilencio: prefs.modoSilencio, sonido: prefs.recordatorioSonido, automatico: true })) {
        void hablar(a.titulo, MAX_VOZ_RECORDATORIO, registroVoz)
      }
    }
  } finally {
    tickRecordatoriosEnCurso = false
  }
}

export async function bootstrapPrefs(): Promise<Prefs> {
  const r = rutas()
  const prefs = await cargarPrefs(r.prefs)
  // Idioma antes de crear ventanas y menús: LEXA_IDIOMA (pruebas) > ajuste > locale del sistema.
  aplicarIdioma(elegirIdioma({ env: process.env.LEXA_IDIOMA, pref: prefs.idioma, locale: app.getLocale() }))
  aplicarTemaNativo(prefs.tema)
  process.env.LEXA_BOT_BUDGET_USD = formatearEnv(prefs.presupuestoApi)
  if (prefs.autoarranque !== autoarranqueActivo()) {
    configurarAutoarranque(prefs.autoarranque)
  }
  await appendLog(r.log, 'info', `boot v${versionApp()} packaged=${app.isPackaged}`)
  wireAbrir()
  if (tickTimer) clearInterval(tickTimer)
  tickTimer = setInterval(() => {
    void tickRecordatorios()
  }, 20_000)
  void tickRecordatorios()
  return prefs
}

/** Gasto de Claude del mes para el tope (Ajustes › Conexiones). */
async function gastoDelMes(usoPath: string, prefs: Prefs): Promise<number> {
  const gasto = await leerGastoMes(usoPath, new Date(), prefs.presupuestoApi)
  return Number(gasto.usd_mes) || 0
}

/** Una orden escrita o hablada desde el panel: la ejecuta, la anota y deja lista la vuelta atrás. */
async function correrOrden(entrada: string): Promise<OrdenPanelResultado> {
  const r = rutas()
  const pares = await diccionario.leer(r.diccionario)
  const frase = diccionario.aplicar(entrada, pares.pares)
  const cfgA = await configIaActual()
  const { resultado: res, sePuede } = await deshacerOrden.correr([r.tareas, r.agenda], async () =>
    procesarFrase(frase, {
      rutas: { tareasPath: r.tareas, agendaPath: r.agenda },
      aprendidasPath: r.aprendidas,
      agenda: { backend: () => backendAgenda(r.agenda, r.papelera), deshacer: () => pilaDeshacer.deshacer() },
      usarLlm: true,
      llm: { ...iaOpciones(cfgA), permitirRed: iaLista(cfgA), ...(await gastoParaIa(r.uso)), usoPath: r.uso },
    }),
  )
  try {
    await appendJsonl(r.ordenes, { fecha: new Date().toISOString(), frase, intent: res.intent, ok: res.ok, local: res.local })
  } catch {
    /* ignore */
  }
  return { ok: res.ok, texto: res.texto, intent: res.intent, local: res.local, frase, deshacer: sePuede }
}

export function registrarIpc(): void {
  conectarCompu()
  registrarCalendarioYDictado()
  registrarCerebroIpc()
  registrarIpcConexiones()
  registrarIpcActualizacion()
  ipcMain.handle(IPC.tema, async (): Promise<Tema> => {
    const prefs = await cargarPrefs(rutas().prefs)
    return temaEfectivo(prefs)
  })

  ipcMain.handle(IPC.temaSet, async (_e, tema: Tema): Promise<Tema> => {
    const r = rutas()
    const prefs = await cargarPrefs(r.prefs)
    prefs.tema = tema
    await guardarPrefs(r.prefs, prefs)
    aplicarTemaNativo(tema)
    return temaEfectivo(prefs)
  })

  ipcMain.handle(IPC.clavesEstado, async (): Promise<ClavesEstado> => estadoClaves())

  ipcMain.handle(
    IPC.clavesGuardar,
    async (_e, payload: ClavesGuardarPayload): Promise<ClavesGuardarResultado> => {
      const actual = await leerClaves()
      let next = { ...actual }
      if (payload.ia) {
        const r = aplicarGuardadoIa(actual, payload.ia)
        if (!r.ok) return { estado: await estadoClaves(), error: r.error }
        next = { ...next, ...r.claves }
      }
      if (payload.groq !== undefined && String(payload.groq || '').trim()) {
        next.groq = String(payload.groq).trim()
      }
      if (payload.xai !== undefined && String(payload.xai || '').trim()) {
        next.xai = String(payload.xai).trim()
      }
      await guardarClaves(next)
      await appendLog(rutas().log, 'info', 'claves actualizadas (valores no registrados)')
      return { estado: await estadoClaves() }
    },
  )

  ipcMain.handle(
    IPC.clavesProbarIA,
    async (_e, p: { proveedor: string; clave?: string; modelo?: string; url?: string }): Promise<ProbarResultado> => {
      // Sin clave escrita: se prueba la guardada, si es del mismo proveedor (como Linux).
      const c = await leerClaves()
      const clave = (p.clave || '').trim() || (c.iaProveedor === p.proveedor ? c.ia || '' : '')
      return probarIA({ proveedor: p.proveedor, clave, modelo: p.modelo || '', url: p.url || '' }, rutas().uso)
    },
  )

  ipcMain.handle(
    IPC.clavesProbarGroq,
    async (_e, clave: string): Promise<ProbarResultado> => {
      const k = (clave || '').trim() || (await claveGroq())
      return probarGroq(k)
    },
  )

  ipcMain.handle(IPC.clavesConseguir, async (_e, proveedor: string): Promise<boolean> => {
    const url = urlConseguirClave(proveedor)
    if (!url) return false
    try {
      await shell.openExternal(url)
      return true
    } catch {
      return false
    }
  })

  ipcMain.handle(IPC.panelInicio, async (): Promise<PanelInicio> => panelInicio())
  ipcMain.handle(IPC.panelLexa, async (): Promise<PanelLexa> => panelLexa())

  ipcMain.handle(IPC.panelCopiar, async (_e, texto: string): Promise<void> => {
    await clipboard.writeText(String(texto || ''))
  })

  ipcMain.handle(IPC.panelHistorial, async (_e, q?: string): Promise<EntradaHistPanel[]> => {
    const entradas = await hist.leer(rutas().historial)
    const filtradas = hist.buscar(q || '', entradas)
    return filtradas.map((e) => ({
      texto: e.texto,
      fecha: e.fecha,
      app: e.app || '',
      _i: e._i ?? 0,
    }))
  })

  ipcMain.handle(IPC.panelPrefs, async (): Promise<PrefsPanel> => {
    const r = rutas()
    const prefs = await cargarPrefs(r.prefs)
    return prefsPanel(prefs, await gastoDelMes(r.uso, prefs))
  })

  ipcMain.handle(
    IPC.panelPrefsSet,
    async (_e, patch: Partial<PrefsPanel>): Promise<PrefsPanel> => {
      const r = rutas()
      const prefs = await cargarPrefs(r.prefs)
      if (patch.tema) {
        prefs.tema = patch.tema
        aplicarTemaNativo(patch.tema)
      }
      if (patch.modoTecla) prefs.modoTecla = patch.modoTecla
      if (typeof patch.autoarranque === 'boolean') {
        prefs.autoarranque = patch.autoarranque
        configurarAutoarranque(patch.autoarranque)
        await appendLog(r.log, 'info', `autoarranque=${patch.autoarranque}`)
      }
      if (typeof patch.reducirMovimiento === 'boolean') prefs.reducirMovimiento = patch.reducirMovimiento
      if (typeof patch.teclaDictado === 'string' && patch.teclaDictado) prefs.teclaDictado = patch.teclaDictado
      if (typeof patch.teclaOrdenes === 'string' && patch.teclaOrdenes) prefs.teclaOrdenes = patch.teclaOrdenes
      if (typeof patch.recordatorioSonido === 'boolean') prefs.recordatorioSonido = patch.recordatorioSonido
      if (typeof patch.modoSilencio === 'boolean') prefs.modoSilencio = patch.modoSilencio
      if (typeof patch.arranqueHecho === 'boolean') prefs.arranqueHecho = patch.arranqueHecho
      if (typeof patch.presupuestoApi === 'number' && patch.presupuestoApi > 0 && Number.isFinite(patch.presupuestoApi)) {
        prefs.presupuestoApi = patch.presupuestoApi
        process.env.LEXA_BOT_BUDGET_USD = formatearEnv(patch.presupuestoApi)
      }
      if (typeof patch.modoCharla === 'boolean') prefs.modoCharla = patch.modoCharla
      if (patch.idioma === '' || patch.idioma === 'es' || patch.idioma === 'en') prefs.idioma = patch.idioma
      if (typeof patch.cerebroCarpeta === 'string') prefs.cerebroCarpeta = carpetaVaultValida(patch.cerebroCarpeta)
      if (typeof patch.cerebroIa === 'boolean') prefs.cerebroIa = patch.cerebroIa
      if (typeof patch.resumirLlamadasAuto === 'boolean') prefs.resumirLlamadasAuto = patch.resumirLlamadasAuto
      if (typeof patch.vozEve === 'boolean') {
        prefs.vozEve = patch.vozEve
        prefs.voz = patch.vozEve ? 'xai' : 'compu'
      }
      if (patch.periodoNumeros && PERIODOS.includes(patch.periodoNumeros)) prefs.periodoNumeros = patch.periodoNumeros
      if (typeof patch.pasosOcultos === 'boolean') prefs.pasosOcultos = patch.pasosOcultos
      await guardarPrefs(r.prefs, prefs)
      return prefsPanel(prefs, await gastoDelMes(r.uso, prefs))
    },
  )

  ipcMain.handle(IPC.panelBorrarDatos, async () => {
    const r = rutas()
    const res = await borrarMisDatos(r)
    await appendLog(r.log, 'info', `borrarDatos borrados=${res.borrados}`)
    return res
  })

  ipcMain.handle(IPC.panelAvisoEstado, async (): Promise<AvisoEstado> => estadoAviso())

  ipcMain.handle(IPC.panelAvisoAceptar, async (): Promise<AvisoEstado> => {
    const r = rutas()
    const prefs = await cargarPrefs(r.prefs)
    prefs.avisoAceptado = AVISO_VERSION
    await guardarPrefs(r.prefs, prefs)
    await appendLog(r.log, 'info', `aviso aceptado v${AVISO_VERSION}`)
    return estadoAviso()
  })

  ipcMain.handle(IPC.panelVersion, async (): Promise<string> => versionApp())

  ipcMain.handle(IPC.panelReiniciarApp, () => {
    // Relanza con los mismos argumentos; el idioma nuevo se aplica al arrancar.
    setTimeout(() => {
      app.relaunch()
      app.exit(0)
    }, 150)
  })

  ipcMain.handle(IPC.panelRecordatoriosPerdidos, (): number => {
    const n = recordatoriosPerdidos
    recordatoriosPerdidos = 0
    return n
  })

  ipcMain.handle(IPC.panelAbrirLogs, async (): Promise<void> => {
    const dir = app.getPath('userData')
    await appendLog(rutas().log, 'info', 'abrir carpeta de logs')
    await shell.openPath(dir)
  })

  ipcMain.handle(
    IPC.panelAgenda,
    async (_e, vista?: 'hoy' | 'semana' | 'mes'): Promise<PanelAgenda> =>
      panelAgenda(vista === 'hoy' || vista === 'mes' ? vista : 'semana'),
  )

  ipcMain.handle(
    IPC.panelAgendaCrear,
    async (
      _e,
      p: {
        titulo: string
        inicio: string
        fin?: string
        lugar?: string
        todo_el_dia?: boolean
        rrule?: string
        recordar_min?: number | null
      },
    ): Promise<EventoPanel> => {
      if ((await gcal.estado()).conectado) {
        const ev = await gcal.crear({
          titulo: p.titulo,
          inicio: new Date(p.inicio),
          fin: p.fin ? new Date(p.fin) : null,
          lugar: p.lugar ?? '',
          todoElDia: Boolean(p.todo_el_dia),
          recordarMin: p.recordar_min ?? null,
        })
        return mapEvento(aEventoAgenda(ev))
      }
      const r = rutas()
      const opts: agenda.CrearEventoOpts = {
        titulo: p.titulo,
        inicio: p.inicio,
        recordar_min: p.recordar_min ?? null,
      }
      if (p.fin != null) opts.fin = p.fin
      if (p.lugar != null) opts.lugar = p.lugar
      if (p.todo_el_dia != null) opts.todo_el_dia = p.todo_el_dia
      if (p.rrule != null) opts.rrule = p.rrule
      const ev = await agenda.crear(r.agenda, opts)
      return mapEvento(ev)
    },
  )

  ipcMain.handle(
    IPC.panelAgendaActualizar,
    async (_e, id: number, patch: Partial<EventoPanel>): Promise<EventoPanel | null> => {
      if (gcal.esPanelId(Number(id))) {
        const ev = await gcal.actualizar(Number(id), {
          titulo: patch.titulo,
          inicio: patch.inicio ? new Date(patch.inicio) : undefined,
          fin: patch.fin ? new Date(patch.fin) : undefined,
          lugar: patch.lugar,
          descripcion: patch.descripcion,
          todoElDia: patch.todo_el_dia,
          recordarMin: patch.recordar_min,
        })
        return ev ? mapEvento(aEventoAgenda(ev)) : null
      }
      const p: Partial<Omit<agenda.Evento, 'id' | 'creada'>> = {}
      if (patch.titulo != null) p.titulo = patch.titulo
      if (patch.inicio != null) p.inicio = patch.inicio
      if (patch.fin != null) p.fin = patch.fin
      if (patch.lugar != null) p.lugar = patch.lugar
      if (patch.todo_el_dia != null) p.todo_el_dia = patch.todo_el_dia
      if (patch.rrule != null) p.rrule = patch.rrule
      if (patch.rrule_texto != null) p.rrule_texto = patch.rrule_texto
      if (patch.recordar_min !== undefined) p.recordar_min = patch.recordar_min
      if (patch.descripcion != null) p.descripcion = patch.descripcion
      const ev = await agenda.actualizar(rutas().agenda, Number(id), p)
      return ev ? mapEvento(ev) : null
    },
  )

  ipcMain.handle(IPC.panelAgendaDeshacer, async (): Promise<{ ok: boolean; mensaje: string }> => {
    try {
      const hecho = await pilaDeshacer.deshacer()
      return hecho ? { ok: true, mensaje: T.DESHECHO } : { ok: false, mensaje: T.CAL_NADA_DESHACER }
    } catch (e) {
      return { ok: false, mensaje: gcal.mensajeDe(e) }
    }
  })

  ipcMain.handle(IPC.panelAgendaBorrar, async (_e, id: number): Promise<boolean> => {
    if (gcal.esPanelId(Number(id))) return gcal.borrar(Number(id))
    const r = rutas()
    const ev = await agenda.borrar(r.agenda, Number(id))
    if (!ev) return false
    await papelera.tirar(r.papelera, 'evento', { ...ev })
    return true
  })

  ipcMain.handle(
    IPC.panelTareas,
    async (_e, filtro?: 'hoy' | 'proximas' | 'hechas', q?: string): Promise<PanelTareas> =>
      panelTareas(filtro || 'hoy', q || ''),
  )

  ipcMain.handle(IPC.panelTareaCrear, async (_e, texto: string): Promise<TareaPanel> => {
    const r = rutas()
    const parsed = parseTarea(String(texto || ''))
    if (!parsed.ok || !parsed.texto) throw new Error(parsed.aviso || T.ERR_NO_ENTENDI_TAREA)
    const t = await tareas.crear(r.tareas, parsed.texto, {
      vencimiento: parsed.inicio,
      prioridad: parsed.prioridad || 'p2',
    })
    return mapTarea(t)
  })

  ipcMain.handle(
    IPC.panelTareaMarcar,
    async (_e, id: number, hecha: boolean): Promise<TareaPanel | null> => {
      const t = await tareas.marcar(rutas().tareas, Number(id), Boolean(hecha))
      return t ? mapTarea(t) : null
    },
  )

  ipcMain.handle(IPC.panelTareaBorrar, async (_e, id: number): Promise<boolean> => {
    const r = rutas()
    const t = await tareas.borrar(r.tareas, Number(id))
    if (!t) return false
    await papelera.tirar(r.papelera, 'tarea', { ...t })
    return true
  })

  ipcMain.handle(
    IPC.panelTareaActualizar,
    async (_e, id: number, patch: Partial<TareaPanel>): Promise<TareaPanel | null> => {
      const p: Partial<Omit<tareas.Tarea, 'id' | 'creada'>> = {}
      if (patch.texto != null) p.texto = patch.texto
      if (patch.hecha != null) p.hecha = patch.hecha
      if (patch.vencimiento !== undefined) p.vencimiento = patch.vencimiento
      if (patch.prioridad != null) p.prioridad = patch.prioridad
      if (patch.responsable != null) p.responsable = patch.responsable
      if (patch.proyecto != null) p.proyecto = patch.proyecto
      if (patch.rrule != null) p.rrule = patch.rrule
      if (patch.rrule_texto != null) p.rrule_texto = patch.rrule_texto
      if (patch.recordar_min !== undefined) p.recordar_min = patch.recordar_min
      const t = await tareas.actualizar(rutas().tareas, Number(id), p)
      return t ? mapTarea(t) : null
    },
  )

  ipcMain.handle(IPC.panelPapelera, async (): Promise<ItemPapeleraPanel[]> => {
    const items = await papelera.listar(rutas().papelera)
    return items.map((it) => ({
      id: it.id,
      tipo: it.tipo,
      titulo: String(
        (it.payload.texto as string) || (it.payload.titulo as string) || it.tipo,
      ),
      borrada: it.borrada,
    }))
  })

  ipcMain.handle(IPC.panelPapeleraRestaurar, async (_e, id: number): Promise<boolean> => {
    const r = rutas()
    const item = await papelera.restaurar(r.papelera, Number(id))
    if (!item) return false
    if (item.tipo === 'grabacion') {
      await restaurarGrabacion(item.payload)
      return true
    }
    if (item.tipo === 'tarea') {
      const p = item.payload
      await tareas.crear(r.tareas, String(p.texto || 'Tarea'), {
        vencimiento: (p.vencimiento as string | null) ?? null,
        prioridad: String(p.prioridad || 'p2'),
        responsable: String(p.responsable || ''),
        proyecto: String(p.proyecto || ''),
        rrule: String(p.rrule || ''),
        recordar_min: (p.recordar_min as number | null) ?? null,
      })
    } else {
      const p = item.payload
      await agenda.crear(r.agenda, {
        titulo: String(p.titulo || 'Evento'),
        inicio: String(p.inicio || new Date().toISOString()),
        fin: String(p.fin || ''),
        lugar: String(p.lugar || ''),
        todo_el_dia: Boolean(p.todo_el_dia),
        rrule: String(p.rrule || ''),
        recordar_min: (p.recordar_min as number | null) ?? null,
      })
    }
    return true
  })

  ipcMain.handle(IPC.panelPapeleraVaciar, async (): Promise<number> => {
    await borrarAudiosDePapelera()
    return papelera.vaciar(rutas().papelera)
  })

  registrarNotasGrabaciones()
  ipcMain.handle(IPC.panelGrabaciones, async (): Promise<GrabacionPanel[]> => {
    const r = rutas()
    const items = await grabaciones.listar(r.grabacionesIndex)
    return items.map((g) => mapGrab(g, r.grabacionesDir))
  })

  ipcMain.handle(
    IPC.panelGrabacionRenombrar,
    async (_e, id: number, titulo: string): Promise<GrabacionPanel | null> => {
      const r = rutas()
      const g = await grabaciones.renombrar(r.grabacionesIndex, Number(id), titulo)
      return g ? mapGrab(g, r.grabacionesDir) : null
    },
  )

  ipcMain.handle(IPC.panelGrabacionBorrar, async (_e, id: number): Promise<boolean> =>
    mandarGrabacionAPapelera(Number(id)),
  )

  ipcMain.handle(IPC.panelGrabacionExportar, async (_e, id: number): Promise<string | null> => {
    const r = rutas()
    const g = await grabaciones.obtener(r.grabacionesIndex, Number(id))
    if (!g) return null
    const src = path.join(r.grabacionesDir, g.pathRel)
    const { canceled, filePath } = await dialog.showSaveDialog({
      title: T.EXPORTAR_GRAB,
      defaultPath: g.titulo.replace(/[^\w\- ]+/g, '').trim() || 'grabacion.webm',
    })
    if (canceled || !filePath) return null
    await fs.copyFile(src, filePath)
    return filePath
  })

  ipcMain.handle(IPC.panelGrabacionPath, async (_e, id: number): Promise<string | null> => {
    const r = rutas()
    const g = await grabaciones.obtener(r.grabacionesIndex, Number(id))
    if (!g) return null
    return path.join(r.grabacionesDir, g.pathRel)
  })

  ipcMain.handle(IPC.panelBuscar, async (_e, q: string): Promise<HitBuscarPanel[]> => {
    const r = rutas()
    const [ts, storeA, dictados, grabs] = await Promise.all([
      tareas.cargar(r.tareas),
      agenda.cargar(r.agenda),
      hist.leer(r.historial, 80),
      grabaciones.listar(r.grabacionesIndex),
    ])
    const vault = (await cargarPrefs(r.prefs)).cerebroCarpeta
    const notas = vault && (q || '').trim() ? await buscarNotas(vault, q, 6) : []
    return buscar.buscar(q || '', {
      notas: notas.map((n) => ({ titulo: n.titulo, sub: n.rel, path: n.path })),
      tareas: ts.items.map((t) => ({ id: t.id, texto: t.texto, hecha: t.hecha })),
      eventos: storeA.eventos.map((e) => ({ id: e.id, titulo: e.titulo, inicio: e.inicio })),
      dictados: dictados.map((d) => {
        const row: { texto: string; fecha: string; app?: string; _i?: number } = {
          texto: d.texto,
          fecha: d.fecha,
        }
        if (d.app) row.app = d.app
        if (d._i != null) row._i = d._i
        return row
      }),
      grabaciones: grabs.map((g) => ({ id: g.id, titulo: g.titulo, fecha: g.fecha })),
    })
  })

  ipcMain.handle(
    IPC.panelResumenDia,
    async (_e, conIa?: boolean): Promise<{ texto: string; conIa: boolean }> => {
      const r = rutas()
      const ahora = new Date()
      const ayer = new Date(ahora)
      ayer.setDate(ayer.getDate() - 1)
      const [ag, ts, gastoMes] = await Promise.all([
        agenda.listar(r.agenda, 'hoy', ahora),
        tareas.listar(r.tareas, 'hoy'),
        leerGastoMes(r.uso, ayer, presupuestoMes()),
      ])
      let texto = armarResumen({
        agenda: ag,
        tareas: ts,
        gastoUsdAyer: Number(gastoMes.usd) || 0,
        ahora,
      })
      let usoIa = false
      if (conIa) {
        const cfg = await configIaActual()
        const { gastadoMes, presupuestoUsd } = await gastoParaIa(r.uso, ahora)
        if (iaLista(cfg) && (await permitir(presupuestoUsd, gastadoMes))) {
          try {
            const res = await consultarTexto(PROMPT_RESUMEN_IA, texto, {
              ...iaOpciones(cfg),
              clase: 'rapido',
              modelo: MODELO_HAIKU_DEFAULT,
              usoPath: r.uso,
              registrar: true,
              web_search: false,
              privacidad_web: true,
              presupuestoUsd,
            })
            if (res.texto?.trim()) {
              texto = res.texto.trim()
              usoIa = true
            }
          } catch {
            /* queda el texto local */
          }
        }
      }
      return { texto, conIa: usoIa }
    },
  )

  ipcMain.handle(IPC.panelHablarHoy, async (): Promise<boolean> => {
    // Pedido explícito de la persona: se lee aunque esté en "No molestar" (igual que Linux).
    const r = rutas()
    const ahora = new Date()
    const ayer = new Date(ahora)
    ayer.setDate(ayer.getDate() - 1)
    const [ag, ts, gastoMes] = await Promise.all([
      agenda.listar(r.agenda, 'hoy', ahora),
      tareas.listar(r.tareas, 'hoy'),
      leerGastoMes(r.uso, ayer, presupuestoMes()),
    ])
    const texto = armarResumen({ agenda: ag, tareas: ts, gastoUsdAyer: Number(gastoMes.usd) || 0, ahora })
    return hablar(texto, MAX_VOZ_HOY, registroVoz)
  })

  ipcMain.handle(IPC.panelHablarDetener, (): boolean => {
    detenerVoz()
    return true
  })

  ipcMain.handle(
    IPC.panelHablarOrden,
    async (_e, buf: ArrayBuffer, mime: string): Promise<OrdenPanelResultado> => {
      const r = rutas()
      try {
        let frase = ''
        const bytes = Buffer.from(buf)
        const oido = await oir(bytes, mime, 'orden')
        if (!oido.ok) {
          if (
            oido.sinClave &&
            (process.env.LEXA_FAKE_ASR === '1' || process.env.CI === 'true' || process.platform !== 'win32')
          ) {
            frase = 'qué hay en la agenda hoy'
          } else {
            return { ok: false, texto: oido.error }
          }
        } else {
          frase = oido.texto
          // Guardar audio de dictado de órdenes como grabación local
          try {
            const nombre = `orden-${Date.now()}.webm`
            await grabaciones.guardarAudio(r.grabacionesDir, nombre, bytes)
            await grabaciones.crear(r.grabacionesIndex, {
              titulo: `${T.TITULO_ORDEN} ${new Date().toLocaleString(localeIntl())}`,
              pathRel: nombre,
              bytes: bytes.length,
              mime: mime || 'audio/webm',
            })
          } catch {
            /* no bloquear la orden */
          }
        }
        frase = String(frase || '').trim()
        if (!frase) return { ok: false, texto: T.ERR_NO_ENTENDIO_AUDIO }
        return await correrOrden(frase)
      } catch (err) {
        const msg = String(err instanceof Error ? err.message : err)
        await appendLog(r.log, 'error', `hablarOrden: ${msg}`)
        return { ok: false, texto: msg }
      }
    },
  )

  ipcMain.handle(IPC.panelOrdenTexto, async (_e, texto: string): Promise<OrdenPanelResultado> => {
    const frase = String(texto || '').trim().slice(0, 500)
    if (!frase) return { ok: false, texto: T.ERR_NO_ENTENDIO_AUDIO }
    try {
      return await correrOrden(frase)
    } catch (err) {
      const msg = String(err instanceof Error ? err.message : err)
      await appendLog(rutas().log, 'error', `orden escrita: ${msg}`)
      return { ok: false, texto: msg }
    }
  })
  ipcMain.handle(IPC.panelDeshacerOrden, async () => {
    const ok = await deshacerOrden.deshacer()
    return { ok, texto: ok ? T.BARRA_DESHECHO : T.NO_DESHACER }
  })

  ipcMain.handle(IPC.panelAprendidas, async () =>
    (await aprendidas.listar(rutas().aprendidas)).map((a) => ({ frase: a.frase, orden: a.orden })),
  )
  ipcMain.handle(IPC.panelAprendidaBorrar, async (_e, frase: string): Promise<boolean> =>
    aprendidas.borrar(rutas().aprendidas, String(frase || '')),
  )
  ipcMain.handle(IPC.panelEnsenar, async (_e, frase: string, orden: string): Promise<boolean> => {
    await aprendidas.agregar(rutas().aprendidas, frase, orden)
    return true
  })

  ipcMain.handle(IPC.panelCharlaSet, async (_e, on: boolean): Promise<boolean> => {
    const r = rutas()
    const prefs = await cargarPrefs(r.prefs)
    prefs.modoCharla = Boolean(on)
    await guardarPrefs(r.prefs, prefs)
    await charla.setActivo(r.charla, Boolean(on))
    return prefs.modoCharla
  })

  ipcMain.handle(
    IPC.panelCharlaHablar,
    async (_e, texto: string): Promise<{ ok: boolean; texto: string }> => {
      const r = rutas()
      const user = String(texto || '').trim()
      if (!user) return { ok: false, texto: T.CHARLA_DECIME }
      const t = textosDe(idiomaDeFrase(user))
      await charla.appendMensaje(r.charla, 'user', user)
      const cfg = await configIaActual()
      if (!iaLista(cfg)) {
        const fallback =
          t.CHARLA_FALTA_CLAVE
        await charla.appendMensaje(r.charla, 'assistant', fallback)
        return { ok: false, texto: fallback }
      }
      const store = await charla.cargar(r.charla)
      const msgs = charla.armarMensajesParaLlm(store.mensajes.slice(0, -1), user)
      const modelo = store.modelo === 'sonnet' ? MODELO_SONNET_DEFAULT : MODELO_HAIKU_DEFAULT
      try {
        const res = await consultarTexto(charla.SYSTEM_CHARLA, user, {
          ...iaOpciones(cfg),
          clase: store.modelo === 'sonnet' ? 'charla' : 'rapido',
          modelo,
          historial: msgs.slice(0, -1).map((m) => ({ role: m.role, content: m.content })),
          usoPath: r.uso,
          registrar: true,
          web_search: false,
          privacidad_web: true,
        })
        const reply = (res.texto || '').trim() || t.CHARLA_SIN_RESPUESTA
        await charla.appendMensaje(r.charla, 'assistant', reply)
        try {
          await appendJsonl(r.ordenes, {
            fecha: new Date().toISOString(),
            frase: user,
            intent: 'charla',
            ok: true,
            local: false,
            tipo: 'OK-CHARLA',
          })
        } catch {
          /* ignore */
        }
        return { ok: true, texto: reply }
      } catch (e) {
        const msg = String(e instanceof Error ? e.message : e)
        await charla.appendMensaje(r.charla, 'assistant', msg)
        return { ok: false, texto: msg }
      }
    },
  )

  ipcMain.handle(IPC.panelDiccionario, async (): Promise<Array<[string, string]>> =>
    diccionario.listarPares(rutas().diccionario),
  )

  ipcMain.handle(
    IPC.panelDiccionarioSet,
    async (_e, mal: string, bien: string): Promise<void> => {
      await diccionario.setPar(rutas().diccionario, mal, bien)
    },
  )

  ipcMain.handle(IPC.panelDiccionarioBorrar, async (_e, mal: string): Promise<boolean> =>
    diccionario.borrarPar(rutas().diccionario, mal),
  )

  ipcMain.handle(IPC.panelExportarDatos, async (): Promise<string | null> => {
    const r = rutas()
    const { canceled, filePath } = await dialog.showSaveDialog({
      title: T.EXPORTAR_DATOS,
      defaultPath: `lexa-datos-${isoDiaLocal(new Date())}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    })
    if (canceled || !filePath) return null
    const [ag, ts, aprend, dicc, grabs, pap] = await Promise.all([
      agenda.cargar(r.agenda),
      tareas.cargar(r.tareas),
      aprendidas.cargar(r.aprendidas),
      diccionario.leer(r.diccionario),
      grabaciones.cargar(r.grabacionesIndex),
      papelera.cargar(r.papelera),
    ])
    const payload = {
      exportado: new Date().toISOString(),
      agenda: ag,
      tareas: ts,
      aprendidas: aprend,
      diccionario: dicc,
      grabaciones: grabs,
      papelera: pap,
    }
    await fs.writeFile(filePath, JSON.stringify(payload, null, 2), 'utf8')
    return filePath
  })

  ipcMain.handle(IPC.panelParseTarea, async (_e, texto: string) => {
    const p = parseTarea(String(texto || ''))
    return {
      ok: p.ok,
      texto: p.texto,
      aviso: p.aviso,
      prioridad: p.prioridad,
    }
  })

  ipcMain.handle(IPC.panelParseEvento, async (_e, texto: string) => {
    const p = parseEvento(String(texto || ''))
    return {
      ok: p.ok,
      titulo: p.titulo,
      inicio: p.inicio,
      fin: p.fin,
      lugar: p.lugar,
      todo_el_dia: p.todo_el_dia,
      aviso: p.aviso,
    }
  })

  ipcMain.on(IPC.pildoraCancelar, () => {
    if (sesion) sesion.cancelado = true
  })

  ipcMain.handle(
    IPC.grabacionChunk,
    async (_e, buf: ArrayBuffer, mime: string): Promise<DictadoResultado> => {
      const finish = (r: DictadoResultado): DictadoResultado => {
        sesion?.onResultado(r)
        return r
      }
      const postproceso = Boolean(sesion?.postproceso)
      if (sesion?.cancelado) {
        return finish({ ok: false, cancelado: true })
      }
      try {
        const bytes = Buffer.from(buf)
        await appendLog(rutas().log, 'info', `transcribir bytes=${bytes.length} mime=${mime}`)
        const oido = await oir(bytes, mime)
        if (!oido.ok) {
          if (
            oido.sinClave &&
            (process.env.LEXA_FAKE_ASR === '1' || process.env.CI === 'true' || process.platform !== 'win32')
          ) {
            return finish({ ok: true, texto: 'texto de prueba (ASR falso)' })
          }
          return finish({ ok: false, error: oido.error })
        }
        const texto = oido.texto
        if (sesion?.cancelado) return finish({ ok: false, cancelado: true })
        // Indexar grabación de dictado
        try {
          const r = rutas()
          const nombre = `dictado-${Date.now()}.webm`
          await grabaciones.guardarAudio(r.grabacionesDir, nombre, bytes)
          await grabaciones.crear(r.grabacionesIndex, {
            titulo: `${T.TITULO_DICTADO} ${new Date().toLocaleString(localeIntl())}`,
            pathRel: nombre,
            bytes: bytes.length,
            mime: mime || 'audio/webm',
          })
        } catch {
          /* ignore */
        }
        const pares = await diccionario.leer(rutas().diccionario)
        const limpioDic = diccionario.aplicar(texto, pares.pares)
        const limpio = postproceso ? await postprocesarParaDictado(limpioDic) : limpioDic
        await appendLog(rutas().log, 'info', `transcribir ok chars=${limpio.length}`)
        return finish({ ok: true, texto: limpio, oido: texto })
      } catch (err) {
        const msg = String(err instanceof Error ? err.message : err)
        await appendLog(rutas().log, 'error', `transcribir: ${msg}`)
        return finish({ ok: false, error: msg })
      }
    },
  )

}

/** Modelo para el post-proceso del dictado: sin IA lista o sin presupuesto, null (queda lo local). */
async function iaParaDictado(r: ReturnType<typeof rutas>): Promise<((system: string, user: string) => Promise<string>) | null> {
  const cfg = await configIaActual()
  if (!iaLista(cfg)) return null
  const gasto = await leerGastoMes(r.uso, new Date(), presupuestoMes())
  if (!(await permitir(presupuestoMes(), Number(gasto.usd_mes) || 0))) return null
  return async (system, user) => {
    const res = await consultarTexto(system, user, {
      ...iaOpciones(cfg),
      clase: 'rapido',
      modelo: MODELO_HAIKU_DEFAULT,
      usoPath: r.uso,
      registrar: true,
      web_search: false,
      privacidad_web: true,
      presupuestoUsd: presupuestoMes(),
    })
    return res.texto ?? ''
  }
}

/** Atajos, estilos (ventana activa) y IA solo si el estilo lo pide. Si algo falla, el texto tal cual. */
async function postprocesarParaDictado(texto: string): Promise<string> {
  try {
    const r = rutas()
    const [atajos, reglas, ventana] = await Promise.all([
      atajosTexto.listarAtajos(r.atajos),
      estilosDictado.listarReglas(r.reglasEstilo),
      ventanaDelDictado(),
    ])
    const ia = await iaParaDictado(r)
    const res = await postprocesarDictado(texto, { atajos, reglas, ventana, ia })
    return res.texto
  } catch (err) {
    await appendLog(rutas().log, 'error', `postproceso dictado: ${String(err instanceof Error ? err.message : err)}`)
    return texto
  }
}

function registrarCalendarioYDictado(): void {
  void ical
    .cargarCache()
    .then(() => refrescarIcalSegundoPlano())
    .catch(() => undefined)
  ical.iniciarRefresco(hostsExtraActuales)

  registrarGcalIpc(ipcMain, {
    rutas: () => ({ uso: rutas().uso, tareas: rutas().tareas }),
    configIa: configIaActual,
  })
  ipcMain.handle(IPC.panelIcalEstado, async (): Promise<EstadoIcalPanel> => estadoPanelIcal())
  ipcMain.handle(IPC.panelIcalProbar, async (_e, url: string): Promise<ResultadoIcalPanel> => {
    const r = await ical.probarIcal(String(url || ''), conHostDelLink(String(url || ''), await hostsExtraActuales()))
    return { ...r, estado: await estadoPanelIcal() }
  })
  ipcMain.handle(IPC.panelIcalGuardar, async (_e, url: string): Promise<ResultadoIcalPanel> => {
    const antes = await hostsExtraActuales()
    const hosts = conHostDelLink(String(url || ''), antes)
    const r = await ical.guardarIcal(String(url || ''), hosts)
    // El host nuevo queda permitido solo si de verdad era un calendario.
    if (r.ok && hosts.length > antes.length) {
      const p = await cargarPrefs(rutas().prefs)
      p.icalHostsExtra = hosts.join(', ')
      await guardarPrefs(rutas().prefs, p)
    }
    await appendLog(rutas().log, 'info', `calendario iCal ${r.ok ? 'guardado' : 'rechazado'} (valor no registrado)`)
    return { ...r, estado: await estadoPanelIcal() }
  })
  ipcMain.handle(IPC.panelIcalQuitar, async (): Promise<boolean> => {
    await ical.quitarIcal()
    return true
  })
  ipcMain.handle(IPC.panelIcalSincronizar, async (): Promise<EstadoIcalPanel> => {
    await ical.refrescarIcal(true, await hostsExtraActuales())
    return estadoPanelIcal()
  })
  ipcMain.handle(IPC.panelIcalHostsSet, async (_e, hosts: string): Promise<EstadoIcalPanel> => {
    const p = await cargarPrefs(rutas().prefs)
    p.icalHostsExtra = String(hosts || '').slice(0, 300)
    await guardarPrefs(rutas().prefs, p)
    return estadoPanelIcal()
  })

  ipcMain.handle(IPC.panelAtajos, async (): Promise<AtajoPanel[]> => atajosTexto.listarAtajos(rutas().atajos))
  ipcMain.handle(
    IPC.panelAtajosAgregar,
    async (_e, disparador: string, texto: string): Promise<{ ok: boolean; error?: string; atajo?: AtajoPanel }> => {
      try {
        const atajo = await atajosTexto.agregarAtajo(rutas().atajos, String(disparador || ''), String(texto || ''))
        return { ok: true, atajo }
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) }
      }
    },
  )
  ipcMain.handle(IPC.panelAtajosBorrar, async (_e, id: number): Promise<boolean> =>
    atajosTexto.borrarAtajo(rutas().atajos, Number(id)),
  )

  ipcMain.handle(IPC.panelEstilos, async (): Promise<ReglaEstiloPanel[]> => estilosDictado.listarReglas(rutas().reglasEstilo))
  ipcMain.handle(
    IPC.panelEstilosAgregar,
    async (_e, patron: string, estilo: string): Promise<{ ok: boolean; error?: string; regla?: ReglaEstiloPanel }> => {
      try {
        const regla = await estilosDictado.agregarRegla(rutas().reglasEstilo, String(patron || ''), String(estilo || ''))
        return { ok: true, regla }
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) }
      }
    },
  )
  ipcMain.handle(IPC.panelEstilosBorrar, async (_e, id: number): Promise<boolean> =>
    estilosDictado.borrarRegla(rutas().reglasEstilo, Number(id)),
  )

  ipcMain.handle(
    IPC.panelDictadoSimular,
    async (_e, frase: string, ventana?: { clase: string; titulo: string }): Promise<SimulacionDictadoPanel> => {
      const r = rutas()
      const f = String(frase || '')
      const res = await postprocesarDictado(f, {
        atajos: await atajosTexto.listarAtajos(r.atajos),
        reglas: await estilosDictado.listarReglas(r.reglasEstilo),
        ventana: { clase: String(ventana?.clase || ''), titulo: String(ventana?.titulo || '') },
        ia: null,
      })
      return { texto: res.texto, fuente: res.fuente, estilo: res.estilo, cambio: res.texto !== f }
    },
  )
}
