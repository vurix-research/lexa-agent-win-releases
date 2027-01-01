/** Canales IPC tipados entre main y renderer. */

import type { NumerosPeriodo, Periodo } from '../core/periodos'
import type { ProveedorIA } from './proveedores'

export const IPC = {
  pildoraEstado: 'pildora:estado',
  pildoraCancelar: 'pildora:cancelar',
  pildoraListo: 'pildora:listo',
  grabacionIniciar: 'grabacion:iniciar',
  grabacionDetener: 'grabacion:detener',
  grabacionChunk: 'grabacion:chunk',
  tema: 'app:tema',
  temaSet: 'app:tema:set',
  clavesEstado: 'claves:estado',
  clavesGuardar: 'claves:guardar',
  conexionesEstado: 'conexiones:estado',
  conexionesConectar: 'conexiones:conectar',
  conexionesDesconectar: 'conexiones:desconectar',
  conexionesOllama: 'conexiones:ollama',
  conexionesPegar: 'conexiones:pegar',
  conexionesAbrir: 'conexiones:abrir',
  clavesProbarIA: 'claves:probar-ia',
  clavesProbarGroq: 'claves:probar-groq',
  clavesConseguir: 'claves:conseguir',
  panelInicio: 'panel:inicio',
  panelLexa: 'panel:lexa',
  panelHistorial: 'panel:historial',
  panelPrefs: 'panel:prefs',
  panelPrefsSet: 'panel:prefs:set',
  panelBorrarDatos: 'panel:borrar-datos',
  panelListo: 'panel:listo',
  panelAvisoEstado: 'panel:aviso:estado',
  panelAvisoAceptar: 'panel:aviso:aceptar',
  panelVersion: 'panel:version',
  panelReiniciarApp: 'panel:reiniciar-app',
  panelAbrirLogs: 'panel:abrir-logs',
  panelRecordatoriosPerdidos: 'panel:recordatorios:perdidos',
  /** Main -> panel: tarjeta de "Mirá la pantalla" con la miniatura (solo en RAM). */
  panelVisionTarjeta: 'panel:vision:tarjeta',
  /** Panel -> main: la tarjeta se cerró; main borra la miniatura. */
  panelVisionCerrar: 'panel:vision:cerrar',
  panelCopiar: 'panel:copiar',
  panelAgenda: 'panel:agenda',
  panelAgendaCrear: 'panel:agenda:crear',
  panelAgendaActualizar: 'panel:agenda:actualizar',
  panelAgendaBorrar: 'panel:agenda:borrar',
  panelAgendaDeshacer: 'panel:agenda:deshacer',
  panelTareas: 'panel:tareas',
  panelTareaCrear: 'panel:tarea:crear',
  panelTareaMarcar: 'panel:tarea:marcar',
  panelTareaBorrar: 'panel:tarea:borrar',
  panelTareaActualizar: 'panel:tarea:actualizar',
  panelPapelera: 'panel:papelera',
  panelPapeleraRestaurar: 'panel:papelera:restaurar',
  panelPapeleraVaciar: 'panel:papelera:vaciar',
  panelGrabaciones: 'panel:grabaciones',
  panelGrabacionRenombrar: 'panel:grabacion:renombrar',
  panelGrabacionBorrar: 'panel:grabacion:borrar',
  panelGrabacionExportar: 'panel:grabacion:exportar',
  panelGrabacionPath: 'panel:grabacion:path',
  panelNotasObtener: 'panel:notas:obtener',
  panelNotasMisNotas: 'panel:notas:mis-notas',
  panelNotasTranscribir: 'panel:notas:transcribir',
  panelNotasTrozo: 'panel:notas:trozo',
  panelNotasResumir: 'panel:notas:resumir',
  panelNotasTareaMarcar: 'panel:notas:tarea:marcar',
  panelNotasTareasAgregar: 'panel:notas:tareas:agregar',
  panelNotasExportar: 'panel:notas:exportar',
  panelNotasAudio: 'panel:notas:audio',
  panelGrabacionLlamadaGuardar: 'panel:grabacion:llamada:guardar',
  /** Main -> panel: empezar o parar la grabación de llamada (bandeja y atajo). */
  panelGrabacionLlamadaAlternar: 'panel:grabacion:llamada:alternar',
  panelBuscar: 'panel:buscar',
  panelResumenDia: 'panel:resumen-dia',
  panelHablarOrden: 'panel:hablar-orden',
  panelHablarHoy: 'panel:hablar-hoy',
  panelHablarDetener: 'panel:hablar-detener',
  panelEnsenar: 'panel:ensenar',
  panelAprendidas: 'panel:aprendidas',
  panelOrdenTexto: 'panel:orden:texto',
  panelDeshacerOrden: 'panel:orden:deshacer',
  panelAprendidaBorrar: 'panel:aprendida:borrar',
  panelCharlaSet: 'panel:charla:set',
  panelCharlaHablar: 'panel:charla:hablar',
  panelDiccionario: 'panel:diccionario',
  panelDiccionarioSet: 'panel:diccionario:set',
  panelDiccionarioBorrar: 'panel:diccionario:borrar',
  panelExportarDatos: 'panel:exportar-datos',
  cerebroElegir: 'cerebro:elegir',
  diarioEscribir: 'diario:escribir',
  cerebroNotaGuardar: 'cerebro:nota-guardar',
  cerebroNotaOrdenarIa: 'cerebro:nota-ordenar-ia',
  cerebroAbrirNota: 'cerebro:abrir-nota',
  panelParseTarea: 'panel:parse-tarea',
  panelParseEvento: 'panel:parse-evento',
  panelIcalEstado: 'panel:ical:estado',
  panelIcalProbar: 'panel:ical:probar',
  panelIcalGuardar: 'panel:ical:guardar',
  panelIcalQuitar: 'panel:ical:quitar',
  panelIcalSincronizar: 'panel:ical:sincronizar',
  panelIcalHostsSet: 'panel:ical:hosts',
  panelGcalEstado: 'panel:gcal:estado',
  panelGcalCliente: 'panel:gcal:cliente',
  panelGcalConectar: 'panel:gcal:conectar',
  panelGcalDesconectar: 'panel:gcal:desconectar',
  panelGcalSincronizar: 'panel:gcal:sincronizar',
  panelGcalOrdenar: 'panel:gcal:ordenar',
  panelGcalAplicar: 'panel:gcal:aplicar',
  panelGcalCalendarios: 'panel:gcal:calendarios',
  panelGcalElegirCalendarios: 'panel:gcal:elegirCalendarios',
  panelTareasIcs: 'panel:tareas:ics',
  panelAtajos: 'panel:atajos',
  panelAtajosAgregar: 'panel:atajos:agregar',
  panelAtajosBorrar: 'panel:atajos:borrar',
  panelEstilos: 'panel:estilos',
  panelEstilosAgregar: 'panel:estilos:agregar',
  panelEstilosBorrar: 'panel:estilos:borrar',
  panelDictadoSimular: 'panel:dictado:simular',
  actualizacionEstado: 'actualizacion:estado',
  actualizacionBuscar: 'actualizacion:buscar',
  actualizacionInstalar: 'actualizacion:instalar',
  actualizacionCambio: 'actualizacion:cambio',
} as const

