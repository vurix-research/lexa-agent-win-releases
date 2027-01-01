import { ayudaComoFunciona } from './conexionesAjustes'
import { renderCalendarioLink } from './conexiones.js'
import type { EstadoIcalPanel } from '../../shared/ipc'
/** Renderers y helpers de Agenda, Tareas, Grabaciones, búsqueda y diálogos. */
import type {
  ClavesEstado,
  EventoPanel,
  GrabacionPanel,
  HitBuscarPanel,
  ItemPapeleraPanel,
  PanelAgenda,
  PanelTareas,
  PrefsPanel,
  TareaPanel,
} from '../../shared/ipc'
import { T } from '../../core/textos'
import { idsVisibles, textoContadorSeleccion } from '../../core/seleccionTareas'
import { marcaSeg } from '../../core/llamadasAudio'
import { cuandoRelativo, fechaLarga, formatearDuracion, formatearHora, grupoDia } from '../../core/util'
import { svgBarraPedido, hostSpark } from './graficos'
import { icono } from './iconos'
import { enCuanto, etiquetaVencimiento } from './tiempo'
import { cerebroControl } from './cerebroAjustes'

export const PROX = T.PANEL_PROXIMAMENTE

export function escapeHtml(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function escapeAttr(s: string): string {
  return escapeHtml(s).replace(/'/g, '&#39;')
}

export function toast(msg: string, ms = 3200): void {
  let el = document.getElementById('toast-panel')
  if (!el) {
    el = document.createElement('div')
    el.id = 'toast-panel'
    el.className = 'toast-panel'
    document.body.appendChild(el)
  }
  el.textContent = msg
  el.style.display = 'block'
  window.setTimeout(() => {
    if (el) el.style.display = 'none'
  }, ms)
}

export function hablarTexto(texto: string): void {
  try {
    window.speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(texto)
    u.lang = 'es-AR'
    u.rate = 1
    window.speechSynthesis.speak(u)
  } catch {
    toast(T.PANEL_NO_VOZ_SISTEMA)
  }
}

export async function grabarAudioPanel(msMax = 12_000): Promise<{ buf: ArrayBuffer; mime: string }> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
    ? 'audio/webm;codecs=opus'
    : 'audio/webm'
  const rec = new MediaRecorder(stream, { mimeType: mime })
  const chunks: BlobPart[] = []
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      if (rec.state === 'recording') rec.stop()
    }, msMax)
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data)
    }
    rec.onerror = () => {
      window.clearTimeout(timer)
      stream.getTracks().forEach((t) => t.stop())
      reject(new Error(T.PANEL_ERR_GRABACION))
    }
    rec.onstop = () => {
      window.clearTimeout(timer)
      stream.getTracks().forEach((t) => t.stop())
      const blob = new Blob(chunks, { type: mime })
      void blob.arrayBuffer().then((buf) => resolve({ buf, mime }))
    }
    rec.start()
  })
}

/** Celda de la grilla semanal (Linux: hora + iconos editar/borrar, título a 2 líneas). */
/** Marca discreta en eventos que vienen de Google Calendar (monocroma, sin color llamativo). */
function marcaGoogle(e: EventoPanel): string {
  return e.fuente === 'gcal' ? `<span class="marca-google" title="${escapeAttr(T.CAL_DE_GOOGLE)}">Google</span>` : ''
}

function filaEvento(e: EventoPanel, pasado: boolean): string {
  const hora = e.todo_el_dia ? T.CAL_TODO_EL_DIA : formatearHora(e.inicio)
  return `<div class="evento-cal-celda${pasado ? ' evento-pasado' : ''}" data-ev="${e.id}" tabindex="0">
    <div class="fila-h-evento">
      <div class="meta hora-evento">${escapeHtml(hora)}</div>
      <div class="acc-evento">
        ${e.fuente === 'ical' ? '' : `<button type="button" class="boton-ghost" data-ev-edit="${e.id}" title="${escapeAttr(T.CAL_EDITAR)}" aria-label="${escapeAttr(T.CAL_EDITAR)}">${icono('document-edit', 14, 'ico-btn')}</button>`}
        ${e.fuente === 'ical' ? '' : `<button type="button" class="boton-ghost boton-peligro" data-ev-del="${e.id}" title="${escapeAttr(T.CAL_BORRAR)}" aria-label="${escapeAttr(T.CAL_BORRAR)}">${icono('user-trash', 14, 'ico-btn')}</button>`}
      </div>
    </div>
    <div class="cuerpo cuerpo-2l">${escapeHtml(e.titulo)}${marcaGoogle(e)}</div>
  </div>`
}

/** Fila de la vista Día (Linux _fila_evento_cal): hora fija, título, lugar y botones Editar / Borrar. */
function filaEventoDia(e: EventoPanel, pasado: boolean): string {
  const hora = e.todo_el_dia ? T.CAL_TODO_EL_DIA : formatearHora(e.inicio)
  return `<div class="fila-evento-cal${pasado ? ' evento-pasado' : ''}" data-ev="${e.id}">
    <div class="meta fila-evento-hora">${escapeHtml(hora)}</div>
    <div class="fila-evento-col">
      <div class="cuerpo">${escapeHtml(e.titulo)}${marcaGoogle(e)}</div>
      ${e.lugar ? `<div class="meta">${escapeHtml(e.lugar)}</div>` : ''}
      ${e.rrule_texto ? `<div class="meta meta-rec">${icono('view-refresh', 12, 'ico-btn')}<span>${escapeHtml(e.rrule_texto)}</span></div>` : ''}
      <div class="fila-evento-acc">
        ${e.fuente === 'ical' ? '' : `<button type="button" class="boton-vidrio" data-ev-edit="${e.id}">${escapeHtml(T.CAL_EDITAR)}</button>`}
        ${e.fuente === 'ical' ? '' : `<button type="button" class="boton-vidrio" data-ev-mover="${e.id}">${escapeHtml(T.CAL_MOVER)}</button>`}
        ${e.fuente === 'ical' ? '' : `<button type="button" class="boton-vidrio boton-peligro" data-ev-del="${e.id}">${escapeHtml(T.CAL_BORRAR)}</button>`}
      </div>
    </div>
  </div>`
}

