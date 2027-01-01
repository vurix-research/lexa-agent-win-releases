/**
 * Inicio, con el orden de Linux (ventana.py, _pag_inicio): saludo y estado, pedirle algo a Lexa, primeros pasos,
 * tus números y cuatro bloques parejos (agenda, tareas, últimos 7 días y últimos dictados).
 */
import type { ConexionesEstado, EventoPanel, LexaApi, PanelInicio, PrefsPanel, TareaPanel } from '../../shared/ipc'
import { ESCRIBIR_PPM, type NumerosPeriodo, PERIODOS, type Periodo } from '../../core/periodos'
import { sinMicrofono } from '../../core/microfono'
import { T } from '../../core/textos'
import { aManana } from '../../core/urgente'
import { formatearHora, miles, tiempoAhorrado } from '../../core/util'
import { colorVerde, hostBarrasSemana, hostSpark, montarGraficos, svgBarraPedido, svgNudo } from './graficos'
import { icono } from './iconos'
import { enCuanto, etiquetaVencimiento } from './tiempo'

/** Filas por bloque: con más, Inicio no entra entero en una ventana alta. */
const FILAS = 4
/** Una reunión está «cerca» desde 10 minutos antes hasta 10 después de empezar. */
const CERCA_MS = 600_000

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const tip = (texto: string): string => ` title="${esc(texto)}"`
const boton = (testid: string, texto: string, clase = 'boton-vidrio boton-mini', attrs = ''): string =>
  `<button type="button" class="${clase}" data-testid="${testid}"${attrs}>${esc(texto)}</button>`

export type DatosInicio = {
  panel: PanelInicio
  prefs: Pick<PrefsPanel, 'periodoNumeros' | 'pasosOcultos'>
  conexiones: Pick<ConexionesEstado, 'oido' | 'cerebro'>
  /** Hay algún calendario conectado (Google o link iCal). */
  calendario: boolean
}

type Ultima = { frase: string; texto: string; deshacer: boolean }
let ultima: Ultima | null = null

const conectado = (c: DatosInicio['conexiones']): boolean => c.oido.conectado && c.cerebro.conectado

/** «Tenés 3 eventos y 7 tareas.» */
export function fraseDelDia(d: Pick<PanelInicio, 'agenda' | 'tareas_total' | 'tareas_hechas'>): string {
  const eventos = d.agenda.length
  const tareas = d.tareas_total - d.tareas_hechas
  const cuantos = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios.replace('{n}', String(n)))
  const e = cuantos(eventos, T.INICIO_1_EVENTO, T.INICIO_N_EVENTOS)
  const t = cuantos(tareas, T.INICIO_1_TAREA, T.INICIO_N_TAREAS)
  if (eventos && tareas) return T.INICIO_DIA.replace('{eventos}', e).replace('{tareas}', t)
  return eventos || tareas ? T.INICIO_DIA_UNO.replace('{x}', eventos ? e : t) : T.INICIO_DIA_LIBRE
}

/** «+28 % vs semana pasada». Sin nada con qué comparar, dice de qué período es el número. */
export function contraAntes(p: Periodo, n: number, antes: number): { texto: string; clase: string } {
  if (!antes || n === antes) return { texto: T.PERIODO_LARGO[p], clase: '' }
  const pct = Math.round((100 * (n - antes)) / antes)
  const cifra = Math.abs(pct) > 300 || !pct ? miles(Math.abs(n - antes)) : `${Math.abs(pct)} %`
  return {
    texto: T.VS_PERIODO[p].replace('{signo}', n > antes ? '+' : '−').replace('{cifra}', cifra),
    clase: n > antes ? ' delta-sube' : ' delta-baja',
  }
}

function cabecera(d: PanelInicio): string {
  const min = Math.floor(d.stats.numeros.semana.minutos)
  const ahorro = min >= 1 ? ` ${T.INICIO_AHORRO_SEMANA.replace('{t}', tiempoAhorrado(min).join(' '))}` : ''
  return `<div class="cabecera-fila inicio-cab entra-bloque">
    <div class="cabecera">
      <h1 class="titulo-grande" data-testid="saludo">${esc(d.saludo)}</h1>
      <p class="fecha-saludo" data-testid="inicio-dia">${esc(`${d.fecha}. ${fraseDelDia(d)}${ahorro}`)}</p>
    </div>
    <div class="cabecera-acc">
      <div class="inicio-salud" data-testid="inicio-salud" role="status"></div>
      ${boton('inicio-buscar', T.INICIO_BUSCAR, undefined, tip(T.INICIO_BUSCAR_TIP))}
    </div>
  </div>`
}