export type Tema = 'claro' | 'oscuro' | 'sistema'
export type ModoTecla = 'mantenido' | 'alternado'

export type PildoraEstado = {
  visible: boolean
  titulo: string
  aviso?: string
  grabando: boolean
  cancelable: boolean
  tema: Tema
}

export type DictadoResultado = {
  ok: boolean
  texto?: string
  /** Lo que se transcribió, antes de limpiarlo. Solo para el historial. */
  oido?: string
  error?: string
  cancelado?: boolean
}

/** Proveedor de IA elegido y lo guardado (la clave nunca viaja completa al renderer). */
export type IaEstado = {
  proveedor: '' | ProveedorIA
  configurada: boolean
  mascara: string
  modelo: string
  url: string
}

export type ClavesEstado = {
  ia: IaEstado
  groq: 'configurada' | 'vacía'
  xai: 'configurada' | 'vacía'
  /** false: no hay cifrado del sistema y las claves se guardan sin cifrar. */
  cifradas: boolean
}

export type ClavesGuardarPayload = {
  ia?: { proveedor: string; clave?: string; modelo?: string; url?: string }
  groq?: string
  xai?: string
}

export type ClavesGuardarResultado = {
  estado: ClavesEstado
  error?: string
}

export type ConexionesEstado = {
  cifradas: boolean
  oido: { servicio: string; conectado: boolean }
  cerebro: { servicio: string; conectado: boolean; mascara: string; modelo: string; url: string }
  voz: { servicio: string; conectado: boolean }
  /** Servicios de los que Lexa ya tiene la clave, por bloque. */
  conClave: { oido: string[]; cerebro: string[]; voz: string[] }
}