function franjaAgenda(data: PanelAgenda): string {
  const ahora = new Date()
  let proximoVisto = false
  const hoyFilas =
    data.eventosHoy.length === 0
      ? `<p class="vacio">${T.PANEL_NADA_HOY}</p>`
      : data.eventosHoy
          .slice(0, 4)
          .map((e) => {
            const fin = e.fin ? new Date(e.fin) : null
            const pasado = Boolean(fin && fin.getTime() <= ahora.getTime())
            const hora = e.todo_el_dia ? T.CAL_TODO_EL_DIA : formatearHora(e.inicio)
            let badge = ''
            if (pasado) {
              badge = `<span class="meta">${T.TIEMPO_PASO}</span>`
            } else {
              const cuando = e.todo_el_dia ? '' : enCuanto(e.inicio, ahora, e.fin)
              if (cuando) {
                const cls = !proximoVisto ? 'hoy-badge' : 'meta'
                if (!proximoVisto) proximoVisto = true
                badge = `<span class="${cls}">${escapeHtml(cuando)}</span>`
              }
            }
            return `<div class="hoy-fila${pasado ? ' pasado' : ''}${!pasado && data.proximo?.id === e.id ? ' proximo' : ''}">
              <span class="hoy-hora">${escapeHtml(hora)}</span>
              <span class="fila-tit">${escapeHtml(e.titulo)}</span>
              ${badge}
            </div>`
          })
          .join('')

  const extra =
    data.eventosHoy.length > 4 ? `<div class="meta">${T.PANEL_MAS.replace('{n}', String(data.eventosHoy.length - 4))}</div>` : ''

  const subTareas =
    data.stats.vencidas > 0
      ? `<div class="meta delta-baja">${data.stats.vencidas} vencida${data.stats.vencidas === 1 ? '' : 's'}</div>`
      : `<div class="meta">${T.PANEL_AL_DIA}</div>`
  const subHechas = data.stats.totalDia
    ? `<div class="meta">${T.PANEL_DE_DIA.replace('{n}', String(data.stats.totalDia))}</div>`
    : `<div class="meta">${T.PANEL_SIN_TAREAS_AUN}</div>`
  const spark =
    data.stats.serieSemana.reduce((a, b) => a + b, 0) > 1
      ? hostSpark(data.stats.serieSemana, 34, 'spark-agenda-sem')
      : ''

  return `
  <section class="heroe-lexa entra-bloque" data-testid="franja-agenda">
    <div class="heroe-lexa-grid">
      <div class="hoy-lista">
        <div class="etiqueta">${T.PANEL_HOY}</div>
        ${hoyFilas}${extra}
      </div>
      <div class="stats-lexa">
        <div class="stat-lexa">
          <div class="etiqueta">${T.PANEL_TAREAS_HOY}</div>
          <div class="numero" data-count="${data.stats.tareasHoy}">${data.stats.tareasHoy}</div>
          ${subTareas}
        </div>
        <div class="stat-lexa">
          <div class="etiqueta">${T.PANEL_HECHAS_HOY}</div>
          <div class="numero" data-count="${data.stats.hechasHoy}">${data.stats.hechasHoy}</div>
          ${subHechas}
          ${svgBarraPedido(data.stats.totalDia ? data.stats.hechasHoy / data.stats.totalDia : 0)}
        </div>
        <div class="stat-lexa">
          <div class="etiqueta">${T.PANEL_EVENTOS_SEMANA}</div>
          <div class="numero" data-count="${data.stats.eventosSemana}">${data.stats.eventosSemana}</div>
          <div class="meta">${T.PANEL_POR_DIA}</div>
          ${spark}
        </div>
      </div>
    </div>
  </section>`
}

/** Pestañas (Calendario / Tareas) y, debajo, las acciones del calendario: dos filas como Linux. */
function toolbarAgenda(pestana: 'calendario' | 'tareas'): string {
  return `
  <div class="agenda-toolbar entra-bloque" data-testid="agenda-toolbar">
    <div class="switcher-vidrio" data-testid="agenda-switcher">
      <button type="button" class="chip${pestana === 'calendario' ? ' activo' : ''}" data-pestana="calendario">${T.PANEL_CALENDARIO}</button>
      <button type="button" class="chip${pestana === 'tareas' ? ' activo' : ''}" data-pestana="tareas">${T.PANEL_TAREAS}</button>
    </div>
    <div class="agenda-acc" data-testid="agenda-acc"${pestana !== 'calendario' ? ' style="display:none"' : ''}>
      <span class="chip-sync" title="${PROX}">
        <span class="punto-sync"></span>
        <span class="meta">${T.PANEL_SINCRONIZADO}</span>
      </span>
      <button type="button" class="boton-vidrio boton-mini" data-testid="nuevo-evento">${T.PANEL_MAS_NUEVO}</button>
      <button type="button" class="boton-vidrio boton-mini" data-testid="cal-sync">${escapeHtml(T.CAL_SYNC)}</button>
      <button type="button" class="boton-vidrio boton-mini" data-testid="cal-ordenar">${escapeHtml(T.CAL_ORDENAR)}</button>
      <button type="button" class="boton-vidrio boton-mini" data-testid="cal-deshacer">${escapeHtml(T.CAL_DESHACER)}</button>
    </div>
  </div>`
}