function heroe(d: DatosInicio): string {
  const respuesta = ultima
    ? `<div class="hacer-respuesta" role="status" data-testid="hacer-respuesta">
        <div class="hacer-textos"><div class="meta">${esc(T.BARRA_ENTENDI.replace('{que}', ultima.frase))}</div><div class="cuerpo">${esc(ultima.texto)}</div></div>
        ${ultima.deshacer ? boton('hacer-deshacer', T.BTN_DESHACER, undefined, tip(T.BARRA_DESHACER_TIP)) : ''}
      </div>`
    : ''
  return `<section class="tarjeta inicio-heroe entra-bloque" data-testid="hacer">
    <div class="inicio-heroe-fila">
      <span class="inicio-nudo">${svgNudo(46)}</span>
      <input class="campo-clave" data-testid="hacer-texto" type="text" autocomplete="off" placeholder="${esc(T.BARRA_CAMPO_PH)}" aria-label="${esc(T.BARRA_CAMPO_PH)}" />
      ${boton('inicio-grabar', T.INICIO_GRABAR, 'boton-vidrio', `${tip(T.INICIO_GRABAR_TIP)} hidden`)}
      ${!d.panel.agenda.length && !d.calendario ? boton('inicio-conectar-agenda', T.PANEL_CONECTAR_CAL, 'boton-vidrio') : ''}
      <button type="button" class="boton-principal boton-acceso boton-mic" data-testid="hacer-decir"${tip(T.BARRA_HABLAR_TIP)} aria-label="${esc(T.INICIO_DECIR)}">${icono('audio-input-microphone', 20)}</button>
      ${boton('hacer-charlar', T.PANEL_CHARLAR, 'boton-vidrio')}
    </div>
    ${respuesta}
  </section>`
}

function cabBloque(titulo: string, accion = ''): string {
  return `<div class="cab-flex cab-bloque"><h2 class="titulo-seccion">${esc(titulo)}</h2>${accion}</div>`
}

/** Para quien recién llega: tres pasos que se van tildando. Desaparece al completarlos u ocultarlo. */
function primerosPasos(d: DatosInicio): string {
  const conecto = conectado(d.conexiones)
  const dicto = d.panel.ultimosDictados.length > 0
  const ordeno = d.panel.stats.hay_ordenes
  if (d.prefs.pasosOcultos || (conecto && dicto && ordeno)) return ''
  const paso = (hecho: boolean, texto: string, accion = ''): string => `<div class="fila-bloque${hecho ? ' paso-hecho' : ''}">
      <span class="check-boton${hecho ? ' hecho' : ''}" aria-hidden="true">${hecho ? icono('object-select', 14, 'check-ok') : ''}</span>
      <span class="cuerpo fila-bloque-tit">${esc(texto)}</span>${hecho ? '' : accion}
    </div>`
  return `<section class="tarjeta bloque-libre entra-bloque" data-testid="primeros-pasos">
    ${cabBloque(T.PASOS_TIT, boton('pasos-ocultar', T.PASOS_OCULTAR, 'boton-ghost boton-mini'))}
    <div class="filas-bloque">
      ${paso(conecto, T.PASO_CONECTAR, boton('paso-conectar', T.INICIO_CONECTAR))}
      ${paso(dicto, T.PASO_DICTAR)}
      ${paso(ordeno, T.PASO_ORDEN, boton('paso-orden', T.PASO_ORDEN_BTN))}
    </div>
  </section>`
}

type Numero = { id: string; titulo: string; valor: string; cuenta?: number; grafico: string; sub: string; clase?: string }