export type ConectarPedido = {
  rol: 'oido' | 'cerebro' | 'voz'
  servicio: string
  /** Vacía: usa la que Lexa ya tiene. */
  clave?: string
  url?: string
  modelo?: string
}

export type ConexionResultado = { ok: boolean; mensaje: string; estado: ConexionesEstado }

export type ProbarResultado = { ok: boolean; mensaje: string }

export type EventoPanel = {
  id: number
  titulo: string
  inicio: string
  fin: string
  lugar: string
  todo_el_dia: boolean
  rrule?: string
  rrule_texto?: string
  recordar_min?: number | null
  descripcion?: string
  /** 'ical': evento de solo lectura del link iCal. */
  fuente?: 'ical' | 'gcal'
}

export type TareaPanel = {
  id: number
  texto: string
  hecha: boolean
  vencimiento: string | null
  prioridad: string
  responsable?: string
  proyecto?: string
  rrule?: string
  rrule_texto?: string
  recordar_min?: number | null
}

export type EntradaHistPanel = {
  texto: string
  fecha: string
  app: string
  _i: number
}

export type GastoPanel = {
  usd_hoy: number
  usd_mes: number
  tope_mes: number
  llamadas_hoy: number
}

export type StatsPanelIpc = {
  palabras_semana: number
  por_dia: Array<[string, number]>
  numeros: Record<Periodo, NumerosPeriodo>
  hay_ordenes: boolean
}

export type PanelInicio = {
  saludo: string
  fecha: string
  agenda: EventoPanel[]
  tareas: TareaPanel[]
  tareas_hechas: number
  tareas_total: number
  stats: StatsPanelIpc
  ultimosDictados: EntradaHistPanel[]
  gasto: GastoPanel
}

export type PanelLexa = {
  estado: {
    clave: 'activo' | 'inactivo' | 'escuchando'
    texto: string
    dictado_txt: string
    mic_txt: string
    charla_txt: string
  }
  kpis: {
    hoy: number
    mes: number
    resueltas_mes: number
    local_mes: number
    vs_ayer: number
    serie_7: number[]
    hora_pico: number | null
    horas: number[]
  }
  noEntendidas: Array<{ frase: string; n: number }>
  topPedidos: Array<{ frase: string; n: number }>
  heatmap: number[][]
  aciertoSemanas: Array<{ lunes: string; pct: number; n: number }>
  resolucion: { local: number; ia: number; charla: number; fallo: number }
  ultimas: Array<{ fecha: string; frase: string; tipo: string }>
  usd_mes: number
  modoCharla: boolean
}

export type PrefsPanel = {
  tema: Tema
  modoTecla: ModoTecla
  autoarranque: boolean
  avisoAceptado: number
  reducirMovimiento: boolean
  teclaDictado: string
  teclaOrdenes: string
  recordatorioSonido: boolean
  modoSilencio: boolean
  /** Tope mensual de la API en USD. */
  presupuestoApi: number
  arranqueHecho: boolean
  /** USD gastados en Claude este mes (uso.jsonl). */
  gastoApiMes: number
  modoCharla: boolean
  /** Idioma guardado ('' = automático). */
  idioma: '' | 'es' | 'en'
  /** Idioma que está en uso ahora (cambia al reiniciar). */
  idiomaActivo: 'es' | 'en'
  /** Carpeta de Obsidian elegida ('' = ninguna). */
  cerebroCarpeta: string
  /** Clasificar notas con IA (propuesta de título, etiquetas y carpeta). Apagado por defecto. */
  cerebroIa: boolean
  /** Grabaciones: resumir solo al terminar la transcripción (apagado por defecto). */
  resumirLlamadasAuto: boolean
  /** Voz premium Eve (xAI) en vez de la voz de Windows. Apagada por defecto. */
  vozEve: boolean
  /** Inicio: período elegido en «Tus números». */
  periodoNumeros: Periodo
  /** Inicio: «Primeros pasos» ocultado a mano. */
  pasosOcultos: boolean
}

