/** Ejecuta una intención local y devuelve texto breve para la píldora. */
import { consultarFrase } from '../clima.js'
import { abrirDestino, resolverAbrir } from '../abrir.js'
import * as tareas from '../tareas.js'
import { parseTareas, cuerpoTarea } from '../tareaParse.js'
import * as agenda from '../agenda.js'
import { buscarNotas, guardarNota } from '../obsidian.js'
import { textosDe, type Idioma } from '../textos.js'
import { parseEvento, parseEventoEn, partirCuandoEn, comoHumano } from '../calParse.js'
import { diaSemana, fechaLarga, horaDicha } from '../util.js'
import { aEspanol } from '../agendaVoz.js'
import { ejecutarCompu, pedidoCompu } from './compu.js'
import type { IntencionMatch, OrdenResultado } from './tipos.js'

export type RutasDatos = {
  tareasPath: string
  agendaPath: string
  /** Carpeta de Obsidian; undefined = no elegida. */
  cerebroCarpeta?: string
}

export async function ejecutarLocal(
  match: IntencionMatch,
  rutas: RutasDatos,
  ahora: Date = new Date(),
  idioma: Idioma = 'es',
): Promise<OrdenResultado> {
  const t = textosDe(idioma)
  const base = {
    intent: match.intent,
    local: true,
  }

  switch (match.intent) {
    case 'clima': {
      try {
        const texto = await consultarFrase(
          match.extra === 'manana' ? `clima mañana en ${match.q}` : `clima en ${match.q}`,
          match.q,
          process.env,
          idioma,
        )
        return { ...base, ok: true, texto }
      } catch (e) {
        return {
          ...base,
          ok: false,
          texto: con(t.ORDEN_CLIMA_FALLO, { e: idioma === 'en' ? 'no connection' : String(e instanceof Error ? e.message : e) }),
        }
      }
    }
    case 'hora': {
      return { ...base, ok: true, texto: con(t.ORDEN_HORA, { hora: horaDicha(ahora, idioma) }) }
    }
    case 'fecha': {
      return { ...base, ok: true, texto: con(t.ORDEN_FECHA, { fecha: fechaLarga(ahora, t) }) }
    }
    case 'abrir': {
      if (match.extra === 'cerrar') return { ...base, ok: false, texto: t.ORDEN_NO_CIERRO }
      if (match.extra === 'no_windows') return { ...base, ok: false, texto: t.ORDEN_NO_EN_WINDOWS }
      const d = resolverAbrir(match.q) || resolverAbrir(`abrir ${match.q}`)
      if (!d) return { ...base, ok: false, texto: t.ORDEN_NO_PERMITIDA }
      const r = await abrirDestino(d, idioma)
      return { ...base, ok: r.ok, texto: r.texto }
    }
    case 'compu': {
      const pedido = pedidoCompu(match.q)
      if (!pedido) return { ...base, ok: false, texto: t.NO_PUDE }
      try {
        return { ...base, ...(await ejecutarCompu(pedido, ahora, idioma)) }
      } catch {
        return { ...base, ok: false, texto: t.NO_PUDE }
      }
    }
    case 'nota_cerebro': {
      if (!rutas.cerebroCarpeta) return { ...base, ok: false, texto: t.OBSIDIAN_SIN_CARPETA }
      if (!match.q) return { ...base, ok: false, texto: t.NOTA_ORDEN_SIN_TEXTO }
      const r = await guardarNota({ vault: rutas.cerebroCarpeta, texto: match.q, origen: 'voz' })
      if (r.ok) return { ...base, ok: true, texto: t.NOTA_EN_RUTA.replace('{ruta}', `${r.carpeta}/${r.nombre}`) }
      const aviso =
        r.motivo === 'secreto' ? t.PARECE_CLAVE_GUARDE
          : r.motivo === 'sin_carpeta' ? t.OBSIDIAN_SIN_CARPETA
            : r.motivo === 'vacia' ? t.NOTA_ORDEN_SIN_TEXTO
              : t.NO_PUDE_GUARDAR
      return { ...base, ok: false, texto: aviso }
    }
    case 'nota_buscar': {
      if (!rutas.cerebroCarpeta) return { ...base, ok: false, texto: t.OBSIDIAN_SIN_CARPETA }
      if (!match.q) return { ...base, ok: false, texto: t.NOTA_BUSCAR_SIN_TEXTO }
      const hits = await buscarNotas(rutas.cerebroCarpeta, match.q, 3)
      if (!hits.length) {
        return { ...base, ok: true, texto: t.NOTA_BUSCAR_NADA.replace('{q}', () => match.q) }
      }
      const lista = hits.map((h) => h.titulo).join('; ')
      const texto = t.NOTA_BUSCAR_HALLADAS.replace('{n}', () => String(hits.length)).replace('{lista}', () => lista)
      return { ...base, ok: true, texto }
    }
    case 'tarea_listar': {
      const filtro = (match.extra || 'hoy') as 'hoy' | 'proximas' | 'hechas' | 'todas'
      const list = await tareas.listar(rutas.tareasPath, filtro, ahora)
      return { ...base, ok: true, texto: tareas.fraseListar(list, filtro, idioma) }
    }
    case 'tarea_crear': {
      if (idioma === 'en') return { ...base, ...(await crearTareaEn(match.q, rutas.tareasPath, ahora)) }
      if (match.extra === 'recordar') return { ...base, ...(await crearRecordatorio(match.q, rutas.tareasPath, ahora)) }
      const cuerpo = cuerpoTarea(match.q)
      const parsed = parseTareas(cuerpo || match.q, ahora)
      if (!parsed.ok || !parsed.tareas.length) {
        return { ...base, ok: false, texto: parsed.aviso || t.ORDEN_TAREA_NO_ENTENDI }
      }
      const creadas = []
      for (const p of parsed.tareas) {
        const tarea = await tareas.crear(rutas.tareasPath, p.texto, {
          vencimiento: p.inicio,
          prioridad: p.prioridad,
          ahora,
        })
        creadas.push(tarea.texto)
      }
      const aviso = parsed.aviso ? ` ${parsed.aviso}` : ''
      if (creadas.length === 1) {
        return { ...base, ok: true, texto: `${con(t.ORDEN_TAREA_ANOTADA, { t: creadas[0]! })}${aviso}` }
      }
      return {
        ...base,
        ok: true,
        texto: `${con(t.ORDEN_TAREAS_ANOTADAS, { n: String(creadas.length), t: creadas.join('; ') })}${aviso}`,
      }
    }
    case 'tarea_completar': {
      const hecha = await tareas.completar(rutas.tareasPath, match.q)
      if (!hecha) return { ...base, ok: false, texto: con(t.ORDEN_TAREA_NO_HALLADA, { q: match.q }) }
      return { ...base, ok: true, texto: con(t.ORDEN_TAREA_HECHA, { t: hecha.texto }) }
    }
    case 'agenda_listar': {
      const vista = (match.extra || 'hoy') as 'hoy' | 'manana' | 'semana'
      const evs = await agenda.listar(rutas.agendaPath, vista, ahora)
      return { ...base, ok: true, texto: agenda.fraseListar(evs, vista, idioma) }
    }
    case 'agenda_crear': {
      const en = idioma === 'en'
      const p = en ? parseEventoEn(match.q, ahora) : parseEvento(match.q, ahora)
      if (!p.ok) return { ...base, ok: false, texto: (!en && p.aviso) || t.AGV_NO_ENTENDI }
      if (p.falta_hora && !p.todo_el_dia) {
        return { ...base, ok: true, texto: (!en && p.aviso) || t.AGV_A_QUE_HORA }
      }
      if (!p.inicio) return { ...base, ok: false, texto: t.AGV_FALTA_DIA }
      await agenda.crear(rutas.agendaPath, {
        titulo: p.titulo,
        inicio: p.inicio,
        fin: p.fin,
        lugar: p.lugar,
        todo_el_dia: p.todo_el_dia,
        ahora,
      })
      const dicho = en ? `${p.titulo} · ${horaDicha(new Date(p.inicio), 'en')}` : comoHumano(p)
      return { ...base, ok: true, texto: con(t.AGV_LISTO, { t: dicho }) }
    }
    default:
      return {
        intent: match.intent,
        local: false,
        ok: false,
        texto: t.ORDEN_NO_ENTENDI,
      }
  }
}

