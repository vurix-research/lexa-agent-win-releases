/**
 * Reglas locales nivel 0: clasificar intención sin red.
 * Orden alineado con lexa_bot.nivel0 + voz_clave (flow/agenda) + clima + hora/abrir.
 */
import { pedidoCompu } from './compu.js'
import { parecePedidoClima, extraerCiudad } from '../clima.js'
import { pareceAbrir, resolverAbrir, LISTA_BLANCA } from '../abrir.js'
import { clasificarIngles, limpiarIngles } from './ingles.js'
import { idiomaDeFrase } from '../idioma.js'
import type { Idioma } from '../textos.js'
import type { IntencionMatch } from './tipos.js'

function strip(s: string): string {
  return (s || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\w\s:,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const RE_HORA =
  /^(?:(?:que|cual)\s+)?hora(?:\s+es(?:\s+ta)?)?$|^(?:decime|dime|mostra(?:me)?)\s+la\s+hora$|^what\s+time(?:\s+is\s+it)?$/
const RE_FECHA =
  /^(?:(?:que|cual)\s+)?(?:fecha|dia)(?:\s+es(?:\s+hoy)?)?$|^(?:decime|dime)\s+(?:la\s+)?fecha$|^(?:a\s+)?que\s+dia\s+(?:estamos|es\s+hoy)$|^what(?:'?s|\s+is)\s+(?:the\s+)?date$/

/** Listar: preguntas / «agenda de hoy|mañana», no «agendá X mañana». */
const RE_HOY_AGENDA =
  /\bwhat\s+do\s+i\s+have\s+today\b|\bwhat\s+s\s+on\s+my\s+(?:calendar|agenda)\b|\b(?:agenda|calendario)\s+de\s+hoy\b|\bque\s+tengo\s+hoy\b|\bhoy\s+que\s+tengo\b|\bque\s+(?:tengo|hay)\s+(?:en\s+)?(?:la\s+)?(?:agenda|calendario)(?:\s+hoy)?\b|\beventos?\s+de\s+hoy\b|\bque\s+tengo\s+hoy\s+en\s+la\s+agenda\b/
const RE_MANANA_AGENDA =
  /\bwhat\s+do\s+i\s+have\s+tomorrow\b|\b(?:agenda|calendario)\s+de\s+manana\b|\bque\s+tengo\s+manana\b|\bmanana\s+que\s+tengo\b|\beventos?\s+de\s+manana\b/
/** Verbo de crear (no el sustantivo «agenda» / «agenda de…»). */
const RE_CREAR_EV =
  /\b(agendar|agendame|agendalo|agendala|agendo|agende|anot\w*|agreg\w*|pone(?:me|le)?|pon|crear?\s+evento|nuevo\s+evento|schedul\w*|book\w*|set\s+up\s+(?:a\s+)?(?:meeting|call))\b|^agenda\s+(?!de\b)/
const RE_CTX_CAL = /\b(?:calendario|calendar|agenda|evento|eventos|cita|citas|reunion|reuniones|meeting|meetings|appointment|event|events)\b/

const RE_LISTAR_TAREAS =
  /^(?:(?:mis|las)\s+)?tareas(?:\s+(?:de\s+)?(?:hoy|manana|proximas?))?$|^(?:que|cuales)\s+tareas\s+(?:tengo|hay)|^(?:mostra|mostrame|lista|listame|decime|lee|leeme)\s+(?:las\s+|mis\s+)?tareas|^lista\s+de\s+tareas$|^(?:que|cuales)\s+(?:tengo|hay)\s+para\s+(?:hoy|manana)$/

const RE_CREAR_TAREA =
  /\b(anot\w*|agreg\w*|cre\w*|nueva|pone\w*|apunta\w*|suma\w*)\b.*\btarea\b|\btarea\b.*\b(anot|agreg|cre|nueva)|\b(?:que\s+)?tengo que\b|\bnueva\s+tarea\b/

const RE_COMPLETAR_A =
  /^(?:marca\w*|tacha\w*|completa\w*)\s+(?:como\s+)?(?:hecha|hecho|listo)\s+(.+)$/
const RE_COMPLETAR_B =
  /^(?:marca\w*|tacha\w*)\s+(?:la\s+)?(?:tarea\s+)?(.+?)\s+(?:como\s+)?(?:hecha|hecho|listo)$/
const RE_COMPLETAR_C =
  /^(?:ya\s+(?:hice|termine|esta)\s+)(?:la\s+)?(?:tarea\s+)?(?:de\s+|del\s+)?(.+)$/
const RE_COMPLETAR_D = /^(?:tacha\w*)\s+(.+)$/

const RE_VERBO_EN = /^(?:open|launch|start|go to|show me|pull up|bring up|put on|play)\b/

const RE_ABRIR_CAL =
  /^(?:abri\w*|open)\s+(?:el\s+|google\s+|mi\s+)?(?:calendario|calendar)\b/

/**
 * Lo que la app de Windows no sabe hacer: se contesta eso, y nombrar una app no tiene que abrirla.
 * Todo sobre la frase normalizada (sin tildes ni signos).
 */
const RE_CERRAR = /^(?:close|quit|exit|kill|cerr\w*|cierr\w*)\b/
const RE_NO_ABRIR = /^(?:(?:don t|dont|do not|never) (?:open|launch|start|play)|no (?:abr\w*|pong\w*|pon\w*))\b/
const RE_NO_EN_WINDOWS = new RegExp(
  [
    // Volumen y brillo
    '^(?:turn|set|raise|lower|increase|decrease|put|sub\\w*|baj\\w*|pon\\w*)\\b.*\\b(?:volume|brightness|sound|volumen|brillo|sonido)\\b',
    '^(?:volume|brightness|volumen|brillo|mute|unmute|louder|quieter|silencia\\w*)\\b',
    '^turn (?:it |the music )?(?:up|down)$',
    // Música y video
    '^(?:pause|resume|skip|stop|next|previous)(?: (?:the |this )?(?:music|song|video|track))?$',
    '^play (?!.*\\b(?:youtube|spotify|netflix)\\b)',
    '^(?:paus\\w*|siguiente|anterior)\\b(?:.*\\b(?:musica|cancion|video|tema))?$',
    // Ventanas
    '^(?:minimize|maximize|snap|minimiz\\w*|maximiz\\w*)\\b',
    '\\b(?:side by side|lado a lado)\\b',
    // Archivos
    '^(?:find|search for|look for|busca\\w*)\\b(?!.*\\b(?:notes?|notas?)\\b).*\\b(?:file|pdf|document|folder|archivo|carpeta|documento)\\b',
    // Energía y pantalla
    '^(?:lock|shut ?down|restart|reboot|suspend|bloque\\w*|apag\\w*|reinici\\w*)(?: (?:the |my |la |mi )?(?:computer|pc|screen|laptop|compu|computadora|pantalla))?$',
    '^take a screenshot\\b',
  ].join('|'),
)

const RE_A_LA_LISTA =
  /^(?:agreg[aá]|anot[aá]|sum[aá]|pon[eé])(?:me|r)?\s+(.+?)\s+a\s+(?:(?:mis|las|la|mi)\s+)?(?:tareas|lista(?: de tareas)?)[.!]*$/i

/** «nota …» / «note …»: va al Inbox de Obsidian. Antes que tareas, porque «anotá» también crea tareas. */
const RE_NOTA_CEREBRO = /^(?:nota|note)\b[\s:,]*(.*)$/i
const RE_NOTA_CEREBRO_B = /^an[oó]t[aá](?:lo|la)?\s+en\s+(?:el\s+|mi\s+)?(?:cerebro|obsidian)\b[\s:,]*(.*)$/i
/** «buscá en mis notas …» / «search my notes …»: busca en el cerebro (solo lectura). */
const RE_BUSCAR_NOTAS =
  /^(?:busc\S*|search|find)\s+(?:(?:en|in)\s+)?(?:(?:mis|my|las|the)\s+)?(?:notas?|notes?)\b(?:\s+(?:de|sobre|about|for)\b)?[\s:,]*(.*)$/i

function matchLocal(
  intent: IntencionMatch['intent'],
  q = '',
  extra = '',
): IntencionMatch {
  return { intent, q, extra, local: true }
}

/**
 * Clasifica la frase. Nunca llama a red ni LLM.
 * Si no hay regla local → intent `desconocido` (el orquestador decide LLM).
 */
export function clasificar(texto: string, idioma: Idioma = idiomaDeFrase(texto)): IntencionMatch {
  let raw = (texto || '').trim()
  const dicho = strip(idioma === 'en' ? limpiarIngles(raw) : raw)
  if (RE_CERRAR.test(dicho) && !/\b(?:tasks?|tareas?)\b/.test(dicho)) return matchLocal('abrir', dicho, 'cerrar')
  if (RE_NO_EN_WINDOWS.test(dicho)) return matchLocal('abrir', dicho, 'no_windows')
  if (RE_NO_ABRIR.test(dicho)) return { intent: 'desconocido', q: dicho, extra: '', local: false }
  if (idioma === 'en') {
    const m = clasificarIngles(raw)
    if (m) return m
    raw = limpiarIngles(raw)
  }
  const n = strip(raw)
  if (!n) return matchLocal('desconocido')

  // 1) Clima (antes que agenda "mañana")
  if (parecePedidoClima(raw)) {
    return matchLocal('clima', extraerCiudad(raw), quiereMananaFlag(n) ? 'manana' : '')
  }

  // «agregá comprar pan a mis tareas / a la lista» y «llamar al contador mañana a las 10»
  const aLista = raw.match(RE_A_LA_LISTA)
  if (aLista) return matchLocal('tarea_crear', aLista[1]!)
  if (/^llamar? .+\b(?:hoy|manana|lunes|martes|miercoles|jueves|viernes|sabado|domingo|a las? \d)/.test(n)) return matchLocal('agenda_crear', raw)

  // 2) Hora / fecha
  if (RE_HORA.test(n)) return matchLocal('hora')
  if (RE_FECHA.test(n)) return matchLocal('fecha')

  // 2a) La compu (batería, temporizador, cuentas, carpetas): antes que abrir, tareas y agenda
  if (pedidoCompu(raw)) return matchLocal('compu', raw)

  // 2b) Nota al cerebro (Obsidian): buscar primero («buscá en mis notas» no es una nota nueva)
  const mBuscar = raw.match(RE_BUSCAR_NOTAS)
  if (mBuscar) return matchLocal('nota_buscar', (mBuscar[1] || '').trim())
  const mNota = raw.match(RE_NOTA_CEREBRO) || raw.match(RE_NOTA_CEREBRO_B)
  if (mNota) return matchLocal('nota_cerebro', (mNota[1] || '').trim())

  // 3) Abrir app/web (lista blanca)
  // En inglés sin un verbo de abrir, solo el nombre solo: «email me the Spotify invoice» no abre Spotify.
  const pide = idioma !== 'en' || RE_VERBO_EN.test(n) || esNombreSolo(raw)
  if (pide && (pareceAbrir(raw) || resolverAbrir(raw))) {
    const d = resolverAbrir(raw)
    if (d) return matchLocal('abrir', d.id, d.url || d.app || '')
    // verbo abrir sin destino conocido → desconocido (no LLM forzado por "abrir foo raro")
    if (pareceAbrir(raw)) return { intent: 'desconocido', q: n, extra: 'abrir', local: false }
  }

  // 3b) Agenda: mover, borrar, deshacer (antes que tareas; nunca si la frase habla de tareas)
  const mAgenda = clasificarAgendaEditar(n)
  if (mAgenda) return mAgenda

  // 4) Completar tarea
  for (const re of [RE_COMPLETAR_A, RE_COMPLETAR_B, RE_COMPLETAR_C, RE_COMPLETAR_D]) {
    const mComp = n.match(re) || raw.match(re)
    if (mComp) {
      const q = (mComp[1] || '').trim()
      if (q) return matchLocal('tarea_completar', q)
    }
  }

  // 5) Listar tareas
  if (RE_LISTAR_TAREAS.test(n)) {
    let filtro = 'hoy'
    if (/\bproxim|manana\b/.test(n)) filtro = 'proximas'
    return matchLocal('tarea_listar', '', filtro)
  }

  // 6) Crear tarea
  if (/^(?:recorda(?:me)?|recuerdame|acordame de)\b/.test(n)) return matchLocal('tarea_crear', raw, 'recordar')
  if (RE_CREAR_TAREA.test(n) && !RE_CTX_CAL.test(n)) {
    return matchLocal('tarea_crear', raw)
  }

  // 7) Agenda crear (antes que listar: «agendá X mañana» no es listar)
  if (!RE_ABRIR_CAL.test(n)) {
    if (RE_CREAR_EV.test(n) && RE_CTX_CAL.test(n)) {
      return matchLocal('agenda_crear', raw)
    }
    if (RE_CREAR_EV.test(n) && !/\btareas?\b/.test(n)) {
      if (
        /\b(hoy|manana|lunes|martes|miercoles|jueves|viernes|sabado|domingo|a\s+las?|today|tomorrow|at\s+\d)\b/.test(n)
      ) {
        return matchLocal('agenda_crear', raw)
      }
    }
  }

  // 8) Agenda listar
  if (!RE_ABRIR_CAL.test(n)) {
    if (RE_MANANA_AGENDA.test(n)) return matchLocal('agenda_listar', '', 'manana')
    if (RE_HOY_AGENDA.test(n)) return matchLocal('agenda_listar', '', 'hoy')
  }

  return { intent: 'desconocido', q: raw, extra: '', local: false }
}

const RE_MOVER_AG = /^(?:mueve|muevo|mover|move|reprogram\w*|reschedule)\b\s*(.*)$/
const RE_BORRAR_AG = /^(?:borra|borrar|borr\w*|elimina\w*|cancela\w*|delete|remove|cancel)\b\s*(.*)$/
const RE_DESHACER_AG = /^(?:deshac\w*|undo)\b/
/** Conectores entre «qué evento» y «cuándo», y cómo empieza un «cuándo». */
const RE_CONECTOR_CUANDO = /\s(?:a las|a la|al|para el|para la|para las|para|to|at|on)\s/g
const RE_EMPIEZA_CUANDO =
  /^(?:(?:el|la|este|proximo|the|this|next)\s+)?(?:\d|hoy|manana|pasado|lunes|martes|miercoles|jueves|viernes|sabado|domingo|mediodia|medianoche|today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|noon|midnight)\b/

/**
 * [qué, cuándo]: se corta en el primer conector al que le sigue un día o una hora («al viernes a las
 * 11»). Si a ninguno, en el último. null = no hay conector.
 */
function partirCuando(resto: string): [string, string] | null {
  const cortes = [...resto.matchAll(RE_CONECTOR_CUANDO)]
  const m = cortes.find((c) => RE_EMPIEZA_CUANDO.test(resto.slice(c.index + c[0].length))) ?? cortes.at(-1)
  return m ? [resto.slice(0, m.index), resto.slice(m.index + m[0].length)] : null
}

/** Quita artículo y palabra genérica al inicio: «el evento dentista» → «dentista». */
function limpiarObjeto(texto: string): string {
  return texto.trim().replace(/^(?:(?:el|la|los|las|mi|mis|the)\s+)?(?:(?:evento|reunion|cita|llamada|event|meeting|appointment|call)\s+)?/, '').trim()
}

/** Mover, borrar o deshacer en la agenda. null si la frase no es de agenda. Todo en forma normalizada (sin tildes). */
function clasificarAgendaEditar(n: string): IntencionMatch | null {
  if (/\btareas?\b/.test(n)) return null
  if (RE_DESHACER_AG.test(n) && (n.split(' ').length <= 3 || RE_CTX_CAL.test(n) || /\b(?:ultimo|ultima|last|cambio)\b/.test(n))) {
    return matchLocal('agenda_deshacer')
  }
  const mMover = n.match(RE_MOVER_AG)
  if (mMover) {
    const resto = mMover[1] || ''
    const partes = partirCuando(resto)
    const target = limpiarObjeto(partes?.[0] ?? resto)
    const cuando = (partes?.[1] ?? '').trim()
    if (RE_CTX_CAL.test(n) || cuando) return matchLocal('agenda_mover', target, cuando)
    return null
  }
  const mBorrar = n.match(RE_BORRAR_AG)
  if (mBorrar && RE_CTX_CAL.test(n)) {
    const target = limpiarObjeto(mBorrar[1] || '')
    return matchLocal('agenda_borrar', target)
  }
  return null
}

function esNombreSolo(frase: string): boolean {
  const n = strip(frase)
  return LISTA_BLANCA.some((d) => d.aliases.includes(n))
}

function quiereMananaFlag(n: string): boolean {
  return /\bmanana\b/.test(n)
}

/** 30 frases de smoke / paridad (sin red). */
export const FRASES_PARIDAD: Array<{ frase: string; intent: IntencionMatch['intent'] }> = [
  { frase: 'qué clima hace', intent: 'clima' },
  { frase: 'clima en London', intent: 'clima' },
  { frase: 'va a llover mañana', intent: 'clima' },
  { frase: 'cómo está el tiempo en Boston', intent: 'clima' },
  { frase: 'qué temperatura hace', intent: 'clima' },
  { frase: 'qué hora es', intent: 'hora' },
  { frase: 'decime la hora', intent: 'hora' },
  { frase: 'qué fecha es', intent: 'fecha' },
  { frase: 'qué día es hoy', intent: 'fecha' },
  { frase: 'abrir youtube', intent: 'abrir' },
  { frase: 'abrí gmail', intent: 'abrir' },
  { frase: 'open spotify', intent: 'abrir' },
  { frase: 'abrí el bloc de notas', intent: 'abrir' },
  { frase: 'abrir calculadora', intent: 'abrir' },
  { frase: 'abrí github', intent: 'abrir' },
  { frase: 'mis tareas', intent: 'tarea_listar' },
  { frase: 'mostrame las tareas', intent: 'tarea_listar' },
  { frase: 'qué tareas tengo', intent: 'tarea_listar' },
  { frase: 'lista de tareas', intent: 'tarea_listar' },
  { frase: 'agregá una tarea de comprar pan', intent: 'tarea_crear' },
  { frase: 'nueva tarea llamar al dentista', intent: 'tarea_crear' },
  { frase: 'anotá tarea pagar la luz', intent: 'tarea_crear' },
  { frase: 'tengo que estudiar inglés', intent: 'tarea_crear' },
  { frase: 'marcar como hecha comprar pan', intent: 'tarea_completar' },
  { frase: 'ya hice la tarea de estudiar', intent: 'tarea_completar' },
  { frase: 'qué tengo hoy en la agenda', intent: 'agenda_listar' },
  { frase: 'agenda de mañana', intent: 'agenda_listar' },
  { frase: 'agendá dentista mañana a las 10', intent: 'agenda_crear' },
  { frase: 'poné reunión el viernes a las 15 en el calendario', intent: 'agenda_crear' },
  { frase: 'anotá en la agenda café con ana el lunes a las 9', intent: 'agenda_crear' },
]