export function renderAgenda(
  data: PanelAgenda,
  pestana: 'calendario' | 'tareas',
  tareas?: PanelTareas | null,
  link: EstadoIcalPanel | null = null,
  linkMsg = '',
  sel: SeleccionTareas = { modo: false, elegidas: new Set() },
): string {
  const cab = `<div class="cabecera entra-bloque"><h1 class="titulo-pagina">${T.PANEL_AGENDA}</h1></div>`
  const franja = franjaAgenda(data)
  const toolbar = toolbarAgenda(pestana)

  if (pestana === 'tareas' && tareas) {
    return `${cab}${franja}${toolbar}${renderTareasCuerpo(tareas, sel)}`
  }

  // Control segmentado dentro de la tarjeta, como en Linux (allí Semana / Hoy; acá además Mes).
  const vistas = `
    <div class="segmento segmento-vista" data-testid="agenda-vista">
      <button type="button" class="chip${data.vista === 'hoy' ? ' activo' : ''}" data-vista="hoy">${T.PANEL_DIA}</button>
      <button type="button" class="chip${data.vista === 'semana' ? ' activo' : ''}" data-vista="semana">${T.PANEL_SEMANA}</button>
      <button type="button" class="chip${data.vista === 'mes' ? ' activo' : ''}" data-vista="mes">${T.PANEL_MES}</button>
    </div>`

  let cuerpo = ''
  const ahora = Date.now()
  if (data.vista === 'hoy') {
    cuerpo =
      data.eventosHoy.length === 0
        ? `<p class="vacio">${escapeHtml(T.CAL_VACIO)}</p>`
        : `<div class="etiqueta">${escapeHtml(fechaLarga(new Date()))}</div>` +
          data.eventosHoy
            .map((e, i) => `${i ? '<div class="sep"></div>' : ''}${filaEventoDia(e, new Date(e.fin || e.inicio).getTime() < ahora)}`)
            .join('')
  } else if (data.vista === 'semana') {
    cuerpo = `<div class="grilla-semana" data-testid="grilla-semana">${data.diasSemana
      .map(
        (d) => `<div class="col-dia-cal${d.esHoy ? ' col-hoy' : ''}">
        <div class="etiqueta">${escapeHtml(d.label)}</div>
        ${d.eventos.map((e) => filaEvento(e, new Date(e.fin || e.inicio).getTime() < ahora)).join('') || '<p class="meta">—</p>'}
      </div>`,
      )
      .join('')}</div>`
  } else {
    cuerpo = `<div class="etiqueta etiqueta-mes">${escapeHtml(data.mesLabel)}</div>
    <div class="grilla-semana grilla-mes" data-testid="grilla-mes">${data.diasMes
      .map(
        (d) => `<div class="col-dia-cal${d.esHoy ? ' col-hoy' : ''}">
        <div class="etiqueta">${escapeHtml(d.label)}</div>
        ${d.eventos
          .slice(0, 3)
          .map((e) => `<div class="evento-cal-celda evento-mes" data-ev="${e.id}"><div class="cuerpo">${escapeHtml(e.titulo)}</div></div>`)
          .join('')}
        ${d.eventos.length > 3 ? `<div class="meta">+${d.eventos.length - 3}</div>` : ''}
      </div>`,
      )
      .join('')}</div>`
  }

  return `${cab}${franja}${toolbar}${renderCalendarioLink(link, linkMsg)}
  <section class="tarjeta tarjeta-cal entra-bloque" data-testid="agenda-cuerpo">${vistas}${cuerpo}</section>`
}

/** Estado de «Seleccionar» en Tareas (Linux: _tareas_modo_sel y _tareas_elegidas). */
export type SeleccionTareas = { modo: boolean; elegidas: ReadonlySet<number> }

export function renderTareasCuerpo(data: PanelTareas, sel: SeleccionTareas = { modo: false, elegidas: new Set() }): string {
  const visibles = idsVisibles(data.grupos)
  const filtros = `
  <div class="agenda-toolbar tareas-filtros entra-bloque">
    <div class="segmento" data-testid="filtro-tareas">
      <button type="button" class="chip${data.filtro === 'hoy' ? ' activo' : ''}" data-filtro="hoy">${T.PANEL_HOY}</button>
      <button type="button" class="chip${data.filtro === 'proximas' ? ' activo' : ''}" data-filtro="proximas">${T.PANEL_PROXIMAS}</button>
      <button type="button" class="chip${data.filtro === 'hechas' ? ' activo' : ''}" data-filtro="hechas">${T.PANEL_HECHAS}</button>
    </div>
    <input class="buscar" data-testid="buscar-tareas" type="search" placeholder="${escapeAttr(T.PANEL_BUSCAR_TAREAS)}" value="${escapeAttr(data.q)}" />
    ${sel.modo ? '' : `<button type="button" class="boton-vidrio" data-testid="tareas-seleccionar">${escapeHtml(T.TAREAS_SELECCIONAR)}</button>`}
    <button type="button" class="boton-vidrio" data-testid="nueva-tarea">${T.ACCION_NUEVA_TAREA}</button>
  </div>`

  const barra = sel.modo ? barraSeleccion(visibles, sel.elegidas) : ''

  const grupos =
    data.grupos.length === 0
      ? `<p class="vacio">${T.PANEL_VACIO_TAREAS_LEXA}</p>`
      : data.grupos
          .map((g) => {
            const vencGrupo = g.titulo.toLowerCase().startsWith('vencidas')
            const items = g.items.map((t) => filaTarea(t, vencGrupo, sel)).join('')
            return `<div class="grupo-dia">${escapeHtml(g.titulo)} · ${g.items.length}</div>${items}`
          })
          .join('')

  const pie = `<div class="chip-sync pista-tareas entra-bloque">
    <span class="tecla-f12">${escapeHtml(T.TECLA_F12)}</span>
    <span class="meta">${escapeHtml(T.PISTA_TAREAS_VOZ)}</span>
  </div>`

  return `${filtros}${barra}<section class="lista-tareas-card entra-bloque" data-testid="lista-tareas">${grupos}</section>${pie}`
}

/** Barra de la selección (Linux _barra_seleccion): todo/ninguna, cuenta, Borrar y Cancelar. */
function barraSeleccion(visibles: number[], elegidas: ReadonlySet<number>): string {
  const n = visibles.filter((id) => elegidas.has(id)).length
  const total = visibles.length
  const todoElegido = total > 0 && n === total
  return `<div class="agenda-toolbar barra-seleccion entra-bloque" data-testid="barra-seleccion">
    <button type="button" class="boton-vidrio" data-sel-todo>${escapeHtml(todoElegido ? T.TAREAS_SEL_NINGUNA : T.TAREAS_SEL_TODO)}</button>
    <span class="meta cuenta-sel" data-testid="cuenta-sel">${escapeHtml(textoContadorSeleccion(n, total))}</span>
    <button type="button" class="boton-vidrio boton-peligro" data-testid="sel-borrar" data-sel-borrar${n === 0 ? ' disabled' : ''}>${escapeHtml(T.TAREAS_BORRAR)}</button>
    <button type="button" class="boton-vidrio" data-sel-cancelar>${escapeHtml(T.TAREAS_SEL_CANCELAR)}</button>
  </div>`
}