const tarjetaNumero = (n: Numero): string => `<section class="tarjeta tarjeta-numero" data-testid="${n.id}">
    <div class="etiqueta">${esc(n.titulo)}</div>
    <div class="numero-fila"><div class="numero"${n.cuenta === undefined ? '' : ` data-count="${n.cuenta}"`}>${esc(n.valor)}</div><div class="numero-grafico">${n.grafico}</div></div>
    <div class="meta${n.clase ?? ''}">${esc(n.sub)}</div>
  </section>`

/** Las cuatro tarjetas del período elegido. */
export function tarjetasNumeros(d: Pick<PanelInicio, 'stats' | 'tareas_hechas' | 'tareas_total'>, p: Periodo): string {
  const n: NumerosPeriodo = d.stats.numeros[p]
  const mini = (serie: number[], id: string) => (serie.length > 1 && serie.some((v) => v > 0) ? hostSpark(serie, 38, id) : '')
  const palabras = contraAntes(p, n.palabras, n.palabras_antes)
  const ordenes = contraAntes(p, n.ordenes, n.ordenes_antes)
  const min = Math.floor(n.minutos)
  const total = d.tareas_total
  const hechas = d.tareas_hechas
  return [
    { id: 'kpi-dictado', titulo: T.KPI_PALABRAS_DICT, valor: miles(n.palabras), cuenta: n.palabras, grafico: mini(n.serie_palabras, 'spark-dictado'), sub: palabras.texto, clase: palabras.clase },
    { id: 'kpi-ordenes', titulo: T.KPI_ORDENES, valor: miles(n.ordenes), cuenta: n.ordenes, grafico: mini(n.serie_ordenes, 'spark-ordenes'), sub: ordenes.texto, clase: ordenes.clase },
    {
      id: 'kpi-tiempo',
      titulo: T.KPI_TIEMPO_CORTO,
      // Siempre «≈»: Windows no mide cuánto dura cada dictado, lo calcula por las palabras.
      valor: !n.dictados ? '—' : min >= 1 ? `≈ ${tiempoAhorrado(min).join(' ')}` : '< 1 min',
      grafico: mini(n.serie_minutos, 'spark-tiempo'),
      sub: n.dictados ? T.AHORRO_DET.replace('{n}', String(ESCRIBIR_PPM)) : T.SIN_DICTADOS,
    },
    {
      id: 'kpi-hechas',
      titulo: T.KPI_HECHAS_HOY,
      valor: String(hechas),
      grafico: total ? svgBarraPedido(hechas / total, hechas >= total ? colorVerde() : 'var(--d-foco)') : '',
      sub: total ? T.DE_TOTAL_DIA.replace('{total}', String(total)) : T.SIN_TAREAS_AUN,
    },
  ]
    .map(tarjetaNumero)
    .join('')
}

function numeros(d: DatosInicio): string {
  const elegido = d.prefs.periodoNumeros
  const chips = PERIODOS.map(
    (p) => `<button type="button" class="chip${p === elegido ? ' activo' : ''}" data-periodo="${p}" aria-pressed="${p === elegido}">${esc(T.PERIODO[p])}</button>`,
  ).join('')
  return `<div class="inicio-numeros entra-bloque" data-testid="numeros">
    <div class="cab-flex"><h2 class="titulo-seccion">${esc(T.TUS_NUMEROS)}</h2><div class="segmento" role="group" aria-label="${esc(T.TUS_NUMEROS)}">${chips}</div></div>
    <div class="grilla-numeros" data-testid="numeros-tarjetas">${tarjetasNumeros(d.panel, elegido)}</div>
  </div>`
}

const cuandoEs = (e: EventoPanel, ahora: Date): string => (e.todo_el_dia ? '' : enCuanto(e.inicio, ahora, e.fin))