export type FilaPrivacidadIpc = {
  feature: string
  provider: string
  what: string
  when: string
}

/** Estado de las actualizaciones automáticas (electron-updater, GitHub). */
export type ActualizacionEstado = {
  estado: 'desarrollo' | 'reposo' | 'buscando' | 'bajando' | 'lista' | 'al_dia' | 'sin_conexion'
  version: string
  nueva: string
  progreso: number
}

export type AvisoEstado = {
  pendiente: boolean
  version: number
  tabla: FilaPrivacidadIpc[]
}

export type PanelAgenda = {
  vista: 'hoy' | 'semana' | 'mes'
  pestana: 'calendario' | 'tareas'
  eventosHoy: EventoPanel[]
  eventosVista: EventoPanel[]
  diasSemana: Array<{ fecha: string; label: string; esHoy: boolean; eventos: EventoPanel[] }>
  diasMes: Array<{ fecha: string; label: string; esHoy: boolean; eventos: EventoPanel[] }>
  mesLabel: string
  proximo: EventoPanel | null
  stats: {
    tareasHoy: number
    vencidas: number
    hechasHoy: number
    totalDia: number
    eventosSemana: number
    serieSemana: number[]
  }
}

export type PanelTareas = {
  filtro: 'hoy' | 'proximas' | 'hechas'
  q: string
  grupos: Array<{ titulo: string; items: TareaPanel[] }>
  hechas: number
  total: number
}

export type GrabacionPanel = {
  id: number
  titulo: string
  fecha: string
  pathRel: string
  duracionSec?: number
  bytes?: number
  mime?: string
  fileUrl?: string
  /** Tiene pista de sistema: el reproductor debe sonar las dos (mezcladas). */
  dosPistas?: boolean
}

/** Propuesta de la IA para una nota rápida (título, etiquetas y carpeta del Inbox u otra). */
export type PropuestaNotaPanel = {
  titulo: string
  etiquetas: string[]
  carpeta: string
}

export type HitBuscarPanel = {
  tipo: string
  id: string
  titulo: string
  sub: string
  pagina?: string
  pestana?: string | null
  accion?: string
}

export type ItemPapeleraPanel = {
  id: number
  tipo: 'tarea' | 'evento' | 'grabacion'
  titulo: string
  borrada: string
}

export type OrdenPanelResultado = {
  ok: boolean
  texto: string
  intent?: string
  local?: boolean
  /** La frase que se entendió. */
  frase?: string
  /** Se puede volver atrás lo que cambió. */
  deshacer?: boolean
}