function filaTarea(t: TareaPanel, vencidaGrupo: boolean, sel: SeleccionTareas): string {
  if (sel.modo) return filaTareaSeleccion(t, vencidaGrupo, sel.elegidas.has(t.id))
  return filaTareaNormal(t, vencidaGrupo)
}

/** Fila en modo selección: marca a la izquierda, sin checkbox ni menú (como Linux). */
function filaTareaSeleccion(t: TareaPanel, vencidaGrupo: boolean, elegida: boolean): string {
  const vencida = vencidaGrupo || Boolean(t.vencimiento && t.vencimiento.slice(0, 10) < new Date().toISOString().slice(0, 10) && !t.hecha)
  return `<div class="fila-tarea tarea-card en-seleccion${vencida ? ' vencida' : ''}${t.hecha ? ' hecho' : ''}" data-tarea="${t.id}">
    <button type="button" class="check-boton${elegida ? ' hecho' : ''}" data-marca-tarea="${t.id}" aria-pressed="${elegida}" aria-label="${T.PANEL_ELEGIR}">${
      elegida ? icono('object-select', 14, 'check-ok') : ''
    }</button>
    <div class="tarea-cuerpo">
      <div class="titulo-tarea${t.hecha ? ' hecho' : ''}">${escapeHtml(t.texto)}</div>
      ${metaTarea(t, vencidaGrupo)}
    </div>
  </div>`
}

function metaTarea(t: TareaPanel, vencidaGrupo: boolean): string {
  const hoyStr = new Date().toISOString().slice(0, 10)
  const et = etiquetaVencimiento(t.vencimiento, hoyStr)
  const vencida = vencidaGrupo || Boolean(t.vencimiento && t.vencimiento.slice(0, 10) < hoyStr && !t.hecha)
  const meta: string[] = []
  if (et) {
    meta.push(
      vencida
        ? `<span class="meta vencida-lab">${escapeHtml(et)}</span>`
        : `<span class="chip-fecha">${escapeHtml(et)}</span>`,
    )
  }
  if (t.proyecto) meta.push(`<span class="meta">#${escapeHtml(t.proyecto)}</span>`)
  if (t.rrule_texto) {
    meta.push(`${icono('view-refresh', 12, 'ico-btn')}<span class="meta">${escapeHtml(t.rrule_texto)}</span>`)
  }
  if (t.responsable) meta.push(`<span class="quien-habla">${escapeHtml(t.responsable)}</span>`)
  if (t.prioridad === 'p1' && !t.hecha) meta.push(`<span class="prio-p1">p1</span>`)
  if (t.prioridad === 'p3') meta.push(`<span class="prio-p3">p3</span>`)
  return meta.length ? `<div class="meta-tarea">${meta.join('')}</div>` : ''
}

function filaTareaNormal(t: TareaPanel, vencidaGrupo: boolean): string {
  const hoyStr = new Date().toISOString().slice(0, 10)
  const vencida = vencidaGrupo || Boolean(t.vencimiento && t.vencimiento.slice(0, 10) < hoyStr && !t.hecha)
  return `<div class="fila-tarea tarea-card${vencida ? ' vencida' : ''}${t.hecha ? ' hecho' : ''}" data-tarea="${t.id}">
    <input type="checkbox" class="check-tarea" data-check="${t.id}" ${t.hecha ? 'checked' : ''} aria-label="${T.PANEL_COMPLETAR}" />
    <div class="tarea-cuerpo">
      <div class="titulo-tarea${t.hecha ? ' hecho' : ''}">${escapeHtml(t.texto)}</div>
      ${metaTarea(t, vencidaGrupo)}
    </div>
    <div class="menu-wrap">
      <button type="button" class="boton-ghost menu-mas" data-menu-tarea="${t.id}" title="${T.PANEL_MAS_ACC}" aria-label="${T.PANEL_MAS_ACC}" aria-haspopup="menu">${icono('view-more-horizontal', 18, 'ico-btn')}</button>
      <div class="popover-menu" data-popover="${t.id}" role="menu" hidden>
        <button type="button" class="boton-vidrio" data-tarea-edit="${t.id}" role="menuitem">${T.PANEL_EDITAR}</button>
        <button type="button" class="boton-vidrio boton-peligro" data-tarea-del="${t.id}" role="menuitem">${T.BTN_BORRAR}</button>
      </div>
    </div>
  </div>`
}

/** Estado de la grabación de llamada en curso (lo lleva main.ts). */
export type EstadoGrabPanel = { grabando: boolean; segundos: number }