export function bloqueAgenda(eventos: EventoPanel[], ahora: Date): string {
  // Con más de los que entran quedan los que faltan, no los que ya pasaron.
  const faltan = eventos.filter((e) => e.todo_el_dia || !e.fin || new Date(e.fin) > ahora)
  const ver = (eventos.length <= FILAS || !faltan.length ? eventos : faltan).slice(0, FILAS)
  const filas = ver
    .map(
      (e) => `<div class="fila-bloque">
        <span class="meta fila-bloque-hora">${esc(e.todo_el_dia ? T.CAL_TODO_EL_DIA : formatearHora(e.inicio))}</span>
        <span class="cuerpo fila-bloque-tit"${tip([e.titulo, e.lugar].filter(Boolean).join(' · '))}>${esc(e.titulo)}</span>
        <span class="meta" data-inicio="${esc(e.inicio)}" data-fin="${esc(e.todo_el_dia ? '' : e.fin)}">${esc(cuandoEs(e, ahora))}</span>
      </div>`,
    )
    .join('')
  return `<section class="tarjeta bloque-parejo entra-bloque" data-testid="agenda">
    ${cabBloque(T.HOY_AGENDA, eventos.length ? boton('ver-agenda', T.VER_TODA) : '')}
    ${filas ? `<div class="filas-bloque">${filas}</div>` : `<p class="vacio">${esc(T.HOY_VACIO_AGENDA)}</p>`}
    ${ver.length < FILAS ? `<div class="pie-bloque">${boton('inicio-agregar-evento', T.INICIO_AGREGAR_EVENTO, undefined, tip(T.INICIO_AGREGAR_EVENTO_TIP))}</div>` : ''}
  </section>`
}

export function bloqueTareas(d: Pick<PanelInicio, 'tareas' | 'tareas_hechas'>, ahora: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  const hoy = `${ahora.getFullYear()}-${p(ahora.getMonth() + 1)}-${p(ahora.getDate())}`
  const ver = d.tareas.slice(0, FILAS)
  const fila = (t: TareaPanel): string => {
    const vence = etiquetaVencimiento(t.vencimiento, hoy)
    return `<div class="fila-bloque con-al-pasar">
        <button type="button" class="check-boton" data-check-tarea="${t.id}" aria-label="${esc(`${T.PANEL_MARCAR_HECHA}: ${t.texto}`)}"></button>
        <span class="cuerpo fila-bloque-tit"${tip(t.texto)}>${esc(t.texto)}</span>
        <span class="fila-bloque-fin">
          <span class="cede-al-pasar">${vence ? `<span class="meta">${esc(vence)}</span>` : ''}${t.responsable ? `<span class="meta">${esc(t.responsable)}</span>` : ''}</span>
          <button type="button" class="boton-vidrio boton-mini al-pasar" data-tarea-manana="${t.id}"${tip(T.INICIO_MANANA_TIP)}>${esc(T.INICIO_MANANA)}</button>
        </span>
      </div>`
  }
  return `<section class="tarjeta bloque-parejo entra-bloque" data-testid="tareas">
    ${cabBloque(T.HOY_TAREAS, ver.length || d.tareas_hechas ? boton('ver-tareas', T.VER_TODAS) : '')}
    ${ver.length ? `<div class="filas-bloque">${ver.map(fila).join('')}</div>` : `<p class="vacio">${esc(d.tareas_hechas ? T.TAREAS_AL_DIA : T.HOY_VACIO_TAREAS)}</p>`}
    ${ver.length < FILAS ? `<div class="pie-bloque"><input class="campo-clave" data-testid="hacer-tarea" type="text" autocomplete="off" placeholder="${esc(T.INICIO_NUEVA_TAREA)}" aria-label="${esc(T.INICIO_NUEVA_TAREA)}" /></div>` : ''}
  </section>`
}

function bloqueSemana(d: PanelInicio): string {
  return `<section class="tarjeta bloque-parejo entra-bloque" data-testid="semana">
    ${cabBloque(T.ULTIMOS_7)}
    <span class="meta">${esc(`${miles(d.stats.palabras_semana)} ${T.UNIDAD_PALABRAS}`)}</span>
    ${hostBarrasSemana(d.stats.por_dia, 120)}
  </section>`
}

