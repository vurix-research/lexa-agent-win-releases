import { llenarConexiones } from './conexionesAjustes'
import { llenarAprende } from './aprendeAjustes'
import { type DestinoInicio, enlazarInicio, renderInicio } from './inicio'
import { enlazarCerebroAjustes } from './cerebroAjustes'
import { enlazarNotaRapida, notaRapidaHtml } from './notaRapida'
import './panel.css'
import './diseno.css'
import { llenarSlotActualizacion, montarActualizacion } from './actualizacion'
import type {
  AvisoEstado,
  ClavesEstado,
  EntradaHistPanel,
  PanelInicio,
  PanelLexa,
  PrefsPanel,
  Tema,
} from '../../shared/ipc'
import { T, IDIOMA_ACTUAL } from '../../core/textos'
import { formatearHora, formatearUsd, miles } from '../../core/util'
import { formatearEnv, parsearTope } from '../../core/presupuesto'
import { PASOS_ARRANQUE, pasoAcotado } from '../../core/arranque'
import { icono } from './iconos'
import { sinMicrofono } from '../../core/microfono'
import { alternarTodas, idsVisibles, podarSeleccion, textoContadorSeleccion } from '../../core/seleccionTareas'
import { esIsoConHora, fechasMovidas } from '../../core/moverEvento'
import {
  renderAtajosDictado,
  renderCalendarioAjustes,
  renderEstilosDictado,
  wireAtajosDictado,
  wireCalendarioAjustes,
  wireCalendarioLink,
  wireEstilosDictado,
  type EstadoAtajos,
  type EstadoEstilos,
} from './conexiones.js'
import { abrirOrdenarCalendario, renderGcalAjustes, wireGcalAjustes } from './gcal'
import {
  svgBarraPedido,
  svgNudo,
  svgEsferaViva,
  hostApilada,
  hostHeatmap,
  hostLinea,
  hostTiraHoras,
  colorAcento,
  colorVerde,
  hostSpark,
  montarGraficos,
  repintarGraficos,
} from './graficos'
import {
  escapeHtml,
  escapeAttr,
  toast,
  hablarTexto,
  grabarAudioPanel,
  renderAgenda,
  renderGrabaciones,
  type EstadoGrabPanel,
  renderDialogoNuevaTarea,
  renderDialogoMover,
  renderDialogoNuevoEvento,
  renderDialogoEnsenar,
  renderDialogoResumen,
  renderBuscarOverlay,
  renderAjustesPagina,
  renderArranque,
  AJUSTES_CATS,
  type AjustesCat,
} from './secciones'
import type {
  GrabacionPanel,
  HitBuscarPanel,
  ItemPapeleraPanel,
  EventoPanel,
  PanelAgenda,
  PanelTareas,
  TarjetaVisionPanel,
} from '../../shared/ipc'
import { montarNotasGrab, reproducirMezcla, transcribir } from './llamadas'
import { crearGrabadorLlamada, type GrabadorLlamada, type MediosDeps, type RecorderLike } from './grabadorLlamada'
import { estadoInicial, segundosGrabados, transicionGrabacion, type EstadoGrabacion } from '../../core/grabacionLlamadaEstado'
import { marcaSeg } from '../../core/llamadasAudio'

type Seccion = 'inicio' | 'lexa' | 'agenda' | 'grabaciones' | 'dictado' | 'ajustes'

const NAV_MAIN: Array<{ id: Seccion; label: string; icono: string }> = [
  { id: 'inicio', label: T.TITULO_PAGINA['inicio'] ?? '', icono: 'go-home' },
  { id: 'lexa', label: T.TITULO_PAGINA['lexa'] ?? '', icono: 'audio-input-microphone' },
  { id: 'agenda', label: T.TITULO_PAGINA['agenda'] ?? '', icono: 'x-office-calendar' },
  { id: 'grabaciones', label: T.TITULO_PAGINA['grabaciones'] ?? '', icono: 'audio-x-generic' },
  { id: 'dictado', label: T.TITULO_PAGINA['dictado'] ?? '', icono: 'document-open-recent' },
]

const NAV_PIE: Array<{ id: Seccion; label: string; icono: string }> = [
  { id: 'ajustes', label: T.PANEL_AJUSTES, icono: 'emblem-system' },
]

const app = document.getElementById('app')!
document.body.classList.add('panel-body')
document.documentElement.lang = IDIOMA_ACTUAL

let seccion: Seccion = 'inicio'
let reducir = false
let inicioCache: PanelInicio | null = null
let lexaCache: PanelLexa | null = null
let prefsCache: PrefsPanel | null = null
let clavesCache: ClavesEstado | null = null
let versionApp = ''
let avisoBloqueado = false
let usdMesNav = 0

function api() {
  return window.lexa
}

function aplicarTema(tema: Tema): void {
  const oscuro =
    tema === 'oscuro' ||
    (tema === 'sistema' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('tema-oscuro', oscuro)
}

function refrescarMarca(): void {
  const m = document.querySelector('.marca-nudo')
  if (m) m.innerHTML = svgNudo(34)
}

function syncReducedMotion(): void {
  reducir = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  document.documentElement.classList.toggle('reducir-movimiento', reducir)
}

let temaOscuroPrevio = document.documentElement.classList.contains('tema-oscuro')
new MutationObserver(() => {
  const o = document.documentElement.classList.contains('tema-oscuro')
  if (o === temaOscuroPrevio) return
  temaOscuroPrevio = o
  refrescarMarca()
  repintarGraficos()
}).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })

syncReducedMotion()
window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', syncReducedMotion)

function shellHtml(): string {
  const items = (arr: typeof NAV_MAIN) =>
    arr
      .map(
        (n) => `
    <button type="button" class="nav-item" data-nav="${n.id}" data-testid="nav-${n.id}">
      ${icono(n.icono, 24, 'nav-ico')}
      <span class="nav-label">${n.label}</span>
    </button>`,
      )
      .join('')
  return `
  <div class="shell" data-testid="panel">
    <aside class="lado">
      <div class="marca-fila">
        <span class="marca-nudo" data-testid="marca-nudo">${svgNudo(34)}</span>
        <div class="marca" data-testid="marca">${T.APP}</div>
      </div>
      <div class="nav-overlay">
        <div class="indicador-nav" data-testid="indicador"></div>
        <div class="nav-col">
          <nav class="nav" data-testid="nav">${items(NAV_MAIN)}</nav>
          <div class="nav-hueco"></div>
          <button type="button" class="uso-gasto-fila" data-testid="uso-gasto" title="${T.PANEL_VER_DETALLE_GASTO}">
            <span class="meta uso-gasto-tit">${T.USO_GASTO_NAV}</span>
            <span class="uso-gasto-val" data-testid="uso-gasto-val">—</span>
          </button>
          <nav class="nav nav-pie" data-testid="nav-pie">${items(NAV_PIE)}</nav>
        </div>
      </div>
    </aside>
    <main class="main">
      <div class="pagina" data-testid="pagina"></div>
    </main>
  </div>`
}

app.innerHTML = shellHtml()
const pagina = app.querySelector('[data-testid="pagina"]') as HTMLElement
const indicador = app.querySelector('[data-testid="indicador"]') as HTMLElement
const usoGastoVal = app.querySelector('[data-testid="uso-gasto-val"]') as HTMLElement

function moverIndicador(): void {
  const btn = app.querySelector(`[data-nav="${seccion}"]`) as HTMLElement | null
  if (!btn) return
  const ov = app.querySelector('.nav-overlay') as HTMLElement
  const r = btn.getBoundingClientRect()
  const o = ov.getBoundingClientRect()
  indicador.style.transform = `translateY(${r.top - o.top}px)`
  indicador.style.height = `${r.height}px`
  indicador.style.width = `${r.width}px`
}

function stagger(el: HTMLElement): void {
  if (reducir) return
  const items = el.querySelectorAll<HTMLElement>('.entra-bloque, .entra-item, .tarjeta, .tarjeta-kpi')
  items.forEach((node, i) => {
    node.classList.add('entra-bloque')
    node.style.animationDelay = `${i * 40}ms`
  })
}