export function renderGrabaciones(items: GrabacionPanel[], selId: number | null, grab?: EstadoGrabPanel): string {
  const sel = items.find((g) => g.id === selId) || items[0] || null
  let grupoPrev = ''
  const lista =
    items.length === 0
      ? `<p class="vacio">${T.PANEL_VACIO_GRAB}</p>`
      : items
          .map((g) => {
            const gd = grupoDia(g.fecha)
            const cab = gd !== grupoPrev ? `<div class="grupo-dia grupo-header">${escapeHtml(gd)}</div>` : ''
            grupoPrev = gd
            const hora = formatearHora(g.fecha)
            const dur = g.duracionSec != null ? formatearDuracion(g.duracionSec) : ''
            return `${cab}<button type="button" class="fila-grab${sel && sel.id === g.id ? ' es-activo' : ''}" data-grab="${g.id}" data-grab-txt="${escapeAttr(g.titulo.toLowerCase())}">
        <span class="ico-tipo-grab">${icono('call-start', 19, 'ico-btn')}</span>
        <span class="fila-grab-col">
          <span class="fila-titulo">${escapeHtml(g.titulo)}</span>
          <span class="fila-meta">${escapeHtml(dur ? `${hora} · ${dur}` : hora)}</span>
        </span>
      </button>`
          })
          .join('')

  const detalle = !sel
    ? `<p class="vacio">${T.PANEL_ELEGI_GRAB}</p>`
    : `<div class="doc-notas detalle-grab" data-testid="detalle-grab">
        <div class="fila-tit-doc">
          <input class="titulo-doc" data-testid="grab-titulo" value="${escapeAttr(sel.titulo)}" />
          <div class="acciones-nota">
            <button type="button" class="boton-vidrio" data-grab-ren="${sel.id}">${T.PANEL_RENOMBRAR}</button>
            <button type="button" class="boton-vidrio" data-grab-exp="${sel.id}">${T.PANEL_EXPORTAR}</button>
            <button type="button" class="boton-vidrio boton-peligro" data-grab-del="${sel.id}">${T.BTN_BORRAR}</button>
          </div>
        </div>
        <div class="fecha-saludo meta-doc">${escapeHtml(cuandoRelativo(sel.fecha))}${
          sel.duracionSec != null ? ` · ${escapeHtml(formatearDuracion(sel.duracionSec))}` : ''
        }</div>
        ${sel.fileUrl ? `<audio controls src="${escapeAttr(sel.fileUrl)}"></audio>` : `<p class="meta">${T.PANEL_SIN_AUDIO}</p>`}
        <div class="notas-slot" data-testid="notas-slot" data-grab-id="${sel.id}"></div>
      </div>`

  return `
  <div class="cabecera entra-bloque">
    <h1 class="titulo-pagina">${T.PANEL_GRABACIONES}</h1>
  </div>
  <section class="tarjeta tarjeta-grabar heroe-grabar entra-bloque" data-testid="heroe-grabar">
    <div class="ico-grabar-mic" aria-hidden="true">${icono('audio-input-microphone', 22, 'ico-btn')}</div>
    <div class="grabar-col">
      <div class="grabar-tit">${T.ACC_GRABAR}</div>
      <div class="grabar-sub">${escapeHtml(T.GRABAR_SUB)}</div>
    </div>
    <span class="meta" data-testid="grab-tiempo">${grab?.grabando ? `${escapeHtml(T.REC_GRABANDO)} ${marcaSeg(grab.segundos)}` : ''}</span>
    <button type="button" class="boton-principal boton-grabar boton-grande" data-grab-llamada data-testid="grab-llamada" aria-pressed="${grab?.grabando ? 'true' : 'false'}">
      <span class="punto-rojo"></span><span>${escapeHtml(grab?.grabando ? T.ACCION_DETENER : T.ACCION_GRABAR)}</span>
    </button>
  </section>
  <div class="grab-layout entra-bloque">
    <aside class="lado-llamadas">
      <input class="buscar" data-testid="buscar-grabaciones" type="search" placeholder="${escapeAttr(T.PANEL_BUSCAR_GRAB)}" />
      <div class="lista-llamadas" data-testid="lista-grabaciones">${lista}</div>
    </aside>
    <section class="detalle-notas">${detalle}</section>
  </div>`
}

export function renderDialogoNuevaTarea(): string {
  return `<div class="dialogo-fondo" data-testid="dlg-tarea" role="dialog">
    <div class="dialogo-vidrio">
      <h2 class="titulo-seccion">${T.ACCION_NUEVA_TAREA}</h2>
      <p class="meta">${T.PANEL_LENG_NATURAL.replace('{ejemplo}', T.TAREAS_PLACEHOLDER)}</p>
      <div class="campo"><label>${escapeHtml(T.PANEL_TEXTO)}</label><input data-testid="dlg-tarea-input" type="text" placeholder="${escapeAttr(T.TAREAS_PLACEHOLDER)}" autofocus /></div>
      <p class="meta" data-testid="dlg-tarea-preview"></p>
      <div class="dialogo-acc">
        <button type="button" class="boton-vidrio" data-dlg-cancel>${T.BTN_CANCELAR}</button>
        <button type="button" class="boton-principal" data-testid="dlg-tarea-ok">${T.PANEL_CREAR}</button>
      </div>
    </div>
  </div>`
}

export function renderDialogoNuevoEvento(): string {
  return `<div class="dialogo-fondo" data-testid="dlg-evento" role="dialog">
    <div class="dialogo-vidrio">
      <h2 class="titulo-seccion">${T.PANEL_NUEVO_EVENTO}</h2>
      <p class="meta">${T.PANEL_EJ_EVENTO.replace('{ejemplo}', T.CAL_PLACEHOLDER)}</p>
      <div class="campo"><label>${escapeHtml(T.PANEL_FRASE)}</label><input data-testid="dlg-evento-input" type="text" placeholder="${escapeAttr(T.CAL_PLACEHOLDER)}" autofocus /></div>
      <p class="meta" data-testid="dlg-evento-preview"></p>
      <div class="dialogo-acc">
        <button type="button" class="boton-vidrio" data-dlg-cancel>${T.BTN_CANCELAR}</button>
        <button type="button" class="boton-principal" data-testid="dlg-evento-ok">${T.PANEL_CREAR}</button>
      </div>
    </div>
  </div>`
}

/** Dialogo Mover evento (Linux _mover_gcal): nuevo inicio en ISO o como se habla. */
export function renderDialogoMover(): string {
  return `<div class="dialogo-fondo" data-testid="dlg-mover" role="dialog">
    <div class="dialogo-vidrio">
      <h2 class="titulo-seccion">${escapeHtml(T.CAL_MOVER_TIT)}</h2>
      <p class="meta">${escapeHtml(T.CAL_MOVER_BODY)}</p>
      <div class="campo"><label>${escapeHtml(T.CAL_MOVER_CAMPO)}</label><input data-testid="dlg-mover-input" type="text" placeholder="${escapeAttr(T.PANEL_MOVER_PH)}" autofocus /></div>
      <p class="meta" data-testid="dlg-mover-preview"></p>
      <div class="dialogo-acc">
        <button type="button" class="boton-vidrio" data-dlg-cancel>${T.BTN_CANCELAR}</button>
        <button type="button" class="boton-principal" data-testid="dlg-mover-ok">${escapeHtml(T.CAL_MOVER)}</button>
      </div>
    </div>
  </div>`
}