function bloqueDictados(d: PanelInicio): string {
  const filas = d.ultimosDictados
    .map(
      (e) => `<div class="fila-bloque fila-dictado con-al-pasar">
        <div class="fila-dictado-cab">
          <span class="meta fila-bloque-tit">${esc(e.app || '—')}</span>
          <span class="fila-bloque-fin">
            <span class="cede-al-pasar"><span class="meta">${esc(formatearHora(e.fecha))}</span></span>
            <button type="button" class="boton-vidrio boton-mini al-pasar" data-copiar-dictado="${esc(e.texto)}"${tip(T.INICIO_COPIAR_TIP)}>${esc(T.HIST_COPIAR)}</button>
          </span>
        </div>
        <div class="cuerpo fila-bloque-tit"${tip(e.texto)}>${esc(e.texto)}</div>
      </div>`,
    )
    .join('')
  return `<section class="tarjeta bloque-parejo entra-bloque" data-testid="ultimos">
    ${cabBloque(T.ULTIMOS_DICTADOS, filas ? boton('ver-dictados', T.VER_TODOS) : '')}
    ${filas ? `<div class="filas-bloque">${filas}</div>` : `<p class="vacio">${esc(T.VACIO_DICTADOS)}</p>`}
  </section>`
}

export function renderInicio(d: DatosInicio, ahora: Date = new Date()): string {
  return `${cabecera(d.panel)}
  ${heroe(d)}
  ${primerosPasos(d)}
  ${numeros(d)}
  <div class="grilla-2 grilla-pareja">${bloqueAgenda(d.panel.agenda, ahora)}${bloqueTareas(d.panel, ahora)}</div>
  <div class="grilla-2 grilla-pareja">${bloqueSemana(d.panel)}${bloqueDictados(d.panel)}</div>`
}

export type DestinoInicio = 'agenda' | 'tareas' | 'dictados' | 'conexiones' | 'microfono'
type Deps = {
  api: LexaApi
  repintar: () => Promise<void>
  /** Escucha y manda una orden; con charla, conversa. */
  hablar: (charla?: boolean) => Promise<void>
  toast: (m: string) => void
  ir: (a: DestinoInicio) => void
  buscar: () => void
  grabar: () => void
  grabando: () => boolean
}

let reloj = 0