function animarConteo(root: HTMLElement): void {
  if (reducir) return
  root.querySelectorAll<HTMLElement>('[data-count]').forEach((el) => {
    const dest = Number(el.dataset.count || 0)
    const suffix = el.dataset.suffix || ''
    const start = performance.now()
    const dur = 600
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / dur)
      const eased = 1 - (1 - t) ** 3
      const n = Math.round(dest * eased)
      el.textContent = `${miles(n)}${suffix}`
      if (t < 1) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
}

function cap1(t: string): string {
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t
}

type OrdenFiltro = 'todas' | 'ok' | 'ia' | 'aprendido' | 'fallo' | 'charla'
let ordenFiltro: OrdenFiltro = 'todas'
const ETIQUETAS_ORDEN: Record<OrdenFiltro, string> = {
  todas: T.PANEL_TODAS,
  ok: 'OK',
  ia: T.PANEL_IA,
  aprendido: T.PANEL_APRENDIDO,
  fallo: T.PANEL_NO_ENTENDI,
  charla: T.PANEL_CHARLA_CHIP,
}

function renderLexa(data: PanelLexa): string {
  const k = data.kpis
  const dif = k.vs_ayer
  const subHoy =
    k.hoy || dif ? `${dif >= 0 ? '+' : '−'}${Math.abs(dif)} ${T.PANEL_VS_AYER}` : T.PANEL_SIN_ORDENES
  const pico = k.hora_pico
  const tiles = [
    {
      tit: T.PANEL_ORDENES_HOY,
      num: String(k.hoy),
      sub: subHoy,
      delta: dif !== 0,
      up: dif >= 0,
      extra: k.serie_7.length >= 2 ? `<div class="stat-extra stat-extra-2">${hostSpark(k.serie_7, 41, 'spark-lexa-hoy')}</div>` : '',
    },
    {
      tit: T.PANEL_ENTENDIO,
      num: `${k.resueltas_mes} %`,
      sub: T.PANEL_ORDENES_MES_SUB.replace('{n}', String(k.mes)),
      extra: `<div class="stat-extra stat-extra-14">${svgBarraPedido(k.resueltas_mes / 100, k.resueltas_mes >= 80 ? colorVerde() : colorAcento())}</div>`,
    },
    {
      tit: T.PANEL_HORA_PICO,
      num: pico == null ? '—' : `${pico} h`,
      sub: pico == null ? T.PANEL_SIN_DATOS : T.PANEL_HORA_PICO_SUB.replace('{n}', String(k.horas[pico])),
      extra: pico == null ? '' : `<div class="stat-extra stat-extra-2">${hostTiraHoras(k.horas, 41)}</div>`,
    },
    {
      tit: T.PANEL_SIN_GASTO_IA,
      num: `${k.local_mes} %`,
      sub: T.PANEL_SIN_IA_SUB,
      extra: `<div class="stat-extra stat-extra-14">${svgBarraPedido(k.local_mes / 100, colorAcento())}</div>`,
    },
  ]

  const noEnt =
    data.noEntendidas.length === 0
      ? `<p class="vacio">${T.PANEL_VACIO_NO_ENTENDIDAS}</p>`
      : data.noEntendidas
          .map(
            (pe, i) => `${i ? '<div class="sep"></div>' : ''}
        <div class="fila-ensenar">
          <span class="cuerpo fila-ensenar-tit">“${escapeHtml(pe.frase)}”</span>
          <span class="meta">${pe.n}×</span>
          <button type="button" class="boton-vidrio" data-ensenar="${escapeAttr(pe.frase)}">${T.LEXA_ENSENAR}</button>
        </div>`,
          )
          .join('')

  const maxTop = Math.max(1, ...data.topPedidos.map((t) => t.n))
  const tops =
    data.topPedidos.length === 0
      ? `<p class="vacio">${T.PANEL_VACIO_REPETIDOS}</p>`
      : data.topPedidos
          .map(
            (t) => `<div class="top-pedido">
          <div class="top-pedido-cab"><span class="cuerpo top-pedido-tit">${escapeHtml(t.frase)}</span><span class="meta">${t.n}</span></div>
          ${svgBarraPedido(t.n / maxTop, colorAcento())}
        </div>`,
          )
          .join('')

  const hayHeat = data.heatmap.some((r) => r.some((v) => v > 0))
  const heat = !hayHeat
    ? `<p class="vacio">${T.PANEL_VACIO_4SEM}</p>`
    : `${hostHeatmap(data.heatmap)}
       ${
         pico != null
           ? `<p class="meta">${T.PANEL_TOTAL_HORA.replace('{h}', String(pico)).replace('{n}', String(k.horas[pico]))}</p>${hostTiraHoras(k.horas, 84)}`
           : ''
       }`

  const semanas = data.aciertoSemanas
  let mejoraDelta = ''
  if (semanas.length >= 2) {
    const d = semanas[semanas.length - 1]!.pct - semanas[semanas.length - 2]!.pct
    mejoraDelta = `<span class="meta ${d >= 0 ? 'delta-sube' : 'delta-baja'}">${d >= 0 ? '+' : '−'}${Math.abs(d)} pts ${T.PANEL_VS_SEMANA}</span>`
  }
  const meses = T.UTIL_MESES_CORTO
  const mejora =
    semanas.length < 2
      ? `<p class="vacio">${T.PANEL_VACIO_TENDENCIA}</p>`
      : `<span class="meta">${T.PANEL_TENDENCIA_SUB}</span>
         ${hostLinea(
           semanas.map((w) => w.pct),
           semanas.map((w) => {
             const d = w.lunes
             return `${Number(d.slice(8, 10))} ${meses[Number(d.slice(5, 7)) - 1]}`
           }),
           132,
         )}`

  const res = data.resolucion
  const resSum = res.local + res.ia + res.charla + res.fallo
  const apilada =
    resSum > 0
      ? `<span class="meta">${T.PANEL_RESOLUCION_SUB}</span>
         ${hostApilada([
           { label: T.PANEL_LOCAL, n: res.local, tono: 'acento' },
           { label: T.PANEL_IA, n: res.ia, tono: 'claro' },
           { label: T.PANEL_CHARLA, n: res.charla, tono: 'gris' },
           { label: T.PANEL_NO_ENTENDIO, n: res.fallo, tono: 'grafito' },
         ])}`
      : ''

  const tipoPunto = (t: string): string =>
    t === 'fallo' ? 'fallo' : t === 'ia' ? 'ia' : t === 'aprendido' ? 'aprendido' : 'local'
  const tipoDeFiltro: Record<OrdenFiltro, string | null> = {
    todas: null,
    ok: 'local',
    ia: 'ia',
    aprendido: 'aprendido',
    fallo: 'fallo',
    charla: 'charla',
  }
  const filtroTipo = tipoDeFiltro[ordenFiltro]
  const ordenesVista = filtroTipo ? data.ultimas.filter((o) => o.tipo === filtroTipo) : data.ultimas
  const chipsOrden = `<div class="segmento segmento-ordenes" data-testid="filtro-ordenes">${(
    Object.keys(ETIQUETAS_ORDEN) as OrdenFiltro[]
  )
    .map(
      (f) => `<button type="button" class="chip${ordenFiltro === f ? ' activo' : ''}" data-orden-filtro="${f}">${ETIQUETAS_ORDEN[f]}</button>`,
    )
    .join('')}</div>`
  const ultimas =
    ordenesVista.length === 0
      ? `${chipsOrden}<p class="vacio">${T.PANEL_VACIO_ORDENES}</p>`
      : `${chipsOrden}${ordenesVista
          .slice(0, 5)
          .map(
            (o, i) => `${i ? '<div class="sep"></div>' : ''}<div class="orden-fila">
          <div class="orden-meta">
            <span class="punto-orden orden-${tipoPunto(o.tipo)}" title="${escapeAttr(o.tipo)}"></span>
            <span class="meta">${escapeHtml(formatearHora(o.fecha))}</span>
            <span class="meta orden-res">${escapeHtml(cap1(o.tipo))}</span>
          </div>
          <div class="cuerpo">${escapeHtml(o.frase || '—')}</div>
        </div>`,
          )
          .join('')}`

  return `
  <div class="cabecera-pagina entra-bloque">
    <h1 class="titulo-pagina">${T.VENTANA}</h1>
  </div>
  <section class="heroe-lexa entra-bloque" data-testid="heroe-lexa">
    <div class="heroe-cab">
      <div class="centro-lexa">
        ${svgEsferaViva(82, data.estado.clave)}
        <div class="estado-lexa">
          <span class="punto-estado ${data.estado.clave}"></span>
          <div class="estado-col">
            <div class="titulo-seccion" data-testid="lexa-estado">${escapeHtml(data.estado.texto)}</div>
            <div class="meta">${escapeHtml(cap1(data.estado.mic_txt))}</div>
            <div class="meta">${T.LEXA_DICTADO_ETIQ}: ${escapeHtml(data.estado.dictado_txt)} · ${T.LEXA_CHARLA}: ${escapeHtml(data.estado.charla_txt)}</div>
          </div>
        </div>
      </div>
      <div class="lexa-controles">
        <div class="lexa-oido">
          <span class="meta">${T.MODO_CHARLA}</span>
          <button type="button" class="interruptor${data.modoCharla ? ' on' : ''}" data-testid="modo-charla" aria-checked="${data.modoCharla}" role="switch">
            <span class="interruptor-knob"></span>
          </button>
        </div>
      </div>
    </div>
    <div class="campo-lexa" data-testid="charla-box">
      <input class="barra-campo" data-testid="charla-input" type="text" placeholder="${escapeAttr(T.PANEL_CHARLA_PH)}" />
      <button type="button" class="boton-principal boton-acceso boton-mic" data-testid="hablar-lexa" title="${escapeAttr(T.BARRA_HABLAR_TIP)}" aria-label="${escapeAttr(T.LEXA_HABLAR)}">${icono('audio-input-microphone', 20)}</button>
      <button type="button" class="boton-vidrio" data-testid="charla-enviar">${T.PANEL_CHARLAR}</button>
    </div>
    <div class="sep"></div>
    <div class="stats-lexa" data-testid="stats-lexa">
      ${tiles
        .map(
          (s) => `<div class="stat-lexa">
            <div class="etiqueta">${s.tit}</div>
            <div class="numero">${s.num}</div>
            <div class="meta${s.delta ? (s.up ? ' delta-sube' : ' delta-baja') : ''}">${s.sub}</div>
            ${s.extra || ''}
          </div>`,
        )
        .join('')}
    </div>
  </section>
  <div class="grilla-2">
    <section class="tarjeta entra-bloque" data-testid="ultimas-ordenes">
      <h2 class="titulo-seccion">${T.ULTIMAS_ORDENES}</h2>
      ${ultimas}
    </section>
    <section class="tarjeta entra-bloque" data-testid="lo-que-mas">
      <h2 class="titulo-seccion">${T.LO_QUE_MAS}</h2>
      ${tops}
    </section>
  </div>
  <div class="grilla-2">
    <section class="tarjeta entra-bloque" data-testid="no-entendio">
      <h2 class="titulo-seccion">${T.LEXA_NO_ENTENDI}</h2>
      <span class="meta">${T.LEXA_NO_ENTENDI_DET}</span>
      ${noEnt}
    </section>
    <section class="tarjeta entra-bloque" data-testid="mejora">
      <div class="cab-flex">
        <h2 class="titulo-seccion">${T.PANEL_LEXA_MEJORA}</h2>
        ${mejoraDelta}
      </div>
      ${mejora}
      ${apilada}
    </section>
  </div>
  <section class="tarjeta entra-bloque" data-testid="heatmap-card">
    <h2 class="titulo-seccion">${T.LEXA_MAPA_CALOR}</h2>
    ${heat}
  </section>`
}

type PestanaDictado = 'historial' | 'diccionario' | 'atajos' | 'estilos'
let dictadoPestana: PestanaDictado = 'historial'
/** Pestañas como las de Linux (Historial / Diccionario / Atajos de texto / Estilos). */
const PESTANAS_DICTADO: Array<[PestanaDictado, string]> = [
  ['historial', T.PANEL_NOMBRE_HISTORIAL],
  ['diccionario', T.PANEL_NOMBRE_DICCIONARIO],
  ['atajos', T.PANEL_ATAJOS_TEXTO],
  ['estilos', T.PANEL_NOMBRE_ESTILOS],
]

function renderDiccionarioDictado(dicc: Array<[string, string]>): string {
  const lista =
    dicc.length === 0
      ? `<p class="vacio">${T.PANEL_SIN_PARES}</p>`
      : dicc
          .map(
            ([m, b]) => `<div class="fila-ajustes"><div class="fila-ajustes-col"><div class="fila-ajustes-tit">${escapeHtml(m)} → ${escapeHtml(b)}</div></div>
        <button type="button" class="boton-vidrio" data-dicc-del="${escapeAttr(m)}">${T.BTN_BORRAR}</button></div>`,
          )
          .join('<div class="sep"></div>')
  return `
  <section class="tarjeta">
    <div class="fila-botones fila-dicc">
      <input class="campo-clave" data-testid="dicc-mal" placeholder="mal" />
      <input class="campo-clave" data-testid="dicc-bien" placeholder="bien" />
      <button type="button" class="boton-principal" data-testid="dicc-add">${T.PANEL_AGREGAR}</button>
    </div>
  </section>
  <section class="tarjeta" data-testid="dicc-lista">${lista}</section>`
}

function renderDictado(items: EntradaHistPanel[], q: string, dicc: Array<[string, string]>): string {
  const tabs = `<div class="segmento segmento-dictado" data-testid="dictado-pestanas">${PESTANAS_DICTADO.map(
    ([id, label]) => `<button type="button" class="chip${dictadoPestana === id ? ' activo' : ''}" data-dictado-pestana="${id}">${label}</button>`,
  ).join('')}</div>`
  const cab = `<div class="cabecera entra-bloque"><h1 class="titulo-pagina">${T.PANEL_DICTADO}</h1></div>${tabs}`
  if (dictadoPestana === 'diccionario') return `${cab}${renderDiccionarioDictado(dicc)}`
  if (dictadoPestana === 'atajos') return `${cab}${renderAtajosDictado(estAtajos)}`
  if (dictadoPestana === 'estilos') return `${cab}${renderEstilosDictado(estEstilos)}`
  let cuerpo: string
  if (items.length === 0) {
    cuerpo = `<p class="vacio">${q.trim() ? T.HIST_VACIO_Q : T.HIST_VACIO}</p>`
  } else {
    cuerpo = items
      .map(
        (e, i) => `<article class="tarjeta-hist entra-item" data-hist="${i}">
        <div class="hist-texto">${escapeHtml(e.texto)}</div>
        <div class="hist-meta">
          <span class="chip-meta">${escapeHtml(e.app || 'dictado')}</span>
          <span>${escapeHtml(formatearHora(e.fecha))}</span>
          <button type="button" class="boton-ghost hist-copiar" data-copiar="${escapeAttr(e.texto)}">${T.HIST_COPIAR}</button>
        </div>
      </article>`,
      )
      .join('')
  }
  return `${cab}
  <input class="buscar" data-testid="buscar" type="search" placeholder="${T.HIST_BUSCAR}" value="${escapeAttr(q)}" />
  <div data-testid="historial-lista">${cuerpo}</div>`
}

function renderAjustes(
  prefs: PrefsPanel,
  claves: ClavesEstado,
  cat: AjustesCat = 'general',
  aviso = '',
  dicc: Array<[string, string]> = [],
  pap: ItemPapeleraPanel[] = [],
): string {
  const contenido = renderAjustesPagina(cat, {
    prefs,
    claves,
    dicc,
    pap,
    versionApp,
    aviso,
    tema: [
      { id: 'sistema', label: T.TEMA_SISTEMA },
      { id: 'claro', label: T.TEMA_CLARO },
      { id: 'oscuro', label: T.TEMA_OSCURO },
    ],
  })
  return `
  <div class="ajustes-layout" data-testid="ajustes">
    <aside class="ajustes-lado">
      <h1 class="titulo-pagina">${T.PANEL_AJUSTES}</h1>
      <nav class="lista-ajustes">
        ${AJUSTES_CATS.map(
          (c) =>
            `<button type="button" class="fila-ajustes-item${cat === c.id ? ' es-activo' : ''}" data-ajustes-cat="${c.id}">${c.label}</button>`,
        ).join('')}
      </nav>
    </aside>
    <section class="ajustes-contenido pagina-ajustes">
      ${contenido}
    </section>
  </div>`
}

function renderAvisoOverlay(estado: AvisoEstado): string {
  const filas = estado.tabla
    .map(
      (f) => `<tr>
      <td>${escapeHtml(f.feature)}</td>
      <td>${escapeHtml(f.provider)}</td>
      <td>${escapeHtml(f.what)}</td>
      <td>${escapeHtml(f.when)}</td>
    </tr>`,
    )
    .join('')
  return `
  <div class="aviso-overlay" data-testid="aviso-primer-arranque" role="dialog" aria-modal="true" aria-labelledby="aviso-tit">
    <div class="aviso-tarjeta entra-bloque">
      <div class="marca aviso-marca">${T.APP}</div>
      <h1 id="aviso-tit" class="titulo-grande">${T.PANEL_AVISO_TIT}</h1>
      <p class="aviso-p">${T.PANEL_AVISO_P1}</p>
      <p class="aviso-p">${T.PANEL_AVISO_P2}</p>
      <h2 class="titulo-seccion">${T.PANEL_AVISO_QUE_SALE}</h2>
      <div class="aviso-tabla-wrap">
        <table class="aviso-tabla" data-testid="aviso-tabla">
          <thead><tr><th>${T.PANEL_AVISO_FUNCION}</th><th>${T.PANEL_AVISO_PROVEEDOR}</th><th>${T.PANEL_AVISO_QUE_SE_ENVIA}</th><th>${T.PANEL_AVISO_CUANDO}</th></tr></thead>
          <tbody>${filas}</tbody>
        </table>
      </div>
      <p class="aviso-p aviso-legal">${T.PANEL_AVISO_LEGAL}</p>
      <button type="button" class="boton-principal aviso-btn" data-testid="aviso-entendido">${T.PANEL_AVISO_ENTENDIDO}</button>
    </div>
  </div>`
}

function mostrarAviso(estado: AvisoEstado): void {
  avisoBloqueado = true
  document.body.classList.add('aviso-bloquea')
  let host = document.getElementById('aviso-host')
  if (!host) {
    host = document.createElement('div')
    host.id = 'aviso-host'
    document.body.appendChild(host)
  }
  host.innerHTML = renderAvisoOverlay(estado)
  host.querySelector('[data-testid="aviso-entendido"]')?.addEventListener('click', () => {
    void (async () => {
      await api().aceptarAviso()
      host!.innerHTML = ''
      document.body.classList.remove('aviso-bloquea')
      avisoBloqueado = false
      await pintar()
      prefsCache = await api().getPrefs()
      if (!prefsCache.arranqueHecho) abrirArranque()
    })()
  })
}

/* Primer arranque: solo la primera vez; se puede saltear y reabrir desde Ajustes. */
let arranquePaso = 0

function abrirArranque(): void {
  arranquePaso = 0
  pintarArranque()
}

function pintarArranque(): void {
  let host = document.getElementById('arranque-host')
  if (!host) {
    host = document.createElement('div')
    host.id = 'arranque-host'
    document.body.appendChild(host)
  }
  host.innerHTML = renderArranque(arranquePaso)
  host.querySelectorAll('[data-arr]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const accion = btn.getAttribute('data-arr')
      if (accion === 'saltear') return void cerrarArranque()
      if (accion === 'atras') arranquePaso = pasoAcotado(arranquePaso - 1)
      if (accion === 'sig') {
        if (arranquePaso >= PASOS_ARRANQUE.length - 1) return void cerrarArranque()
        arranquePaso = pasoAcotado(arranquePaso + 1)
      }
      pintarArranque()
    })
  })
  if (arranquePaso === 0) void detectarMicrofono()
}