export type LexaApi = {
  onPildoraEstado: (cb: (e: PildoraEstado) => void) => () => void
  cancelarDictado: () => void
  enviarAudio: (buf: ArrayBuffer, mime: string) => Promise<DictadoResultado>
  /** Idioma con el que arrancó la app (es | en). */
  idioma: 'es' | 'en'
  /** Reinicia Lexa (para aplicar el idioma nuevo). */
  reiniciarApp: () => Promise<void>
  getTema: () => Promise<Tema>
  setTema: (tema: Tema) => Promise<Tema>
  getClavesEstado: () => Promise<ClavesEstado>
  conexionesEstado: () => Promise<ConexionesEstado>
  conectar: (p: ConectarPedido) => Promise<ConexionResultado>
  desconectar: (rol: ConectarPedido['rol']) => Promise<ConexionesEstado>
  modelosOllama: () => Promise<string[] | null>
  pegarClave: () => Promise<string>
  abrirPaginaClave: (servicio: string) => Promise<boolean>
  guardarClaves: (p: ClavesGuardarPayload) => Promise<ClavesGuardarResultado>
  probarIA: (p: { proveedor: string; clave?: string; modelo?: string; url?: string }) => Promise<ProbarResultado>
  probarGroq: (clave: string) => Promise<ProbarResultado>
  conseguirClave: (proveedor: string) => Promise<boolean>
  getPanelInicio: () => Promise<PanelInicio>
  getPanelLexa: () => Promise<PanelLexa>
  getHistorial: (q?: string) => Promise<EntradaHistPanel[]>
  getPrefs: () => Promise<PrefsPanel>
  setPrefs: (p: Partial<PrefsPanel>) => Promise<PrefsPanel>
  borrarDatos: () => Promise<{ borrados: number }>
  getAvisoEstado: () => Promise<AvisoEstado>
  aceptarAviso: () => Promise<AvisoEstado>
  getVersion: () => Promise<string>
  getActualizacion: () => Promise<ActualizacionEstado>
  buscarActualizacion: () => Promise<ActualizacionEstado>
  instalarActualizacion: () => Promise<void>
  onActualizacion: (cb: (e: ActualizacionEstado) => void) => () => void
  abrirCarpetaLogs: () => Promise<void>
  /** Se llama cuando main pide mostrar la tarjeta de "Mirá la pantalla". Devuelve quitar el oyente. */
  onTarjetaVision: (cb: (t: TarjetaVisionPanel) => void) => () => void
  /** La tarjeta se cerró: main borra la miniatura de la RAM. */
  cerrarTarjetaVision: () => void
  /** Recordatorios que se perdieron mientras la PC dormía (una vez por apertura). */
  reclamarRecordatoriosPerdidos: () => Promise<number>
  copiarTexto: (texto: string) => Promise<void>
  getAgenda: (vista?: 'hoy' | 'semana' | 'mes') => Promise<PanelAgenda>
  crearEvento: (p: {
    titulo: string
    inicio: string
    fin?: string
    lugar?: string
    todo_el_dia?: boolean
    rrule?: string
    recordar_min?: number | null
  }) => Promise<EventoPanel>
  actualizarEvento: (id: number, patch: Partial<EventoPanel>) => Promise<EventoPanel | null>
  borrarEvento: (id: number) => Promise<boolean>
  getTareas: (filtro?: 'hoy' | 'proximas' | 'hechas', q?: string) => Promise<PanelTareas>
  crearTarea: (texto: string) => Promise<TareaPanel>
  marcarTarea: (id: number, hecha: boolean) => Promise<TareaPanel | null>
  borrarTarea: (id: number) => Promise<boolean>
  actualizarTarea: (id: number, patch: Partial<TareaPanel>) => Promise<TareaPanel | null>
  getPapelera: () => Promise<ItemPapeleraPanel[]>
  restaurarPapelera: (id: number) => Promise<boolean>
  vaciarPapelera: () => Promise<number>
  getGrabaciones: () => Promise<GrabacionPanel[]>
  renombrarGrabacion: (id: number, titulo: string) => Promise<GrabacionPanel | null>
  borrarGrabacion: (id: number) => Promise<boolean>
  exportarGrabacion: (id: number) => Promise<string | null>
  pathGrabacion: (id: number) => Promise<string | null>
  /** Notas, transcripción y resumen de una grabación (src/core/llamadas.ts). */
  notasGrabacion: (id: number) => Promise<NotasPanel>
  guardarMisNotas: (id: number, texto: string) => Promise<NotasPanel>
  transcribirGrabacion: (id: number, confirmado?: boolean) => Promise<ResultadoNotasPanel>
  enviarTrozoGrabacion: (
    id: number,
    indice: number,
    total: number,
    offsetSeg: number,
    wav: ArrayBuffer,
    pista?: 'yo' | 'otra',
  ) => Promise<ResultadoNotasPanel>
  resumirGrabacion: (id: number) => Promise<ResultadoNotasPanel>
  marcarTareaGrabacion: (id: number, tareaId: number, hecha: boolean) => Promise<NotasPanel | null>
  agregarTareasGrabacion: (id: number, tareaIds: number[]) => Promise<ResultadoNotasPanel>
  exportarNotasGrabacion: (id: number, formato: 'md' | 'pdf') => Promise<string | null>
  /** Bytes del audio de una grabación (para partirlo en trozos en la renderer). */
  /** pista 'otra' = la pista del sistema (null si la grabación no tiene). */
  audioGrabacion: (id: number, pista?: 'yo' | 'otra') => Promise<Uint8Array | null>
  /** Guarda una llamada en dos pistas (otra puede ser null: solo micrófono). Devuelve el id. */
  guardarGrabacionLlamada: (yo: ArrayBuffer, otra: ArrayBuffer | null, mime: string, duracionSec: number) => Promise<number>
  /** Se llama cuando la bandeja o el atajo piden grabar o parar una llamada. Devuelve quitar el oyente. */
  onAlternarGrabacionLlamada: (cb: () => void) => () => void
  buscarGlobal: (q: string) => Promise<HitBuscarPanel[]>
  resumenDia: (conIa?: boolean) => Promise<{ texto: string; conIa: boolean }>
  hablarOrden: (audio: ArrayBuffer, mime: string) => Promise<OrdenPanelResultado>
  /** Lee el resumen del día en voz (SAPI, solo Windows). */
  hablarHoy: () => Promise<boolean>
  /** Corta la voz en curso. */
  detenerVoz: () => Promise<boolean>
  ensenar: (frase: string, orden: string) => Promise<boolean>
  ordenTexto: (texto: string) => Promise<OrdenPanelResultado>
  deshacerOrden: () => Promise<{ ok: boolean; texto: string }>
  getAprendidas: () => Promise<Array<{ frase: string; orden: string }>>
  borrarAprendida: (frase: string) => Promise<boolean>
  setModoCharla: (on: boolean) => Promise<boolean>
  charlaHablar: (texto: string) => Promise<{ ok: boolean; texto: string }>
  getDiccionario: () => Promise<Array<[string, string]>>
  setDiccionarioPar: (mal: string, bien: string) => Promise<void>
  borrarDiccionarioPar: (mal: string) => Promise<boolean>
  exportarDatos: () => Promise<string | null>
  elegirCarpetaCerebro: () => Promise<string | null>
  escribirDiarioHoy: () => Promise<{ ok: boolean; texto: string }>
  guardarNotaCerebro: (texto: string, propuesta?: PropuestaNotaPanel | null) => Promise<{ ok: boolean; texto: string }>
  ordenarNotaCerebro: (
    texto: string,
  ) => Promise<{ ok: boolean; texto: string; propuesta: PropuestaNotaPanel | null }>
  abrirNotaCerebro: (ruta: string) => Promise<boolean>
  parseTarea: (texto: string) => Promise<{ ok: boolean; texto: string; aviso: string; prioridad: string }>
  parseEvento: (texto: string) => Promise<{
    ok: boolean
    titulo: string
    inicio: string | null
    fin: string | null
    lugar: string
    todo_el_dia: boolean
    aviso: string
  }>
  icalEstado: () => Promise<EstadoIcalPanel>
  icalProbar: (url: string) => Promise<ResultadoIcalPanel>
  icalGuardar: (url: string) => Promise<ResultadoIcalPanel>
  icalQuitar: () => Promise<boolean>
  icalSincronizar: () => Promise<EstadoIcalPanel>
  icalSetHosts: (hosts: string) => Promise<EstadoIcalPanel>
  gcalEstado: () => Promise<EstadoGcalPanel>
  gcalGuardarCliente: (clientId: string, clientSecret: string) => Promise<EstadoGcalPanel>
  gcalConectar: () => Promise<ResultadoGcalPanel>
  gcalDesconectar: () => Promise<EstadoGcalPanel>
  gcalSincronizar: () => Promise<EstadoGcalPanel>
  gcalOrdenar: (conIa: boolean, confirmado: boolean) => Promise<OrdenGcalPanel>
  gcalAplicar: (ids: string[]) => Promise<number>
  agendaDeshacer: () => Promise<{ ok: boolean; mensaje: string }>
  gcalCalendarios: () => Promise<CalendariosGcalPanel>
  gcalElegirCalendarios: (ids: string[], escritura: string) => Promise<EstadoGcalPanel>
  exportarTareasIcs: () => Promise<{ ok: boolean; mensaje: string; ruta: string | null }>
  getAtajos: () => Promise<AtajoPanel[]>
  agregarAtajo: (disparador: string, texto: string) => Promise<{ ok: boolean; error?: string; atajo?: AtajoPanel }>
  borrarAtajo: (id: number) => Promise<boolean>
  getEstilos: () => Promise<ReglaEstiloPanel[]>
  agregarEstilo: (patron: string, estilo: string) => Promise<{ ok: boolean; error?: string; regla?: ReglaEstiloPanel }>
  borrarEstilo: (id: number) => Promise<boolean>
  simularDictado: (frase: string, ventana?: { clase: string; titulo: string }) => Promise<SimulacionDictadoPanel>
}