export function enlazarInicio(raiz: HTMLElement, d: DatosInicio, deps: Deps): void {
  const { api, repintar, hablar, toast, ir } = deps
  const q = <E extends HTMLElement>(id: string) => raiz.querySelector<E>(`[data-testid="${id}"]`)
  const clic = (id: string, hacer: () => void) => q(id)?.addEventListener('click', hacer)
  const falla = (err: unknown) => toast(String(err instanceof Error ? err.message : err))
  const campo = q<HTMLInputElement>('hacer-texto')

  const alEnter = (input: HTMLInputElement | null, hacer: (texto: string) => Promise<void>) => {
    input?.addEventListener('keydown', (e) => {
      const texto = input.value.trim()
      if (e.key !== 'Enter' || !texto) return
      input.disabled = true
      void hacer(texto).catch((err) => {
        input.disabled = false
        falla(err)
      })
    })
  }
  alEnter(campo, async (texto) => {
    toast(T.BARRA_PENSANDO)
    const r = await api.ordenTexto(texto)
    ultima = { frase: r.frase ?? texto, texto: r.texto, deshacer: Boolean(r.deshacer) }
    await repintar()
  })
  alEnter(q<HTMLInputElement>('hacer-tarea'), async (texto) => {
    await api.crearTarea(texto)
    toast(T.INICIO_TAREA_CREADA)
    await repintar()
  })
  clic('hacer-decir', () => void hablar().then(repintar))
  // Con algo escrito, la charla contesta eso; con el campo vacío, escucha.
  clic('hacer-charlar', () => {
    const texto = campo?.value.trim() ?? ''
    if (!texto) return void hablar(true).then(repintar)
    toast(T.BARRA_PENSANDO)
    void api
      .charlaHablar(texto)
      .then(async (r) => {
        ultima = { frase: texto, texto: r.texto, deshacer: false }
        await repintar()
      })
      .catch(falla)
  })
  clic('hacer-deshacer', () => {
    void api.deshacerOrden().then(async (r) => {
      ultima = null
      toast(r.texto)
      await repintar()
    })
  })

  clic('inicio-buscar', deps.buscar)
  clic('inicio-grabar', deps.grabar)
  clic('inicio-conectar-agenda', () => ir('agenda'))
  clic('ver-agenda', () => ir('agenda'))
  clic('ver-tareas', () => ir('tareas'))
  clic('ver-dictados', () => ir('dictados'))
  clic('paso-conectar', () => ir('conexiones'))
  clic('paso-orden', () => campo?.focus())
  clic('pasos-ocultar', () => void api.setPrefs({ pasosOcultos: true }).then(repintar))
  // Agendar se le pide a Lexa: deja «Agendá » escrito en el campo.
  clic('inicio-agregar-evento', () => {
    if (!campo) return
    campo.value = T.INICIO_AGENDA_PREFIJO
    campo.focus()
  })

  const tarjetas = q('numeros-tarjetas')
  const chips = raiz.querySelectorAll<HTMLElement>('[data-periodo]')
  chips.forEach((b) => {
    b.addEventListener('click', () => {
      const periodo = b.dataset.periodo as Periodo
      chips.forEach((x) => {
        x.classList.toggle('activo', x === b)
        x.setAttribute('aria-pressed', String(x === b))
      })
      if (tarjetas) {
        tarjetas.innerHTML = tarjetasNumeros(d.panel, periodo)
        montarGraficos(tarjetas)
      }
      void api.setPrefs({ periodoNumeros: periodo })
    })
  })

  raiz.querySelectorAll<HTMLElement>('[data-check-tarea]').forEach((b) => {
    b.addEventListener('click', () => void api.marcarTarea(Number(b.dataset.checkTarea), true).then(repintar))
  })
  raiz.querySelectorAll<HTMLElement>('[data-tarea-manana]').forEach((b) => {
    b.addEventListener('click', () => {
      const id = Number(b.dataset.tareaManana)
      const t = d.panel.tareas.find((x) => x.id === id)
      void api.actualizarTarea(id, { vencimiento: aManana(t?.vencimiento ?? null) }).then(async () => {
        toast(T.INICIO_PASADA_MANANA)
        await repintar()
      })
    })
  })
  raiz.querySelectorAll<HTMLElement>('[data-copiar-dictado]').forEach((b) => {
    b.addEventListener('click', () => void api.copiarTexto(b.dataset.copiarDictado ?? '').then(() => toast(T.COPIADO)))
  })

  void pintarSalud(q('inicio-salud'), d, ir)

  // «en 55 min» y el botón de grabar la reunión que empieza dependen de la hora.
  const actualizar = () => {
    const ahora = new Date()
    raiz.querySelectorAll<HTMLElement>('[data-fin]:not([data-fin=""])').forEach((el) => {
      el.textContent = enCuanto(el.dataset.inicio ?? '', ahora, el.dataset.fin)
    })
    const grabar = q('inicio-grabar')
    if (grabar) grabar.hidden = deps.grabando() || !reunionCerca(d.panel.agenda, ahora)
  }
  actualizar()
  window.clearInterval(reloj)
  reloj = window.setInterval(() => (q('saludo') ? actualizar() : window.clearInterval(reloj)), 15_000)
}

/** Grabar aparece cuando una reunión está por empezar o recién empezó, no durante todo un bloque largo. */
export function reunionCerca(eventos: EventoPanel[], ahora: Date): boolean {
  return eventos.some(
    (e) =>
      !e.todo_el_dia &&
      Math.abs(new Date(e.inicio).getTime() - ahora.getTime()) <= CERCA_MS &&
      (!e.fin || new Date(e.fin) > ahora),
  )
}

/** Una línea: todo anda, o qué falla y un botón que lleva a arreglarlo. */
async function pintarSalud(el: HTMLElement | null, d: DatosInicio, ir: Deps['ir']): Promise<void> {
  if (!el) return
  const pintar = (clase: string, texto: string, rotulo = '', destino?: DestinoInicio) => {
    el.innerHTML = `<span class="punto-estado ${clase}"></span><span class="meta">${esc(texto)}</span>${destino ? boton('salud-arreglar', rotulo) : ''}`
    if (destino) el.querySelector('button')?.addEventListener('click', () => ir(destino))
  }
  if (await sinMicrofono(() => navigator.mediaDevices.enumerateDevices())) pintar('inactivo', T.INICIO_SIN_MIC, T.INICIO_ARREGLAR, 'microfono')
  else if (!conectado(d.conexiones)) pintar('aviso', T.INICIO_FALTA_CONECTAR, T.INICIO_CONECTAR, 'conexiones')
  else pintar('activo', T.INICIO_TODO_ANDA)
}