async function detectarMicrofono(): Promise<void> {
  let hay = false
  try {
    const dispositivos = await navigator.mediaDevices.enumerateDevices()
    hay = dispositivos.some((d) => d.kind === 'audioinput')
  } catch {
    hay = false
  }
  const el = document.querySelector('[data-arr-mic]')
  if (el) el.textContent = hay ? T.SISTEMA_MIC_SI : T.SISTEMA_MIC_NO
}

async function cerrarArranque(): Promise<void> {
  prefsCache = await api().setPrefs({ arranqueHecho: true })
  document.getElementById('arranque-host')?.replaceChildren()
}

function actualizarUsoGasto(usd: number): void {
  usdMesNav = usd
  usoGastoVal.textContent = `${formatearUsd(usd, 2)} USD`
}

let ajustesCat: AjustesCat = 'general'
let agendaVista: 'hoy' | 'semana' | 'mes' = 'semana'
let agendaPestana: 'calendario' | 'tareas' = 'calendario'
/** Mensaje bajo el link iCal de Agenda (Guardar, Quitar, Sincronizar). */
let linkMsg = ''
const estAtajos: EstadoAtajos = { atajos: [], simAbierta: false, simRes: '' }
const estEstilos: EstadoEstilos = { reglas: [], simAbierta: false, simRes: '' }
let tareasFiltro: 'hoy' | 'proximas' | 'hechas' = 'hoy'
let tareasQ = ''
/** Selección de Tareas (Linux _tareas_modo_sel / _tareas_elegidas). Se limpia al cambiar de sección. */
let tareasModoSel = false
let tareasElegidas = new Set<number>()
let seccionPintada: Seccion | null = null
let grabSel: number | null = null
let diccCache: Array<[string, string]> = []
let papCache: ItemPapeleraPanel[] = []