/** Pone los valores en los {huecos} de un texto. */
function con(texto: string, v: Record<string, string>): string {
  return texto.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? '')
}

const RE_CUANDO_ES =
  / (?:hoy|pasado mañana|mañana|(?:el )?(?:lunes|martes|miércoles|jueves|viernes|sábado|domingo)|a (?:las|la) \d{1,2}(?:(?::| y )\d{2})?(?: de la (?:mañana|tarde|noche))?|al mediod[ií]a)(?![\p{L}\d])/giu

/** «tomorrow at 10:00 AM» / «mañana a las 10:00». */
function cuandoDicho(cuando: Date, ahora: Date, idioma: Idioma): string {
  const t = textosDe(idioma)
  const manana = new Date(ahora)
  manana.setDate(manana.getDate() + 1)
  const dia =
    cuando.toDateString() === ahora.toDateString() ? t.ORDEN_HOY
      : cuando.toDateString() === manana.toDateString() ? t.ORDEN_MANIANA
        : diaSemana(cuando, t)
  return con(t.ORDEN_A_LAS, { dia, hora: horaDicha(cuando, idioma) })
}

/** «recordame llamar a mamá mañana a las 10»: tarea con aviso a esa hora. */
async function crearRecordatorio(dicho: string, tareasPath: string, ahora: Date): Promise<{ ok: boolean; texto: string }> {
  const t = textosDe('es')
  const cuerpo = dicho.replace(/^(?:record[aá](?:me)?|recu[eé]rdame|acordame de)\s+(?:que\s+)?/i, '').trim()
  if (!cuerpo) return { ok: false, texto: t.ORDEN_TAREA_NO_ENTENDI }
  const p = parseEvento(aEspanol(`agendá ${cuerpo}`), ahora)
  const conHora = p.ok && Boolean(p.inicio) && !p.falta_hora && !p.todo_el_dia
  // El título sale de lo que se dijo (el parser de fechas le saca las tildes).
  const dichoSin = conHora ? cuerpo.replace(RE_CUANDO_ES, '').trim() : cuerpo
  const titulo = (dichoSin || cuerpo).charAt(0).toUpperCase() + (dichoSin || cuerpo).slice(1)
  await tareas.crear(tareasPath, titulo, {
    vencimiento: conHora ? p.inicio : ahora.toISOString(),
    prioridad: 'p2',
    ahora,
    ...(conHora ? { recordar_min: 0 } : {}),
  })
  if (!conHora) return { ok: true, texto: con(t.ORDEN_TAREA_ANOTADA, { t: titulo }) }
  return { ok: true, texto: con(t.ORDEN_TAREA_AVISO, { t: titulo, cuando: cuandoDicho(new Date(p.inicio!), ahora, 'es') }) }
}