export function renderDialogoEnsenar(frase: string): string {
  return `<div class="dialogo-fondo" data-testid="dlg-ensenar" role="dialog">
    <div class="dialogo-vidrio">
      <h2 class="titulo-seccion">${T.LEXA_ENSENAR_TIT}</h2>
      <p class="meta">${T.PANEL_LEXA_OYO.replace('{frase}', escapeHtml(frase))}</p>
      <div class="campo"><label>${escapeHtml(T.PANEL_ORDEN)}</label><input data-testid="dlg-ensenar-input" type="text" placeholder="${escapeAttr(T.PANEL_ENSENAR_PH)}" autofocus /></div>
      <div class="dialogo-acc">
        <button type="button" class="boton-vidrio" data-dlg-cancel>${T.BTN_CANCELAR}</button>
        <button type="button" class="boton-principal" data-testid="dlg-ensenar-ok">${T.BTN_GUARDAR}</button>
      </div>
    </div>
  </div>`
}

export function renderDialogoResumen(texto: string): string {
  return `<div class="dialogo-fondo" data-testid="dlg-resumen" role="dialog">
    <div class="dialogo-vidrio" style="width:min(560px,100%)">
      <h2 class="titulo-seccion">${T.PANEL_RESUMEN_DIA}</h2>
      <pre style="white-space:pre-wrap;font:inherit;margin:0 0 12px">${escapeHtml(texto)}</pre>
      <div class="dialogo-acc">
        <button type="button" class="boton-vidrio" data-dlg-leer>${T.PANEL_LEER_VOZ}</button>
        <button type="button" class="boton-principal" data-dlg-cancel>${T.BTN_CERRAR}</button>
      </div>
    </div>
  </div>`
}

export function renderBuscarOverlay(hits: HitBuscarPanel[], q: string, sel = 0): string {
  const filas =
    hits.length === 0
      ? `<p class="vacio">${q.trim() ? T.PANEL_NADA_BUSQUEDA : T.PANEL_ESCRIBI_SECCION}</p>`
      : hits
          .map(
            (h, i) => `<button type="button" class="fila-buscar${i === sel ? ' es-sel' : ''}" data-hit="${i}">
        <span class="meta">${escapeHtml(h.tipo)}</span>
        <span class="cuerpo">${escapeHtml(h.titulo)}</span>
        <span class="meta">${escapeHtml(h.sub)}</span>
      </button>`,
          )
          .join('')
  return `<div class="buscar-fondo" data-testid="buscar-global" role="dialog">
    <div class="buscar-vidrio">
      <input class="buscar" data-testid="buscar-global-input" type="search" placeholder="${escapeAttr(T.PANEL_BUSCAR_GLOBAL)}" value="${escapeAttr(q)}" />
      <div class="lista-buscar">${filas}</div>
    </div>
  </div>`
}

export function renderPapeleraLista(items: ItemPapeleraPanel[]): string {
  if (!items.length) return `<p class="vacio">${T.PANEL_PAPELERA_VACIA}</p>`
  return items
    .map(
      (it) => `<div class="fila-ajustes">
      <div><div class="fila-ajustes-tit">${escapeHtml(it.titulo)}</div>
      <div class="fila-ajustes-sub">${it.tipo} · ${escapeHtml(it.borrada.slice(0, 16).replace('T', ' '))}</div></div>
      <button type="button" class="boton-vidrio" data-pap-rest="${it.id}">${T.PANEL_RESTAURAR}</button>
    </div>`,
    )
    .join('<div class="sep"></div>')
}

export type AjustesCat = 'general' | 'claves' | 'aprende' | 'voz' | 'dictado' | 'grabaciones' | 'calendario' | 'privacidad' | 'sistema' | 'papelera'

export const AJUSTES_CATS: Array<{ id: AjustesCat; label: string }> = [
  { id: 'general', label: T.AJUSTES_CAT_GENERAL },
  { id: 'claves', label: T.AJUSTES_CAT_CLAVES },
  { id: 'aprende', label: T.AJUSTES_CAT_APRENDE },
  { id: 'voz', label: T.PANEL_VOZ_ATAJOS },
  { id: 'dictado', label: T.PANEL_DICTADO_GRAB },
  { id: 'grabaciones', label: T.AJUSTES_CAT_GRABACIONES },
  { id: 'calendario', label: T.PANEL_CALENDARIO },
  { id: 'privacidad', label: T.AJUSTES_CAT_PRIV },
  { id: 'sistema', label: T.AJUSTES_CAT_SIST },
  { id: 'papelera', label: T.AJUSTES_CAT_PAPELERA },
]

/** Fila tipo macOS de Linux (_fila_ajustes): ícono + título/subtítulo + control a la derecha. */
function filaAj(ico: string | null, tit: string, sub: string, control = ''): string {
  return `<div class="fila-ajustes">
    ${ico ? icono(ico, 24, 'fila-ajustes-icono') : ''}
    <div class="fila-ajustes-col">
      <div class="fila-ajustes-tit">${escapeHtml(tit)}</div>
      <div class="fila-ajustes-sub">${sub ? escapeHtml(sub) : '&nbsp;'}</div>
    </div>
    ${control ? `<div class="fila-ajustes-ctl">${control}</div>` : ''}
  </div>`
}

function interruptorAj(testid: string, on: boolean, deshabilitado = false): string {
  return `<button type="button" class="interruptor${on ? ' on' : ''}" data-testid="${testid}" role="switch" aria-checked="${on}"${deshabilitado ? ' disabled' : ''}>
    <span class="interruptor-knob"></span>
  </button>`
}

function tarjetaAj(...filas: string[]): string {
  return `<section class="tarjeta">${filas.join('<div class="sep"></div>')}</section>`
}

import { sonidoRecordatorio } from '../../core/recordatorioSonido'
import { PASOS_ARRANQUE, esUltimoPaso, pasoAcotado } from '../../core/arranque'
import { formatearEnv } from '../../core/presupuesto'
import { formatearUsd } from '../../core/util'


export interface AjustesCtx {
  prefs: PrefsPanel
  claves: ClavesEstado
  dicc: Array<[string, string]>
  pap: ItemPapeleraPanel[]
  versionApp: string
  aviso: string
  tema: { id: string; label: string }[]
}