function hostDialogo(): HTMLElement {
  let h = document.getElementById('dlg-host')
  if (!h) {
    h = document.createElement('div')
    h.id = 'dlg-host'
    document.body.appendChild(h)
  }
  return h
}

function abrirDetalleGasto(g: { usd_hoy: number; usd_mes: number; tope_mes: number; llamadas_hoy: number } | null): void {
  const usdMes = g ? g.usd_mes : usdMesNav
  const frac = g && g.tope_mes > 0 ? Math.min(1, g.usd_mes / g.tope_mes) : 0
  const fila = (t: string, v: string): string =>
    `<div class="fila-ajustes"><div class="fila-ajustes-tit">${t}</div><div class="cuerpo">${v}</div></div>`
  const host = hostDialogo()
  host.innerHTML = `<div class="dialogo-fondo" data-testid="dlg-gasto">
    <div class="dialogo-vidrio">
      <h2 class="titulo-seccion">${T.USO_GASTO_TIT}</h2>
      <p class="meta">${T.USO_GASTO_SUB}</p>
      ${g ? fila(T.PANEL_HOY, `${formatearUsd(g.usd_hoy, 2)} USD`) : ''}
      ${fila(T.PANEL_ESTE_MES, `${formatearUsd(usdMes, 2)} USD`)}
      ${g && g.tope_mes > 0 ? fila(T.PANEL_TOPE_MENSUAL, `${formatearUsd(g.tope_mes, 2)} USD`) : ''}
      ${g && g.tope_mes > 0 ? svgBarraPedido(frac, colorAcento()) : ''}
      ${g ? fila(T.PANEL_LLAMADAS_IA_HOY, String(g.llamadas_hoy)) : ''}
      <div class="dialogo-acc"><button type="button" class="boton-principal" data-dlg-cancel>${T.BTN_CERRAR}</button></div>
    </div>
  </div>`
  host.querySelector('[data-dlg-cancel]')?.addEventListener('click', cerrarDialogo)
  host.querySelector('.dialogo-fondo')?.addEventListener('click', (ev) => {
    if (ev.target === ev.currentTarget) cerrarDialogo()
  })
}

function cerrarDialogo(): void {
  hostDialogo().innerHTML = ''
}

/** Tarjeta de "Mirá la pantalla": la miniatura va en RAM hasta cerrarla (main la borra al cerrarse). */
function mostrarTarjetaVision(t: TarjetaVisionPanel): void {
  const host = hostDialogo()
  host.innerHTML = `<div class="dialogo-fondo" data-testid="tarjeta-vision">
    <div class="dialogo-vidrio">
      <h2 class="titulo-seccion">${escapeHtml(T.VISION_TARJETA_TIT)}</h2>
      <img class="vision-mini" alt="" src="data:image/jpeg;base64,${t.miniatura}" />
      <p class="meta">${escapeHtml(T.VISION_TARJETA_PREG)}: ${escapeHtml(t.pregunta)}</p>
      <p>${escapeHtml(t.texto)}</p>
      <div class="dialogo-acc">
        <button type="button" class="boton-principal" data-vision-cerrar>${escapeHtml(T.BTN_CERRAR)}</button>
      </div>
    </div>
  </div>`
  const cerrar = () => {
    cerrarDialogo()
    api().cerrarTarjetaVision()
  }
  host.querySelector('[data-vision-cerrar]')?.addEventListener('click', cerrar)
  host.querySelector('.dialogo-fondo')?.addEventListener('click', (ev) => {
    if (ev.target === ev.currentTarget) cerrar()
  })
}

// Grabación de llamadas (Grabaciones): micrófono ("Yo") y audio del sistema ("Otra persona").
let estadoLlamada: EstadoGrabacion = estadoInicial()
let grabadorLlamada: GrabadorLlamada | null = null
let temporizadorLlamada: number | undefined

function mediosLlamada(): MediosDeps {
  return {
    getUserMedia: (c) => navigator.mediaDevices.getUserMedia(c),
    getDisplayMedia: (c) => navigator.mediaDevices.getDisplayMedia(c),
    nuevoStream: (tracks) => new MediaStream(tracks),
    crearRecorder: (s, mime) => new MediaRecorder(s, { mimeType: mime }) as unknown as RecorderLike,
    mimeSoportado: (m) => MediaRecorder.isTypeSupported(m),
  }
}

function estadoGrabPanel(): EstadoGrabPanel {
  return { grabando: estadoLlamada.fase === 'grabando', segundos: segundosGrabados(estadoLlamada, Date.now()) }
}

function pintarTiempoLlamada(): void {
  const el = pagina.querySelector<HTMLElement>('[data-testid="grab-tiempo"]')
  if (el) el.textContent = `${T.REC_GRABANDO} ${marcaSeg(segundosGrabados(estadoLlamada, Date.now()))}`
}

/** Aviso de consentimiento antes de la primera grabación de la sesión. */
function dialogoConsentimiento(): Promise<boolean> {
  return new Promise((resolver) => {
    const host = hostDialogo()
    host.innerHTML = `<div class="dialogo-fondo" data-testid="dlg-consentimiento">
      <div class="dialogo-vidrio">
        <h2 class="titulo-seccion">${escapeHtml(T.REC_CONSENT_TIT)}</h2>
        <p class="meta">${escapeHtml(T.REC_CONSENT_BODY)}</p>
        <div class="dialogo-acc">
          <button type="button" class="boton-vidrio" data-dlg-cancel>${escapeHtml(T.BTN_CANCELAR)}</button>
          <button type="button" class="boton-principal" data-dlg-ok>${escapeHtml(T.REC_CONSENT_OK)}</button>
        </div>
      </div>
    </div>`
    const cerrar = (ok: boolean) => {
      cerrarDialogo()
      resolver(ok)
    }
    host.querySelector('[data-dlg-ok]')?.addEventListener('click', () => cerrar(true))
    host.querySelector('[data-dlg-cancel]')?.addEventListener('click', () => cerrar(false))
    host.querySelector('.dialogo-fondo')?.addEventListener('click', (ev) => {
      if (ev.target === ev.currentTarget) cerrar(false)
    })
  })
}

async function accionGrabarLlamada(): Promise<void> {
  if (estadoLlamada.fase === 'grabando') return detenerLlamada()
  if (estadoLlamada.fase !== 'inactiva') return toast(T.REC_YA_GRAB)
  estadoLlamada = transicionGrabacion(estadoLlamada, { tipo: 'pedir' })
  if (estadoLlamada.fase === 'consentimiento') {
    const ok = await dialogoConsentimiento()
    estadoLlamada = transicionGrabacion(estadoLlamada, { tipo: ok ? 'aceptarConsentimiento' : 'cancelarConsentimiento' })
    if (!ok) return
  }
  const grabador = crearGrabadorLlamada(mediosLlamada())
  grabadorLlamada = grabador
  try {
    const { conSistema } = await grabador.iniciar()
    estadoLlamada = transicionGrabacion(estadoLlamada, { tipo: 'iniciada', conSistema, ahoraMs: Date.now() })
    window.clearInterval(temporizadorLlamada)
    temporizadorLlamada = window.setInterval(pintarTiempoLlamada, 1000)
    await pintar()
    if (!conSistema) toast(T.REC_SOLO_MIC)
  } catch {
    grabadorLlamada = null
    estadoLlamada = transicionGrabacion(estadoLlamada, { tipo: 'fallo' })
    toast(T.REC_ERR_MIC)
  }
}

async function detenerLlamada(): Promise<void> {
  const grabador = grabadorLlamada
  if (!grabador) return
  const duracion = segundosGrabados(estadoLlamada, Date.now())
  window.clearInterval(temporizadorLlamada)
  estadoLlamada = transicionGrabacion(estadoLlamada, { tipo: 'detener' })
  await pintar()
  try {
    const r = await grabador.detener()
    grabadorLlamada = null
    const id = await api().guardarGrabacionLlamada(
      await r.yo.arrayBuffer(),
      r.otra ? await r.otra.arrayBuffer() : null,
      r.mime,
      duracion,
    )
    estadoLlamada = transicionGrabacion(estadoLlamada, { tipo: 'guardada' })
    grabSel = id
    toast(T.REC_GUARDADA)
    await pintar()
    // Como en Linux: al terminar se transcribe solo; el resumen depende del switch de Ajustes.
    await transcribir(api(), id, () => undefined)
    await pintar()
  } catch (err) {
    grabadorLlamada = null
    estadoLlamada = transicionGrabacion(estadoLlamada, { tipo: 'errorGuardar' })
    toast(err instanceof Error ? err.message : String(err))
    await pintar()
  }
}

async function accionHablar(charla = false): Promise<void> {
  // Sin micrófono no hay nada que escuchar: avisar en vez de decir que escucha.
  if (await sinMicrofono(() => navigator.mediaDevices.enumerateDevices())) {
    toast(T.INICIO_SIN_MIC)
    return
  }
  toast(T.PANEL_ESCUCHANDO)
  try {
    const { buf, mime } = await grabarAudioPanel(10_000)
    toast(T.PANEL_PROCESANDO)
    const prefs = prefsCache || (await api().getPrefs())
    if (charla || prefs.modoCharla) {
      const asr = await api().enviarAudio(buf, mime)
      const frase = asr.ok ? asr.texto || '' : ''
      if (!frase) {
        toast(asr.error || T.PANEL_NO_SE_ENTENDIO)
        return
      }
      const r = await api().charlaHablar(frase)
      toast(r.texto.slice(0, 120))
      hablarTexto(r.texto)
      return
    }
    const r = await api().hablarOrden(buf, mime)
    toast(r.texto.slice(0, 140))
    if (r.ok) hablarTexto(r.texto)
  } catch (e) {
    toast(String(e instanceof Error ? e.message : e))
  }
}