/** Tarea o recordatorio en inglés: con hora, además avisa a esa hora. */
async function crearTareaEn(dicho: string, tareasPath: string, ahora: Date): Promise<{ ok: boolean; texto: string }> {
  const t = textosDe('en')
  const c = partirCuandoEn(dicho, ahora)
  const titulo = c.resto.charAt(0).toUpperCase() + c.resto.slice(1)
  if (!titulo) return { ok: false, texto: t.ORDEN_TAREA_NO_ENTENDI }
  const cuando = new Date(c.dia ?? ahora)
  cuando.setHours(c.hora ?? 0, c.hora == null ? 0 : c.minutos, 0, 0)
  // «at 5 pm» dicho a las 7 pm es mañana.
  if (!c.dia && c.hora != null && cuando.getTime() <= ahora.getTime()) cuando.setDate(cuando.getDate() + 1)
  await tareas.crear(tareasPath, titulo, {
    vencimiento: cuando.toISOString(),
    prioridad: 'p2',
    ahora,
    ...(c.hora != null ? { recordar_min: 0 } : {}),
  })
  if (c.hora == null) return { ok: true, texto: con(t.ORDEN_TAREA_ANOTADA, { t: titulo }) }
  return { ok: true, texto: con(t.ORDEN_TAREA_AVISO, { t: titulo, cuando: cuandoDicho(cuando, ahora, 'en') }) }
}