/** Chips Español / English (Linux: Ajustes › General). Se aplican al reiniciar. */
export function idiomaControl(prefs: PrefsPanel): string {
  const activo = prefs.idioma || prefs.idiomaActivo
  const chips: Array<[string, string]> = [
    ['es', T.IDIOMA_APP_ES],
    ['en', T.IDIOMA_APP_EN],
  ]
  const botones = chips.map(([id, label]) => `<button type="button" class="chip${activo === id ? ' activo' : ''}" data-idioma="${id}">${escapeHtml(label)}</button>`).join('')
  const pendiente = activo !== prefs.idiomaActivo
  const aviso = pendiente
    ? `<div class="fila-botones"><span class="meta" data-testid="idioma-aviso">${escapeHtml(T.REINICIAR_APLICAR)}</span><button type="button" class="boton-principal" data-testid="idioma-reiniciar">${escapeHtml(T.REINICIAR_BTN)}</button></div>`
    : ''
  return `<div class="segmento">${botones}</div>${aviso}`
}

/** Contenido de cada categoría de Ajustes, con la misma estructura que Linux: título + tarjetas de filas. */
export function renderAjustesPagina(cat: AjustesCat, c: AjustesCtx): string {
  const titulo = AJUSTES_CATS.find((x) => x.id === cat)?.label || ''
  const h1 = `<h1 class="titulo-pagina">${escapeHtml(titulo)}</h1>`
  const cab = cat === 'claves' ? `<div class="con-titulo">${h1}${ayudaComoFunciona()}</div>` : h1
  const { prefs } = c
  let cuerpo = ''
  if (cat === 'general') {
    const chip = (t: string, label: string) =>
      `<button type="button" class="chip${prefs.tema === t ? ' activo' : ''}" data-tema="${t}">${escapeHtml(label)}</button>`
    const chips = `<div class="segmento">${c.tema.map((t) => chip(t.id, t.label)).join('')}</div>`
    cuerpo = [
      tarjetaAj(filaAj('notifications-disabled', T.MODO_SILENCIO, T.MODO_SILENCIO_DET, interruptorAj('toggle-silencio', prefs.modoSilencio))),
      tarjetaAj(filaAj('preferences-desktop-appearance', T.AJ_TEMA, T.AJ_TEMA_DET, chips)),
      tarjetaAj(filaAj('preferences-desktop-locale', T.IDIOMA_APP, T.IDIOMA_APP_DET, idiomaControl(prefs))),
      tarjetaAj(filaAj('folder-documents', T.OBSIDIAN_CARPETA, T.OBSIDIAN_CARPETA_DET, cerebroControl(prefs))),
      tarjetaAj(filaAj('go-home', T.PANEL_AJ_AUTOARRANQUE, T.PANEL_AJ_AUTOARRANQUE_DET, interruptorAj('toggle-arranque', prefs.autoarranque))),
      tarjetaAj(filaAj('preferences-desktop-accessibility', T.REDUCIR, T.REDUCIR_DET, interruptorAj('toggle-mov', prefs.reducirMovimiento))),
      tarjetaAj(filaAj('audio-volume-high', T.PANEL_AJ_SONIDO_REC, T.PANEL_AJ_SONIDO_REC_DET, interruptorAj('toggle-rec', sonidoRecordatorio(prefs), prefs.modoSilencio))),
      tarjetaAj(
        filaAj('help-about', T.ARRANQUE_TIT, T.RECORRIDO_DET, `<button type="button" class="boton-vidrio" data-testid="abrir-arranque">${escapeHtml(T.ARRANQUE_REABRIR)}</button>`),
      ),
      '<div data-testid="actualizacion-ajustes-slot"></div>',
    ].join('')
  } else if (cat === 'claves') {
    const llevas = T.PRESU_LLEVAS.replace('{usd}', formatearUsd(prefs.gastoApiMes, 2))
    const ctrl = `<div class="ctrl-unidad"><input class="campo-compacto" data-testid="presupuesto-api" inputmode="decimal" value="${escapeAttr(formatearEnv(prefs.presupuestoApi))}" aria-label="${escapeAttr(T.PRESU_API)}" /><span class="unidad-ctrl">USD</span></div>`
    cuerpo = `
      <div class="conexiones" data-testid="conexiones-slot"></div>
      ${tarjetaAj(filaAj(null, T.PRESU_API, llevas, ctrl))}`
  } else if (cat === 'aprende') {
    cuerpo = `<div class="conexiones" data-testid="aprende-slot"></div>`
  } else if (cat === 'voz') {
    const campo = (testid: string, valor: string) =>
      `<input class="keycap keycap-campo" data-testid="${testid}" value="${escapeAttr(valor)}" aria-label="${T.PANEL_TECLA}" />`
    cuerpo = `
      <section class="tarjeta">
        <div class="fila-ajustes fila-atajo"><div class="fila-ajustes-tit fila-ajustes-col">${T.PANEL_MODO_DICTADO}</div>
          <div class="segmento">
            <button type="button" class="chip${prefs.modoTecla === 'mantenido' ? ' activo' : ''}" data-modo="mantenido">${T.PANEL_MANTENIDO}</button>
            <button type="button" class="chip${prefs.modoTecla === 'alternado' ? ' activo' : ''}" data-modo="alternado">${T.PANEL_ALTERNADO}</button>
          </div>
        </div>
        <div class="sep"></div>
        <div class="fila-ajustes fila-atajo"><div class="fila-ajustes-tit fila-ajustes-col">${T.PANEL_DICTADO}</div>${campo('tecla-dictado', prefs.teclaDictado)}</div>
        <div class="sep"></div>
        <div class="fila-ajustes fila-atajo"><div class="fila-ajustes-tit fila-ajustes-col">${T.VENTANA}</div>${campo('tecla-ordenes', prefs.teclaOrdenes)}</div>
      </section>
      <div class="fila-botones"><button type="button" class="boton-vidrio" data-testid="guardar-teclas">${T.PANEL_GUARDAR_ATAJOS}</button></div>
      <p class="meta">${T.PANEL_TECLA_NOTA.replace('{prox}', PROX)}</p>`
  } else if (cat === 'dictado') {
    const lista =
      c.dicc.length === 0
        ? `<p class="vacio">${T.PANEL_SIN_PARES}</p>`
        : c.dicc
            .map(
              ([m, b]) =>
                filaAj(null, `${m} → ${b}`, '', `<button type="button" class="boton-vidrio" data-dicc-del="${escapeAttr(m)}">${T.BTN_BORRAR}</button>`),
            )
            .join('<div class="sep"></div>')
    cuerpo = `
      ${tarjetaAj(
        filaAj('media-playback-stop', T.TOPE_GRAB, T.PANEL_TOPE_DET, `<button type="button" class="boton-vidrio prox-btn-win" disabled title="${PROX}">${PROX}</button>`),
      )}
      <h2 class="titulo-seccion">${T.PANEL_DICC_PERSONAL}</h2>
      <section class="tarjeta">
        <div class="fila-botones fila-dicc">
          <input class="campo-clave" data-testid="dicc-mal" placeholder="${escapeAttr(T.DICC_MAL)}" />
          <input class="campo-clave" data-testid="dicc-bien" placeholder="${escapeAttr(T.DICC_BIEN)}" />
          <button type="button" class="boton-principal" data-testid="dicc-add">${T.PANEL_AGREGAR}</button>
        </div>
      </section>
      <section class="tarjeta" data-testid="dicc-lista">${lista}</section>`
  } else if (cat === 'grabaciones') {
    cuerpo = `${tarjetaAj(
        filaAj('audio-volume-high', T.LLAM_RESUMEN_AUTO_SW, T.LLAM_RESUMEN_AUTO_DET, interruptorAj('toggle-resumir-auto', prefs.resumirLlamadasAuto)),
      )}
      <section class="tarjeta"><div class="cuerpo" data-testid="privacidad-grabaciones">${escapeHtml(T.LLAM_PRIVACIDAD)}</div></section>`
  } else if (cat === 'calendario') {
    cuerpo = tarjetaAj(
      '<div data-testid="ical-ajustes-slot"></div>',
    )
  } else if (cat === 'privacidad') {
    cuerpo = `
      <section class="tarjeta"><div class="cuerpo">${escapeHtml(T.PRIVACIDAD)}</div></section>
      ${tarjetaAj(
        filaAj('user-trash', T.BORRAR_DATOS, T.PANEL_HIST_TAREAS_TXT, `<button type="button" class="boton-vidrio boton-peligro" data-testid="borrar-datos">${escapeHtml(T.BORRAR_DATOS)}</button>`),
      )}
      ${c.aviso ? `<p class="aviso-ok">${escapeHtml(c.aviso)}</p>` : ''}`
  } else if (cat === 'sistema') {
    cuerpo = `
      ${tarjetaAj(
        filaAj('computer', T.PANEL_REGISTRO, T.PANEL_REGISTRO_DET, `<button type="button" class="boton-vidrio" data-testid="abrir-logs">${T.PANEL_ABRIR_LOGS}</button>`),
        filaAj('document-save', T.PANEL_EXPORTAR_DATOS, T.PANEL_JSON_DESC, `<button type="button" class="boton-vidrio" data-testid="exportar-datos">${T.PANEL_EXPORTAR}</button>`),
        filaAj('network-server', T.PANEL_ESTADO_SIS, 'PipeWire, ydotool, Piper…', `<button type="button" class="boton-vidrio prox-btn-win" disabled title="${PROX}">${PROX}</button>`),
      )}
      <p class="meta" data-testid="version-app">Lexa Agent ${escapeHtml(c.versionApp || '…')}</p>`
  } else {
    cuerpo = `
      ${tarjetaAj(filaAj('user-trash', T.PANEL_VACIAR_PAP, T.PANEL_VACIAR_PAP_DET, `<button type="button" class="boton-vidrio boton-peligro" data-testid="vaciar-papelera">${T.PANEL_VACIAR}</button>`))}
      <section class="tarjeta" data-testid="papelera-lista">${renderPapeleraLista(c.pap)}</section>`
  }
  return `${cab}<div class="ajustes-cuerpo" data-testid="ajustes-${cat}">${cuerpo}</div>`
}