async function abrirNuevaTarea(): Promise<void> {
  const host = hostDialogo()
  host.innerHTML = renderDialogoNuevaTarea()
  const input = host.querySelector('[data-testid="dlg-tarea-input"]') as HTMLInputElement
  const prev = host.querySelector('[data-testid="dlg-tarea-preview"]') as HTMLElement
  const refrescar = async () => {
    const p = await api().parseTarea(input.value)
    prev.textContent = p.ok ? `${p.texto} · ${p.prioridad}${p.aviso ? ` · ${p.aviso}` : ''}` : p.aviso
  }
  input.addEventListener('input', () => void refrescar())
  host.querySelector('[data-dlg-cancel]')?.addEventListener('click', cerrarDialogo)
  host.querySelector('[data-testid="dlg-tarea-ok"]')?.addEventListener('click', () => {
    void (async () => {
      try {
        await api().crearTarea(input.value)
        cerrarDialogo()
        toast(T.PANEL_TAREA_CREADA)
        agendaPestana = 'tareas'
        seccion = 'agenda'
        await pintar()
      } catch (e) {
        toast(String(e instanceof Error ? e.message : e))
      }
    })()
  })
  input.focus()
}

/** Mover un evento local a otro inicio; la duración se conserva (Linux _mover_gcal + gcal.mover). */
async function abrirMoverEvento(ev: EventoPanel): Promise<void> {
  const host = hostDialogo()
  host.innerHTML = renderDialogoMover()
  const input = host.querySelector('[data-testid="dlg-mover-input"]') as HTMLInputElement
  const prev = host.querySelector('[data-testid="dlg-mover-preview"]') as HTMLElement
  const resolver = async (texto: string): Promise<{ inicio: string | null; aviso: string }> => {
    if (esIsoConHora(texto)) return { inicio: new Date(texto.trim()).toISOString(), aviso: '' }
    const p = await api().parseEvento(texto)
    return { inicio: p.ok && p.inicio ? p.inicio : null, aviso: p.aviso || T.CAL_NO_ENTENDI_HORA }
  }
  input.addEventListener('input', () => {
    void (async () => {
      const r = await resolver(input.value)
      prev.textContent = r.inicio ? `${ev.titulo} · ${formatearHora(r.inicio)}` : r.aviso
    })()
  })
  host.querySelector('[data-dlg-cancel]')?.addEventListener('click', cerrarDialogo)
  host.querySelector('[data-testid="dlg-mover-ok"]')?.addEventListener('click', () => {
    void (async () => {
      const r = await resolver(input.value)
      if (!r.inicio) {
        toast(r.aviso)
        return
      }
      await api().actualizarEvento(ev.id, fechasMovidas(ev, r.inicio))
      cerrarDialogo()
      toast(T.CAL_MOVIDO)
      await pintar()
    })()
  })
  input.focus()
}

async function abrirNuevoEvento(): Promise<void> {
  const host = hostDialogo()
  host.innerHTML = renderDialogoNuevoEvento()
  const input = host.querySelector('[data-testid="dlg-evento-input"]') as HTMLInputElement
  const prev = host.querySelector('[data-testid="dlg-evento-preview"]') as HTMLElement
  let parsed: { ok: boolean; titulo: string; inicio: string | null; fin: string | null; lugar: string; todo_el_dia: boolean; aviso: string } | null = null
  const refrescar = async () => {
    parsed = await api().parseEvento(input.value)
    prev.textContent = parsed.ok
      ? `${parsed.titulo} · ${parsed.inicio || T.CHIP_SIN_FECHA}${parsed.aviso ? ` · ${parsed.aviso}` : ''}`
      : parsed.aviso
  }
  input.addEventListener('input', () => void refrescar())
  host.querySelector('[data-dlg-cancel]')?.addEventListener('click', cerrarDialogo)
  host.querySelector('[data-testid="dlg-evento-ok"]')?.addEventListener('click', () => {
    void (async () => {
      const p = parsed || (await api().parseEvento(input.value))
      if (!p.ok || !p.inicio) {
        toast(p.aviso || T.PANEL_NO_ENTENDI_EVENTO)
        return
      }
      const payload: {
        titulo: string
        inicio: string
        fin?: string
        lugar?: string
        todo_el_dia?: boolean
      } = {
        titulo: p.titulo,
        inicio: p.inicio,
        lugar: p.lugar,
        todo_el_dia: p.todo_el_dia,
      }
      if (p.fin) payload.fin = p.fin
      await api().crearEvento(payload)
      cerrarDialogo()
      toast(T.PANEL_EVENTO_CREADO)
      agendaPestana = 'calendario'
      seccion = 'agenda'
      await pintar()
    })()
  })
  input.focus()
}

async function abrirResumenDia(): Promise<void> {
  const r = await api().resumenDia(true)
  const host = hostDialogo()
  host.innerHTML = renderDialogoResumen(r.texto)
  host.querySelector('[data-dlg-cancel]')?.addEventListener('click', cerrarDialogo)
  host.querySelector('[data-dlg-leer]')?.addEventListener('click', () => hablarTexto(r.texto))
}

/** El permiso de Google venció: un botón para volver a entrar, ahí mismo en la Agenda. */
async function avisarGcalVencido(): Promise<void> {
  const g = await api().gcalEstado()
  if (seccion !== 'agenda' || g.ultimoError !== T.GCAL_REVOCADO) return
  pagina.querySelector('.cabecera')?.insertAdjacentHTML(
    'afterend',
    `<section class="tarjeta" data-testid="gcal-vencido"><div class="fila-ajustes"><div class="fila-ajustes-col cuerpo">${escapeHtml(T.GCAL_REVOCADO)}</div>
      <button type="button" class="boton-principal" data-testid="gcal-reconectar">${escapeHtml(T.GCAL_RECONECTAR)}</button></div></section>`,
  )
  pagina.querySelector('[data-testid="gcal-reconectar"]')?.addEventListener('click', () => {
    toast(T.GCAL_ABRIENDO)
    void api()
      .gcalConectar()
      .then(async (r) => {
        toast(r.ok ? T.GCAL_CONECTADO : r.mensaje)
        await pintar()
      })
  })
}

/** Inicio necesita, además de lo suyo, qué está conectado: de eso salen el estado de arriba y «Primeros pasos». */
async function pintarInicio(): Promise<void> {
  const [panel, prefs, conexiones, google, ical] = await Promise.all([
    api().getPanelInicio(),
    api().getPrefs(),
    api().conexionesEstado(),
    api().gcalEstado(),
    api().icalEstado(),
  ])
  inicioCache = panel
  prefsCache = prefs
  actualizarUsoGasto(panel.gasto.usd_mes)
  const datos = { panel, prefs, conexiones, calendario: google.conectado || ical.conectado }
  pagina.innerHTML = renderInicio(datos)
  stagger(pagina)
  animarConteo(pagina)
  montarGraficos(pagina)
  enlazarInicio(pagina, datos, {
    api: api(),
    repintar: pintar,
    hablar: accionHablar,
    toast,
    ir: irDesdeInicio,
    buscar: () => void abrirBuscar(),
    grabar: () => void accionGrabarLlamada(),
    grabando: () => estadoLlamada.fase === 'grabando',
  })
}

function irDesdeInicio(a: DestinoInicio): void {
  if (a === 'microfono') return abrirArranque()
  if (a === 'conexiones') {
    seccion = 'ajustes'
    ajustesCat = 'claves'
  } else if (a === 'dictados') {
    seccion = 'dictado'
    dictadoPestana = 'historial'
  } else {
    seccion = 'agenda'
    agendaPestana = a === 'tareas' ? 'tareas' : 'calendario'
  }
  void pintar()
}

function wireLexa(): void {
  pagina.querySelectorAll('[data-orden-filtro]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ordenFiltro = (btn.getAttribute('data-orden-filtro') || 'todas') as OrdenFiltro
      void pintar()
    })
  })
  pagina.querySelector('[data-testid="hablar-lexa"]')?.addEventListener('click', () => {
    void accionHablar()
  })
  pagina.querySelector('[data-testid="modo-charla"]')?.addEventListener('click', () => {
    void (async () => {
      const on = !(lexaCache?.modoCharla)
      await api().setModoCharla(on)
      prefsCache = await api().setPrefs({ modoCharla: on })
      await pintar()
    })()
  })
  pagina.querySelector('[data-testid="charla-enviar"]')?.addEventListener('click', () => {
    void (async () => {
      const input = pagina.querySelector('[data-testid="charla-input"]') as HTMLInputElement
      const r = await api().charlaHablar(input.value)
      input.value = ''
      toast(r.texto.slice(0, 120))
      hablarTexto(r.texto)
    })()
  })
  pagina.querySelectorAll('[data-ensenar]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const frase = btn.getAttribute('data-ensenar') || ''
      const host = hostDialogo()
      host.innerHTML = renderDialogoEnsenar(frase)
      host.querySelector('[data-dlg-cancel]')?.addEventListener('click', cerrarDialogo)
      host.querySelector('[data-testid="dlg-ensenar-ok"]')?.addEventListener('click', () => {
        void (async () => {
          const orden = (host.querySelector('[data-testid="dlg-ensenar-input"]') as HTMLInputElement).value
          await api().ensenar(frase, orden)
          cerrarDialogo()
          toast(T.PANEL_TOAST_APRENDIDO)
          await pintar()
        })()
      })
    })
  })
}