export type EstadoGcalPanel = {
  conectado: boolean
  cuenta: string
  clienteGuardado: boolean
  ultimaSync: number | null
  offline: boolean
  ultimoError: string
}

export type CalendariosGcalPanel = {
  lista: Array<{ id: string; nombre: string; primario: boolean; puedeEscribir: boolean }>
  elegidos: string[]
  escritura: string
  aviso: string
}

export type ResultadoGcalPanel = { ok: boolean; mensaje: string; estado: EstadoGcalPanel }

export type PropuestaGcalPanel = {
  id: string
  tipo: string
  texto: string
  accion: 'borrar' | 'revisar'
  ia?: boolean | undefined
}

export type OrdenGcalPanel = {
  propuestas: PropuestaGcalPanel[]
  aviso: string
  costo: number
  pideConfirmar: boolean
}

export type EstadoIcalPanel = {
  conectado: boolean
  host: string
  ultimaSync: number | null
  eventos: number
  ultimoError: string
  hostsExtra: string
}

export type ResultadoIcalPanel = { ok: boolean; mensaje: string; n: number; estado?: EstadoIcalPanel }

export type AtajoPanel = { id: number; disparador: string; texto: string }

export type ReglaEstiloPanel = { id: number; patron: string; estilo: string }

export type SimulacionDictadoPanel = {
  texto: string
  fuente: 'atajo' | 'ia' | 'local'
  estilo: string
  cambio: boolean
}