/** Primer arranque (Linux: _armar_arranque + _pintar_arranque): tarjeta centrada con un paso a la vez. */
export function renderArranque(paso: number): string {
  const total = PASOS_ARRANQUE.length
  const p = pasoAcotado(paso, total)
  const ultimo = esUltimoPaso(p, total)
  const cuerpo =
    p === 0
      ? `<div class="etiqueta">${escapeHtml(T.ARRANQUE_PASO1)}</div>
         <div class="cuerpo">${escapeHtml(T.ARRANQUE_PASO1_DET)}</div>
         <div class="meta" data-arr-mic>&nbsp;</div>`
      : p === 1
        ? `<div class="etiqueta">${escapeHtml(T.ARRANQUE_PASO2)}</div>
           <div class="cuerpo">${escapeHtml(T.ARRANQUE_PASO2_DET)}</div>
           <div class="meta">${escapeHtml(T.ARRANQUE_PASO2_CIFRADO)}</div>`
        : `<div class="etiqueta">${escapeHtml(T.ARRANQUE_PASO3)}</div>
           <div class="cuerpo">${escapeHtml(T.ARRANQUE_PASO3_DET)}</div>`
  return `
  <div class="arranque-fondo" data-testid="arranque" role="dialog" aria-modal="true" aria-labelledby="arranque-tit">
    <div class="arranque-vidrio">
      <div id="arranque-tit" class="titulo-seccion">${escapeHtml(T.ARRANQUE_TIT)}</div>
      <div class="meta">${escapeHtml(T.ARRANQUE_SUB)}</div>
      <div class="arranque-cuerpo">
        <div class="meta">${escapeHtml(T.ARRANQUE_PASO_DE.replace('{n}', String(p + 1)).replace('{total}', String(total)))}</div>
        ${cuerpo}
      </div>
      <div class="arranque-acc">
        <button type="button" class="boton-vidrio arranque-saltear" data-arr="saltear" data-testid="arranque-saltear">${escapeHtml(T.ARRANQUE_SALTEAR)}</button>
        <button type="button" class="boton-vidrio" data-arr="atras" data-testid="arranque-atras"${p === 0 ? ' disabled' : ''}>${escapeHtml(T.ARRANQUE_ATRAS)}</button>
        <button type="button" class="boton-principal" data-arr="sig" data-testid="arranque-sig">${escapeHtml(ultimo ? T.ARRANQUE_LISTO : T.ARRANQUE_SIGUIENTE)}</button>
      </div>
    </div>
  </div>`
}