function wireAgenda(data: PanelAgenda, tareasData: PanelTareas | null): void {
  pagina.querySelectorAll('[data-pestana]').forEach((btn) => {
    btn.addEventListener('click', () => {
      agendaPestana = btn.getAttribute('data-pestana') as 'calendario' | 'tareas'
      void pintar()
    })
  })
  pagina.querySelectorAll('[data-vista]').forEach((btn) => {
    btn.addEventListener('click', () => {
      agendaVista = btn.getAttribute('data-vista') as 'hoy' | 'semana' | 'mes'
      void pintar()
    })
  })
  pagina.querySelector('[data-testid="nuevo-evento"]')?.addEventListener('click', () => {
    void abrirNuevoEvento()
  })
  pagina.querySelector('[data-testid="cal-sync"]')?.addEventListener('click', () => {
    void (async () => {
      const e = await api().gcalSincronizar()
      if (e.offline) toast(T.CAL_SIN_RED_GOOGLE)
      await pintar()
    })()
  })
  pagina.querySelector('[data-testid="cal-deshacer"]')?.addEventListener('click', () => {
    void api().agendaDeshacer().then(async (r) => {
      toast(r.mensaje)
      if (r.ok) await pintar()
    })
  })
  pagina.querySelector('[data-testid="cal-ordenar"]')?.addEventListener('click', () => {
    void abrirOrdenarCalendario({ api: api(), host: hostDialogo(), cerrar: cerrarDialogo, toast, pintar })
  })
  pagina.querySelectorAll('[data-ev-del]').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation()
      void (async () => {
        await api().borrarEvento(Number(btn.getAttribute('data-ev-del')))
        toast(T.PANEL_EVENTO_PAPELERA)
        await pintar()
      })()
    })
  })
  pagina.querySelectorAll('[data-ev-mover]').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation()
      const id = Number(btn.getAttribute('data-ev-mover'))
      const actual = [...data.eventosHoy, ...data.eventosVista].find((e) => e.id === id)
      if (actual) void abrirMoverEvento(actual)
    })
  })
  pagina.querySelectorAll('[data-ev-edit]').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation()
      const id = Number(btn.getAttribute('data-ev-edit'))
      const titulo = window.prompt(T.PANEL_NUEVO_TITULO)
      if (!titulo) return
      void api().actualizarEvento(id, { titulo }).then(() => pintar())
    })
  })
  if (agendaPestana === 'tareas' && tareasData) wireTareas(tareasData)
}

function wireTareas(data: PanelTareas): void {
  pagina.querySelectorAll('[data-filtro]').forEach((btn) => {
    btn.addEventListener('click', () => {
      tareasFiltro = btn.getAttribute('data-filtro') as typeof tareasFiltro
      void pintar()
    })
  })
  const buscar = pagina.querySelector('[data-testid="buscar-tareas"]') as HTMLInputElement | null
  buscar?.addEventListener('change', () => {
    tareasQ = buscar.value
    void pintar()
  })
  pagina.querySelector('[data-testid="nueva-tarea"]')?.addEventListener('click', () => {
    void abrirNuevaTarea()
  })
  pagina.querySelectorAll('[data-check]').forEach((el) => {
    el.addEventListener('change', () => {
      const id = Number(el.getAttribute('data-check'))
      const hecha = (el as HTMLInputElement).checked
      const fila = pagina.querySelector(`[data-tarea="${id}"]`)
      fila?.classList.add('completar-anim')
      void api().marcarTarea(id, hecha).then(() => {
        window.setTimeout(() => void pintar(), 380)
      })
    })
  })
  const cerrarMenus = (): void => {
    pagina.querySelectorAll<HTMLElement>('[data-popover]').forEach((m) => {
      m.hidden = true
    })
  }
  pagina.querySelectorAll('[data-menu-tarea]').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation()
      const menu = pagina.querySelector<HTMLElement>(`[data-popover="${btn.getAttribute('data-menu-tarea')}"]`)
      const abrir = Boolean(menu?.hidden)
      cerrarMenus()
      if (menu) menu.hidden = !abrir
    })
  })
  document.addEventListener('click', cerrarMenus, { once: true })
  pagina.querySelectorAll('[data-tarea-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.getAttribute('data-tarea-edit'))
      const actual = data.grupos.flatMap((g) => g.items).find((t) => t.id === id)
      const texto = window.prompt(T.PANEL_EDITAR_TAREA, actual?.texto ?? '')
      if (!texto || !texto.trim()) {
        cerrarMenus()
        return
      }
      void api().actualizarTarea(id, { texto: texto.trim() }).then(() => pintar())
    })
  })
  pagina.querySelectorAll('[data-tarea-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      void (async () => {
        await api().borrarTarea(Number(btn.getAttribute('data-tarea-del')))
        toast(T.PANEL_A_PAPELERA)
        await pintar()
      })()
    })
  })
  pagina.querySelector('[data-testid="tareas-seleccionar"]')?.addEventListener('click', () => {
    tareasModoSel = true
    tareasElegidas = new Set()
    void pintar()
  })
  if (tareasModoSel) wireSeleccionTareas(data)
  void data
}

/** Modo selección de Tareas: marcar filas, Seleccionar todo, Borrar y Cancelar (Linux _barra_seleccion). */
function wireSeleccionTareas(data: PanelTareas): void {
  const visibles = idsVisibles(data.grupos)
  pagina.querySelectorAll<HTMLElement>('.en-seleccion[data-tarea]').forEach((fila) => {
    fila.addEventListener('click', () => {
      const id = Number(fila.getAttribute('data-tarea'))
      if (tareasElegidas.has(id)) tareasElegidas.delete(id)
      else tareasElegidas.add(id)
      pintarSeleccion(visibles)
    })
  })
  pagina.querySelector('[data-sel-todo]')?.addEventListener('click', () => {
    tareasElegidas = alternarTodas(tareasElegidas, visibles)
    pintarSeleccion(visibles)
  })
  pagina.querySelector('[data-sel-cancelar]')?.addEventListener('click', () => {
    tareasModoSel = false
    tareasElegidas = new Set()
    void pintar()
  })
  pagina.querySelector('[data-sel-borrar]')?.addEventListener('click', () => {
    void borrarSeleccionadas()
  })
}

/** Actualiza marcas, cuenta y botones sin volver a dibujar la lista (así no se repite la animación). */
function pintarSeleccion(visibles: number[]): void {
  pagina.querySelectorAll<HTMLElement>('.en-seleccion[data-tarea]').forEach((fila) => {
    const elegida = tareasElegidas.has(Number(fila.getAttribute('data-tarea')))
    const marca = fila.querySelector<HTMLElement>('[data-marca-tarea]')
    if (!marca) return
    marca.classList.toggle('hecho', elegida)
    marca.setAttribute('aria-pressed', String(elegida))
    marca.innerHTML = elegida ? icono('object-select', 14, 'check-ok') : ''
  })
  const n = visibles.filter((id) => tareasElegidas.has(id)).length
  const total = visibles.length
  const cuenta = pagina.querySelector('[data-testid="cuenta-sel"]')
  if (cuenta) cuenta.textContent = textoContadorSeleccion(n, total)
  const todo = pagina.querySelector('[data-sel-todo]')
  if (todo) todo.textContent = total > 0 && n === total ? T.TAREAS_SEL_NINGUNA : T.TAREAS_SEL_TODO
  const borrar = pagina.querySelector<HTMLButtonElement>('[data-sel-borrar]')
  if (borrar) borrar.disabled = n === 0
}

async function borrarSeleccionadas(): Promise<void> {
  const ids = [...tareasElegidas]
  if (!ids.length) return
  const borrar = pagina.querySelector<HTMLButtonElement>('[data-sel-borrar]')
  if (borrar) borrar.disabled = true
  let fallidas = 0
  for (const id of ids) {
    const ok = await api().borrarTarea(id).catch(() => false)
    if (!ok) fallidas += 1
  }
  tareasModoSel = false
  tareasElegidas = new Set()
  toast(fallidas ? T.NO_PUDE_BORRAR : 'A la papelera')
  await pintar()
}

function wireGrabaciones(items: GrabacionPanel[]): void {
  pagina.querySelector('[data-grab-llamada]')?.addEventListener('click', () => void accionGrabarLlamada())
  const slotNotas = pagina.querySelector<HTMLElement>('[data-testid="notas-slot"]')
  if (slotNotas) void montarNotasGrab(slotNotas, api(), Number(slotNotas.getAttribute('data-grab-id')))
  const audioGrab = pagina.querySelector<HTMLAudioElement>('.detalle-grab audio')
  const grabSelItem = items.find((i) => i.id === grabSel)
  if (audioGrab && grabSelItem?.dosPistas) void reproducirMezcla(api(), grabSelItem.id, audioGrab).catch(() => undefined)
  const buscarGrab = pagina.querySelector<HTMLInputElement>('[data-testid="buscar-grabaciones"]')
  buscarGrab?.addEventListener('input', () => {
    const q = buscarGrab.value.trim().toLowerCase()
    pagina.querySelectorAll<HTMLElement>('[data-grab]').forEach((el) => {
      el.hidden = Boolean(q) && !(el.getAttribute('data-grab-txt') || '').includes(q)
    })
  })
  pagina.querySelectorAll('[data-grab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      grabSel = Number(btn.getAttribute('data-grab'))
      void pintar()
    })
  })
  pagina.querySelector('[data-grab-ren]')?.addEventListener('click', () => {
    void (async () => {
      const id = Number(pagina.querySelector('[data-grab-ren]')!.getAttribute('data-grab-ren'))
      const tit = (pagina.querySelector('[data-testid="grab-titulo"]') as HTMLInputElement).value
      await api().renombrarGrabacion(id, tit)
      toast(T.PANEL_RENOMBRADA)
      await pintar()
    })()
  })
  pagina.querySelector('[data-grab-exp]')?.addEventListener('click', () => {
    void (async () => {
      const id = Number(pagina.querySelector('[data-grab-exp]')!.getAttribute('data-grab-exp'))
      const p = await api().exportarGrabacion(id)
      toast(p ? T.PANEL_EXPORTADO.replace('{ruta}', p) : T.PANEL_CANCELADO)
    })()
  })
  pagina.querySelector('[data-grab-del]')?.addEventListener('click', () => {
    void (async () => {
      const id = Number(pagina.querySelector('[data-grab-del]')!.getAttribute('data-grab-del'))
      if (!window.confirm(T.PANEL_CONFIRM_BORRAR_GRAB)) return
      await api().borrarGrabacion(id)
      grabSel = null
      toast(T.PANEL_BORRADA)
      await pintar()
    })()
  })
  void items
}

