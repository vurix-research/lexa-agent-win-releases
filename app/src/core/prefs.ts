/** Preferencias del panel (tema, teclas, autoarranque, aviso). JSON atómico. */
import { leerJson, escribirJson } from './store.js'
import type { Tema } from '../shared/ipc.js'
import { DEFECTO_USD } from './presupuesto.js'
import { normalizarIdioma } from './textos.js'
import { carpetaVaultValida } from './obsidian.js'
import { PERIODOS, type Periodo } from './periodos.js'
export { sonidoRecordatorio } from './recordatorioSonido.js'

export type ModoTecla = 'mantenido' | 'alternado'

export type Prefs = {
  v: 1
  tema: Tema
  modoTecla: ModoTecla
  autoarranque: boolean
  /** Versión del aviso de primer arranque aceptada (0 = nunca). */
  avisoAceptado: number
  reducirMovimiento: boolean
  teclaDictado: string
  teclaOrdenes: string
  recordatorioSonido: boolean
  /** No molestar: sin sonido de recordatorios ni avisos hablados. No borra recordatorioSonido. */
  modoSilencio: boolean
  /** Tope mensual de la API en USD (Ajustes › Conexiones). */
  presupuestoApi: number
  /** Primer arranque recorrido o salteado (Ajustes › General lo reabre). */
  arranqueHecho: boolean
  modoCharla: boolean
  /** Dominios extra permitidos para el link iCal (Ajustes › Calendario), separados por coma. */
  icalHostsExtra: string
  /** Idioma elegido en Ajustes › General: '' = automático (locale del sistema). Se aplica al reiniciar. */
  idioma: '' | 'es' | 'en'
  /** Carpeta de Obsidian (vault) para notas y diario. '' = ninguna. */
  cerebroCarpeta: string
  /** Clasificar notas con IA (Ajustes › General). Apagado por defecto. */
  cerebroIa: boolean
  /** Grabaciones: resumir con la IA en cuanto termina la transcripción (Ajustes › Grabaciones). Apagado por defecto. */
  resumirLlamadasAuto: boolean
  /** Voz premium xAI «Eve» para hablar (Ajustes › Conexiones). Apagada: voz de Windows. */
  vozEve: boolean
  /** Quién pasa tu voz a texto (Ajustes › Conexiones › Oído). */
  oido: 'groq' | 'openai' | 'eleven'
  /** Con qué voz contesta: la de Windows ('compu'), xAI o ElevenLabs. vozEve sigue siendo voz === 'xai'. */
  voz: 'compu' | 'xai' | 'eleven'
  /** Calendarios de Google que se muestran en la Agenda (ids). Vacío = solo el principal. */
  gcalCalendarios: string[]
  /** Calendario de Google donde se crean eventos (id). Vacío = el principal. */
  gcalEscritura: string
  /** Inicio: período elegido en «Tus números». */
  periodoNumeros: Periodo
  /** Inicio: «Primeros pasos» ocultado a mano. */
  pasosOcultos: boolean
}

export const PREFS_DEFAULT: Prefs = {
  v: 1,
  tema: 'sistema',
  modoTecla: 'mantenido',
  autoarranque: false,
  avisoAceptado: 0,
  reducirMovimiento: false,
  teclaDictado: 'ControlRight',
  teclaOrdenes: 'F12',
  recordatorioSonido: true,
  modoSilencio: false,
  presupuestoApi: DEFECTO_USD,
  arranqueHecho: false,
  modoCharla: false,
  icalHostsExtra: '',
  idioma: '',
  cerebroCarpeta: '',
  cerebroIa: false,
  resumirLlamadasAuto: false,
  vozEve: false,
  oido: 'groq',
  voz: 'compu',
  gcalCalendarios: [],
  gcalEscritura: '',
  periodoNumeros: 'semana',
  pasosOcultos: false,
}

export async function cargarPrefs(path: string): Promise<Prefs> {
  const raw = await leerJson<Partial<Prefs>>(path, PREFS_DEFAULT)
  return {
    v: 1,
    tema: raw.tema === 'claro' || raw.tema === 'oscuro' || raw.tema === 'sistema' ? raw.tema : 'sistema',
    modoTecla: raw.modoTecla === 'alternado' ? 'alternado' : 'mantenido',
    autoarranque: Boolean(raw.autoarranque),
    avisoAceptado: typeof raw.avisoAceptado === 'number' && raw.avisoAceptado >= 0 ? raw.avisoAceptado : 0,
    reducirMovimiento: Boolean(raw.reducirMovimiento),
    teclaDictado: typeof raw.teclaDictado === 'string' && raw.teclaDictado ? raw.teclaDictado : 'ControlRight',
    teclaOrdenes: typeof raw.teclaOrdenes === 'string' && raw.teclaOrdenes ? raw.teclaOrdenes : 'F12',
    recordatorioSonido: raw.recordatorioSonido !== false,
    modoSilencio: Boolean(raw.modoSilencio),
    arranqueHecho: Boolean(raw.arranqueHecho),
    presupuestoApi: typeof raw.presupuestoApi === 'number' && raw.presupuestoApi > 0 && Number.isFinite(raw.presupuestoApi)
      ? raw.presupuestoApi
      : DEFECTO_USD,
    modoCharla: Boolean(raw.modoCharla),
    icalHostsExtra: typeof raw.icalHostsExtra === 'string' ? raw.icalHostsExtra.slice(0, 300) : '',
    idioma: normalizarIdioma(raw.idioma),
    cerebroCarpeta: carpetaVaultValida(raw.cerebroCarpeta),
    cerebroIa: Boolean(raw.cerebroIa),
    resumirLlamadasAuto: Boolean(raw.resumirLlamadasAuto),
    // Antes solo existía el interruptor de Eve: quien lo tenía prendido sigue con xAI.
    vozEve: raw.voz === undefined ? Boolean(raw.vozEve) : raw.voz === 'xai',
    oido: raw.oido === 'openai' || raw.oido === 'eleven' ? raw.oido : 'groq',
    voz: raw.voz === 'xai' || raw.voz === 'eleven' ? raw.voz : raw.voz === undefined && raw.vozEve ? 'xai' : 'compu',
    gcalCalendarios: Array.isArray(raw.gcalCalendarios)
      ? raw.gcalCalendarios.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 300).slice(0, 50)
      : [],
    gcalEscritura: typeof raw.gcalEscritura === 'string' ? raw.gcalEscritura.slice(0, 300) : '',
    periodoNumeros: raw.periodoNumeros && PERIODOS.includes(raw.periodoNumeros) ? raw.periodoNumeros : 'semana',
    pasosOcultos: Boolean(raw.pasosOcultos),
  }
}

export async function guardarPrefs(path: string, prefs: Prefs): Promise<void> {
  await escribirJson(path, { ...prefs, v: 1 })
}