/** Notas de una grabación para el panel (src/core/llamadas.ts + estado de la IA). */
export type NotasPanel = {
  grabacionId: number
  estado: 'nueva' | 'transcrita' | 'sin_voz' | 'resumida' | 'error'
  misNotas: string
  /** quien: "Yo" / "Otra persona" (o Me / Other person) cuando hay dos pistas. */
  transcripcion: Array<{ t: number; marca: string; texto: string; quien?: string }> | null
  transcritaEn: string | null
  tipo: '' | 'clase' | 'llamada'
  titulo: string
  resumen: string
  decisiones: string[]
  tareas: Array<{ id: number; texto: string; responsable: string; hecha: boolean; agregada: boolean }>
  resumidaEn: string | null
  error: string
  /** Hay IA configurada (Ajustes › Conexiones). */
  iaLista: boolean
  /** Ajustes › Grabaciones: resumir solo al terminar la transcripción. */
  resumirAuto: boolean
  /** La grabación tiene dos pistas (micrófono + sistema), así que sí sabemos quién habló. */
  dosPistas: boolean
}

/** Tarjeta de "Mirá la pantalla": la miniatura es JPEG base64 y vive en RAM hasta cerrar la tarjeta. */
export type TarjetaVisionPanel = {
  pregunta: string
  texto: string
  miniatura: string
}

export type ResultadoNotasPanel = {
  ok: boolean
  error?: string
  /** El costo estimado de Groq pasa de USD 0,05: la renderer pregunta y vuelve a pedir con confirmado. */
  pideConfirmar?: boolean
  costoEstimado?: number
  /** El audio es largo: la renderer lo parte en trozos y llama a enviarTrozoGrabacion. */
  necesitaTrozos?: boolean
  notas?: NotasPanel
  agregadas?: number
}