async function pintar(): Promise<void> {
  if (avisoBloqueado) return
  if (seccionPintada !== seccion) {
    seccionPintada = seccion
    tareasModoSel = false
    tareasElegidas = new Set()
  }
  app.querySelectorAll('.nav-item').forEach((el) => {
    el.classList.toggle('es-activo', el.getAttribute('data-nav') === seccion)
  })
  moverIndicador()

  if (seccion === 'inicio') {
    await pintarInicio()
  } else if (seccion === 'lexa') {
    lexaCache = await api().getPanelLexa()
    actualizarUsoGasto(lexaCache.usd_mes)
    pagina.innerHTML = renderLexa(lexaCache)
    stagger(pagina)
    wireLexa()
  } else if (seccion === 'agenda') {
    const data = await api().getAgenda(agendaVista)
    let tData: PanelTareas | null = null
    if (agendaPestana === 'tareas') {
      tData = await api().getTareas(tareasFiltro, tareasQ)
      if (tData) tareasElegidas = podarSeleccion(tareasElegidas, idsVisibles(tData.grupos))
    }
    const link = await api().icalEstado()
    pagina.innerHTML = renderAgenda(data, agendaPestana, tData, link, linkMsg, { modo: tareasModoSel, elegidas: tareasElegidas })
    stagger(pagina)
    wireAgenda(data, tData)
    if (agendaPestana === 'calendario') {
      wireCalendarioLink(pagina, api(), async (m) => {
        linkMsg = m ?? ''
        await pintar()
      }, toast)
    }
    void avisarGcalVencido()
  } else if (seccion === 'grabaciones') {
    const items = await api().getGrabaciones()
    if (grabSel == null && items[0]) grabSel = items[0].id
    pagina.innerHTML = renderGrabaciones(items, grabSel, estadoGrabPanel())
    stagger(pagina)
    wireGrabaciones(items)
  } else if (seccion === 'dictado') {
    const q = (pagina.querySelector('[data-testid="buscar"]') as HTMLInputElement | null)?.value || ''
    const items = await api().getHistorial(q)
    const dicc = await api().getDiccionario()
    estAtajos.atajos = await api().getAtajos()
    estEstilos.reglas = await api().getEstilos()
    pagina.innerHTML = renderDictado(items, q, dicc)
    stagger(pagina)
    wireDictado()
    if (dictadoPestana === 'atajos') wireAtajosDictado(pagina, api(), pintar, toast, estAtajos)
    if (dictadoPestana === 'estilos') wireEstilosDictado(pagina, api(), pintar, toast, estEstilos)
  } else {
    prefsCache = await api().getPrefs()
    clavesCache = await api().getClavesEstado()
    diccCache = await api().getDiccionario()
    papCache = await api().getPapelera()
    aplicarTema(prefsCache.tema === 'sistema' ? await api().getTema() : prefsCache.tema)
    document.documentElement.classList.toggle('reducir-movimiento', prefsCache.reducirMovimiento || reducir)
    pagina.innerHTML = renderAjustes(prefsCache, clavesCache, ajustesCat, '', diccCache, papCache)
    stagger(pagina)
    wireAjustes()
    await llenarSlotCalendario()
    await llenarSlotConexiones()
    await llenarSlotAprende()
  }
  montarGraficos(pagina)
}

function wireDictado(): void {
  pagina.querySelectorAll('[data-dictado-pestana]').forEach((btn) => {
    btn.addEventListener('click', () => {
      dictadoPestana = (btn.getAttribute('data-dictado-pestana') || 'historial') as PestanaDictado
      void pintar()
    })
  })
  pagina.querySelector('[data-testid="dicc-add"]')?.addEventListener('click', () => {
    void (async () => {
      const mal = (pagina.querySelector('[data-testid="dicc-mal"]') as HTMLInputElement).value
      const bien = (pagina.querySelector('[data-testid="dicc-bien"]') as HTMLInputElement).value
      await api().setDiccionarioPar(mal, bien)
      void pintar()
    })()
  })
  pagina.querySelectorAll('[data-dicc-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      void api().borrarDiccionarioPar(btn.getAttribute('data-dicc-del') || '').then(() => pintar())
    })
  })
  const buscar = pagina.querySelector('[data-testid="buscar"]') as HTMLInputElement | null
  if (!buscar) return
  let timer: ReturnType<typeof setTimeout> | null = null
  buscar.addEventListener('input', () => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void refrescarDictado(buscar.value), 180)
  })
  pagina.querySelectorAll('[data-copiar]').forEach((btn) => {
    btn.addEventListener('click', () => {
      void api().copiarTexto(btn.getAttribute('data-copiar') || '')
    })
  })
}

async function refrescarDictado(q: string): Promise<void> {
  const items = await api().getHistorial(q)
  const lista = pagina.querySelector('[data-testid="historial-lista"]')
  if (!lista) return
  if (items.length === 0) {
    lista.innerHTML = `<p class="vacio">${q.trim() ? T.HIST_VACIO_Q : T.HIST_VACIO}</p>`
  } else {
    lista.innerHTML = items
      .map(
        (e) => `<article class="tarjeta-hist">
        <div class="hist-texto">${escapeHtml(e.texto)}</div>
        <div class="hist-meta">
          <span class="chip-meta">${escapeHtml(e.app || 'dictado')}</span>
          <span>${escapeHtml(formatearHora(e.fecha))}</span>
          <button type="button" class="boton-ghost hist-copiar" data-copiar="${escapeAttr(e.texto)}">${T.HIST_COPIAR}</button>
        </div>
      </article>`,
      )
      .join('')
    lista.querySelectorAll('[data-copiar]').forEach((btn) => {
      btn.addEventListener('click', () => {
        void api().copiarTexto(btn.getAttribute('data-copiar') || '')
      })
    })
  }
}

async function refrescarAjustes(aviso = ''): Promise<void> {
  prefsCache = prefsCache || (await api().getPrefs())
  clavesCache = clavesCache || (await api().getClavesEstado())
  diccCache = await api().getDiccionario()
  papCache = await api().getPapelera()
  pagina.innerHTML = renderAjustes(prefsCache, clavesCache, ajustesCat, aviso, diccCache, papCache)
  wireAjustes()
  await llenarSlotActualizacion(pagina, api())
  await llenarSlotCalendario()
  await llenarSlotConexiones()
  await llenarSlotAprende()
}

/** Bloque de calendario de Ajustes: se llena aparte porque necesita el estado del link iCal. */
async function llenarSlotCalendario(): Promise<void> {
  if (ajustesCat !== 'calendario') return
  const slot = pagina.querySelector('[data-testid="ical-ajustes-slot"]') as HTMLElement | null
  if (!slot) return
  const e = await api().icalEstado()
  const g = await api().gcalEstado()
  const cals = g.conectado ? await api().gcalCalendarios() : null
  slot.innerHTML = renderCalendarioAjustes(e) + renderGcalAjustes(g, cals)
  wireCalendarioAjustes(slot, api(), () => pintar())
  wireGcalAjustes(slot, api(), () => pintar(), toast)
}

async function llenarSlotAprende(): Promise<void> {
  const slot = pagina.querySelector<HTMLElement>('[data-testid="aprende-slot"]')
  if (slot) await llenarAprende(slot, api())
}

/** Ajustes › Conexiones se llena aparte: necesita el estado de las claves. */
async function llenarSlotConexiones(): Promise<void> {
  const slot = pagina.querySelector<HTMLElement>('[data-testid="conexiones-slot"]')
  if (!slot) return
  await llenarConexiones(slot, {
    api: api(),
    irACalendario: () => {
      seccion = 'agenda'
      agendaPestana = 'calendario'
      void pintar()
    },
  })
}

function wireAjustes(): void {
  pagina.querySelectorAll('[data-ajustes-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ajustesCat = btn.getAttribute('data-ajustes-cat') as AjustesCat
      void pintar()
    })
  })

  // Tope mensual de la API: guarda solo si cambió, como Linux (_tarjeta_presupuesto).
  const presuInput = pagina.querySelector('[data-testid="presupuesto-api"]') as HTMLInputElement | null
  if (presuInput) {
    let ultimo = presuInput.value.trim()
    presuInput.addEventListener('change', () => {
      const texto = presuInput.value.trim()
      if (texto === ultimo) return
      let v: number
      try {
        v = parsearTope(texto)
      } catch (err) {
        toast((err as Error).message)
        return
      }
      void (async () => {
        prefsCache = await api().setPrefs({ presupuestoApi: v })
        ultimo = formatearEnv(v)
        presuInput.value = ultimo
        toast(T.PRESU_GUARDADO.replace('{v}', ultimo))
      })()
    })
  }

  pagina.querySelectorAll('[data-tema]').forEach((btn) => {
    btn.addEventListener('click', () => {
      void (async () => {
        const tema = btn.getAttribute('data-tema') as Tema
        prefsCache = await api().setPrefs({ tema })
        const efectivo = await api().setTema(tema)
        aplicarTema(efectivo)
        await refrescarAjustes()
      })()
    })
  })

  pagina.querySelectorAll('[data-idioma]').forEach((btn) => {
    btn.addEventListener('click', () => {
      void (async () => {
        const idioma = btn.getAttribute('data-idioma') as 'es' | 'en'
        prefsCache = await api().setPrefs({ idioma })
        await refrescarAjustes()
      })()
    })
  })
  enlazarCerebroAjustes(pagina, api(), async (p) => {
    prefsCache = p
    await refrescarAjustes()
  })
  pagina.querySelector('[data-testid="idioma-reiniciar"]')?.addEventListener('click', () => {
    void api().reiniciarApp()
  })

  pagina.querySelectorAll('[data-modo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      void (async () => {
        const modo = btn.getAttribute('data-modo') as PrefsPanel['modoTecla']
        prefsCache = await api().setPrefs({ modoTecla: modo })
        await refrescarAjustes()
      })()
    })
  })

  pagina.querySelector('[data-testid="toggle-arranque"]')?.addEventListener('click', () => {
    void (async () => {
      const actual = prefsCache || (await api().getPrefs())
      prefsCache = await api().setPrefs({ autoarranque: !actual.autoarranque })
      await refrescarAjustes()
    })()
  })

  pagina.querySelector('[data-testid="toggle-mov"]')?.addEventListener('click', () => {
    void (async () => {
      const actual = prefsCache || (await api().getPrefs())
      prefsCache = await api().setPrefs({ reducirMovimiento: !actual.reducirMovimiento })
      document.documentElement.classList.toggle('reducir-movimiento', prefsCache.reducirMovimiento)
      await refrescarAjustes()
    })()
  })

  pagina.querySelector('[data-testid="toggle-silencio"]')?.addEventListener('click', () => {
    void (async () => {
      const actual = prefsCache || (await api().getPrefs())
      const on = !actual.modoSilencio
      prefsCache = await api().setPrefs({ modoSilencio: on })
      toast(on ? T.NO_MOLESTAR_ON : T.NO_MOLESTAR_OFF)
      await refrescarAjustes()
    })()
  })

  pagina.querySelector('[data-testid="abrir-arranque"]')?.addEventListener('click', () => {
    abrirArranque()
  })

  pagina.querySelector('[data-testid="toggle-resumir-auto"]')?.addEventListener('click', () => {
    void (async () => {
      const actual = prefsCache || (await api().getPrefs())
      prefsCache = await api().setPrefs({ resumirLlamadasAuto: !actual.resumirLlamadasAuto })
      await refrescarAjustes()
    })()
  })

  pagina.querySelector('[data-testid="toggle-rec"]')?.addEventListener('click', () => {
    void (async () => {
      const actual = prefsCache || (await api().getPrefs())
      prefsCache = await api().setPrefs({ recordatorioSonido: !actual.recordatorioSonido })
      await refrescarAjustes()
    })()
  })

  pagina.querySelector('[data-testid="guardar-teclas"]')?.addEventListener('click', () => {
    void (async () => {
      const td = (pagina.querySelector('[data-testid="tecla-dictado"]') as HTMLInputElement).value
      const to = (pagina.querySelector('[data-testid="tecla-ordenes"]') as HTMLInputElement).value
      prefsCache = await api().setPrefs({ teclaDictado: td, teclaOrdenes: to })
      toast(T.PANEL_ATAJOS_GUARDADOS)
      await refrescarAjustes()
    })()
  })

  pagina.querySelector('[data-testid="dicc-add"]')?.addEventListener('click', () => {
    void (async () => {
      const mal = (pagina.querySelector('[data-testid="dicc-mal"]') as HTMLInputElement).value
      const bien = (pagina.querySelector('[data-testid="dicc-bien"]') as HTMLInputElement).value
      await api().setDiccionarioPar(mal, bien)
      await refrescarAjustes()
    })()
  })
  pagina.querySelectorAll('[data-dicc-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      void api().borrarDiccionarioPar(btn.getAttribute('data-dicc-del') || '').then(() => refrescarAjustes())
    })
  })

  pagina.querySelectorAll('[data-pap-rest]').forEach((btn) => {
    btn.addEventListener('click', () => {
      void api()
        .restaurarPapelera(Number(btn.getAttribute('data-pap-rest')))
        .then(() => {
          toast(T.PANEL_RESTAURADO)
          return refrescarAjustes()
        })
    })
  })
  pagina.querySelector('[data-testid="vaciar-papelera"]')?.addEventListener('click', () => {
    void (async () => {
      if (!window.confirm(T.PANEL_CONFIRM_VACIAR)) return
      await api().vaciarPapelera()
      await refrescarAjustes()
    })()
  })

  pagina.querySelector('[data-testid="exportar-datos"]')?.addEventListener('click', () => {
    void (async () => {
      const p = await api().exportarDatos()
      toast(p ? T.PANEL_EXPORTADO.replace('{ruta}', p) : T.PANEL_CANCELADO)
    })()
  })

  pagina.querySelector('[data-testid="borrar-datos"]')?.addEventListener('click', () => {
    void (async () => {
      if (!window.confirm(`${T.BORRAR_DATOS_TIT}\n\nSe borran historial, tareas, agenda y gasto.`)) return
      await api().borrarDatos()
      prefsCache = await api().getPrefs()
      clavesCache = await api().getClavesEstado()
      await refrescarAjustes(T.BORRAR_DATOS_OK)
    })()
  })

  pagina.querySelector('[data-testid="abrir-logs"]')?.addEventListener('click', () => {
    void api().abrirCarpetaLogs()
  })
}

let buscarHits: HitBuscarPanel[] = []
let buscarSel = 0
let buscarQ = ''

async function abrirBuscar(): Promise<void> {
  const host = hostDialogo()
  buscarHits = await api().buscarGlobal('')
  buscarSel = 0
  buscarQ = ''
  const pintarBuscar = () => {
    host.innerHTML = renderBuscarOverlay(buscarHits, buscarQ, buscarSel)
    const input = host.querySelector('[data-testid="buscar-global-input"]') as HTMLInputElement
    input.focus()
    input.setSelectionRange(input.value.length, input.value.length)
    input.addEventListener('input', () => {
      void (async () => {
        buscarQ = input.value
        buscarHits = await api().buscarGlobal(buscarQ)
        buscarSel = 0
        pintarBuscar()
      })()
    })
    host.querySelector('.buscar-fondo')?.addEventListener('click', (e) => {
      if (e.target === host.querySelector('.buscar-fondo')) cerrarDialogo()
    })
    host.querySelectorAll('[data-hit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = Number(btn.getAttribute('data-hit'))
        void ejecutarHit(buscarHits[i]!)
      })
    })
  }
  pintarBuscar()
}

/** Nota rápida (Ctrl+N y paleta): texto libre al Inbox de Obsidian. */
async function abrirNotaRapida(): Promise<void> {
  const host = hostDialogo()
  host.innerHTML = notaRapidaHtml({
    iaVisible: Boolean(prefsCache?.cerebroIa),
    sinCarpeta: !prefsCache?.cerebroCarpeta,
  })
  enlazarNotaRapida(host, api(), cerrarDialogo)
}

async function ejecutarHit(h: HitBuscarPanel): Promise<void> {
  cerrarDialogo()
  if (h.accion === 'nueva_tarea') {
    await abrirNuevaTarea()
    return
  }
  if (h.accion === 'hablar') {
    seccion = 'lexa'
    await pintar()
    await accionHablar()
    return
  }
  if (h.accion === 'resumen') {
    seccion = 'inicio'
    await pintar()
    await abrirResumenDia()
    return
  }
  if (h.accion === 'nota_rapida') {
    await abrirNotaRapida()
    return
  }
  if (h.accion === 'abrir_nota') {
    await api().abrirNotaCerebro(h.id)
    return
  }
  if (h.pagina) {
    seccion = h.pagina as Seccion
    if (h.pestana === 'tareas' || h.pestana === 'calendario') {
      agendaPestana = h.pestana
    }
    if (h.pestana === 'papelera') ajustesCat = 'papelera'
    await pintar()
  }
}

app.querySelectorAll('[data-nav]').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (avisoBloqueado) return
    const id = btn.getAttribute('data-nav') as Seccion
    if (id === seccion) return
    seccion = id
    void pintar()
  })
})

app.querySelector('[data-testid="uso-gasto"]')?.addEventListener('click', () => {
  abrirDetalleGasto(inicioCache?.gasto ?? null)
})

window.addEventListener('resize', () => moverIndicador())

window.addEventListener('keydown', (e) => {
  if (avisoBloqueado) return
  const meta = e.ctrlKey || e.metaKey
  if (meta && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    void abrirBuscar()
    return
  }
  if (meta && e.key.toLowerCase() === 'n') {
    e.preventDefault()
    if (!document.querySelector('[data-testid="nota-rapida"]')) void abrirNotaRapida()
    return
  }
  if (e.key === 'Escape') cerrarDialogo()
  if (seccion === 'agenda' && agendaPestana === 'tareas' && !(e.target instanceof HTMLInputElement)) {
    if (e.key === 'n') {
      e.preventDefault()
      void abrirNuevaTarea()
    }
    if (e.key === '/') {
      e.preventDefault()
      ;(pagina.querySelector('[data-testid="buscar-tareas"]') as HTMLInputElement | null)?.focus()
    }
  }
})

async function boot(): Promise<void> {
  try {
    api().onAlternarGrabacionLlamada(() => void accionGrabarLlamada())
    api().onTarjetaVision((t) => mostrarTarjetaVision(t))
    // Recordatorios que vencieron mientras la PC dormía: un aviso al abrir (como Linux).
    const perdidos = await api().reclamarRecordatoriosPerdidos()
    if (perdidos > 0) toast(perdidos === 1 ? T.REC_PERDIDOS_1 : T.REC_PERDIDOS_N.replace('{n}', String(perdidos)))
    const tema = await api().getTema()
    aplicarTema(tema)
    prefsCache = await api().getPrefs()
    versionApp = await api().getVersion()
    void montarActualizacion(app.querySelector('.main') as HTMLElement, api())
    if (prefsCache.reducirMovimiento) {
      document.documentElement.classList.add('reducir-movimiento')
    }
    const aviso = await api().getAvisoEstado()
    if (aviso.pendiente) {
      mostrarAviso(aviso)
      document.documentElement.dataset.panelListo = '1'
      return
    }
  } catch {
    aplicarTema('claro')
  }
  await pintar()
  if (!prefsCache?.arranqueHecho) abrirArranque()
  document.documentElement.dataset.panelListo = '1'
}

void boot()
