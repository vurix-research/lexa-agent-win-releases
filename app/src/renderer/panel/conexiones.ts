/**
 * Paneles nuevos con la estructura de Linux: link iCal en Agenda, Atajos de texto y Estilos en
 * Dictado, y el calendario en Ajustes. Cada render devuelve HTML; cada wire conecta los botones.
 */
import type { AtajoPanel, EstadoIcalPanel, ReglaEstiloPanel, SimulacionDictadoPanel } from '../../shared/ipc'
import { T } from '../../core/textos'
function escapeHtml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

const escapeAttr = escapeHtml

type Api = Window['lexa']

export const ESTILOS_ELEGIBLES = ['mail', 'chat', 'terminal', 'codigo', 'normal'] as const

const TXT = () => ({
  linkTit: T.CONN_LINK_TIT,
  linkIntro: T.CONN_LINK_INTRO,
  paso1: T.CONN_PASO1,
  paso2: T.CONN_PASO2,
  paso3: T.CONN_PASO3,
  url: T.CONN_URL,
  probar: T.CONN_PROBAR,
  guardar: T.CONN_GUARDAR,
  quitar: T.CONN_QUITAR,
  sincronizar: T.CONN_SINCRONIZAR,
  ayuda: T.CONN_AYUDA,
  enModoLectura: T.CONN_MODO_LECTURA,
  pendiente: T.CONN_PENDIENTE,
  listo: T.CONN_LISTO,
  sinConexion: T.CONN_SIN_CONEXION,
  atajosDet: T.CONN_ATAJOS_DET,
  atajosUsa: T.CONN_ATAJOS_USA,
  atajosVacio: T.CONN_ATAJOS_VACIO,
  disparador: T.CONN_DISPARADOR,
  textoLargo: T.CONN_TEXTO_LARGO,
  agregar: T.CONN_AGREGAR,
  borrar: T.CONN_BORRAR,
  probarBtn: T.CONN_PROBAR_BTN,
  fraseProbar: T.CONN_FRASE_PROBAR,
  estilosDet: T.CONN_ESTILOS_DET,
  estilosUsa: T.CONN_ESTILOS_USA,
  estilosVacio: T.CONN_ESTILOS_VACIO,
  patron: T.CONN_PATRON,
  appProbar: T.CONN_APP_PROBAR,
  dominiosTit: T.CONN_DOMINIOS_TIT,
  dominiosDet: T.CONN_DOMINIOS_DET,
  dominiosPh: T.CONN_DOMINIOS_PH,
  calTit: T.CONN_CAL_TIT,
})

function hora(ms: number | null): string {
  if (!ms) return ''
  const d = new Date(ms)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function resumenEstado(e: EstadoIcalPanel): string {
  if (!e.conectado) return TXT().sinConexion
  const partes = [e.host]
  if (e.ultimaSync) partes.push(T.CONN_ULTIMA_SYNC.replace('{hora}', hora(e.ultimaSync)))
  partes.push(T.CONN_EVENTOS.replace('{n}', String(e.eventos)))
  return partes.join(' · ')
}

/** Tarjeta del link iCal (pestaña Calendario de Agenda). */
export function renderCalendarioLink(e: EstadoIcalPanel | null, msg = ''): string {
  if (!e) return ''
  if (e.conectado) {
    return `
  <section class="cal-link entra-bloque" data-testid="cal-link">
    <div class="cal-link-cab">
      <div class="titulo-seccion">${escapeHtml(TXT().enModoLectura)}</div>
      <p class="meta" data-testid="ical-resumen">${escapeHtml(resumenEstado(e))}</p>
      ${e.ultimoError ? `<p class="meta cal-link-aviso">${escapeHtml(e.ultimoError)}</p>` : ''}
    </div>
    <div class="fila-botones">
      <button type="button" class="boton-vidrio" data-testid="ical-sync">${escapeHtml(TXT().sincronizar)}</button>
      <button type="button" class="boton-vidrio boton-peligro" data-testid="ical-quitar">${escapeHtml(TXT().quitar)}</button>
    </div>
    <p class="meta" data-testid="ical-msg">${escapeHtml(msg)}</p>
  </section>`
  }
  return `
  <section class="cal-link entra-bloque" data-testid="cal-link">
    <div class="titulo-seccion">${escapeHtml(TXT().linkTit)}</div>
    <p class="meta">${escapeHtml(TXT().linkIntro)}</p>
    <ol class="cal-pasos">
      <li><span class="cal-paso-estado">${TXT().pendiente}</span> ${escapeHtml(TXT().paso1)}</li>
      <li><span class="cal-paso-estado">${TXT().pendiente}</span> ${escapeHtml(TXT().paso2)}</li>
      <li><span class="cal-paso-estado">${TXT().pendiente}</span> ${escapeHtml(TXT().paso3)}</li>
    </ol>
    <div class="fila-botones cal-link-campo">
      <input class="campo-clave" data-testid="ical-url" placeholder="${escapeAttr(TXT().url)}" autocomplete="off" spellcheck="false" />
    </div>
    <div class="fila-botones">
      <button type="button" class="boton-principal" data-testid="ical-probar">${escapeHtml(TXT().probar)}</button>
      <button type="button" class="boton-vidrio" data-testid="ical-guardar">${escapeHtml(TXT().guardar)}</button>
    </div>
    <p class="meta" data-testid="ical-msg">${escapeHtml(msg)}</p>
    <p class="meta">${escapeHtml(TXT().ayuda)}</p>
  </section>`
}

/** Botones del link iCal dentro de la página (Agenda y Ajustes). */
export function wireCalendarioLink(
  raiz: HTMLElement,
  api: Api,
  refrescar: (msg?: string) => Promise<void>,
  toast: (m: string) => void,
): void {
  const campo = raiz.querySelector('[data-testid="ical-url"]') as HTMLInputElement | null
  const msgEl = raiz.querySelector('[data-testid="ical-msg"]') as HTMLElement | null
  const decir = (m: string) => {
    if (msgEl) msgEl.textContent = m
  }
  raiz.querySelector('[data-testid="ical-probar"]')?.addEventListener('click', () => {
    decir(T.CONN_PROBANDO)
    void api.icalProbar(campo?.value ?? '').then((r) => decir(r.mensaje))
  })
  raiz.querySelector('[data-testid="ical-guardar"]')?.addEventListener('click', () => {
    decir(T.CONN_GUARDANDO)
    void api.icalGuardar(campo?.value ?? '').then(async (r) => {
      if (campo && r.ok) campo.value = ''
      await refrescar(r.mensaje)
      if (r.ok) toast(T.CONN_CAL_GUARDADO)
    })
  })
  raiz.querySelector('[data-testid="ical-quitar"]')?.addEventListener('click', () => {
    void api.icalQuitar().then(() => refrescar(T.CONN_CAL_QUITADO))
  })
  raiz.querySelector('[data-testid="ical-sync"]')?.addEventListener('click', () => {
    decir(T.CONN_SINCRONIZANDO)
    void api.icalSincronizar().then((e) => refrescar(e.ultimoError || T.CONN_CAL_AL_DIA))
  })
}

/** Bloque de Ajustes › Calendario: estado, hosts extra y quitar. */
export function renderCalendarioAjustes(e: EstadoIcalPanel): string {
  return `
  <section class="cal-ajustes" data-testid="cal-ajustes">
    <div class="fila-ajustes fila-ajustes-col-wrap">
      <div class="fila-ajustes-col">
        <div class="fila-ajustes-tit">${escapeHtml(TXT().calTit)}</div>
        <div class="fila-ajustes-sub">${escapeHtml(e.conectado ? resumenEstado(e) : TXT().sinConexion)}</div>
      </div>
      ${
        e.conectado
          ? `<button type="button" class="boton-vidrio boton-peligro" data-testid="ical-quitar">${escapeHtml(TXT().quitar)}</button>`
          : ''
      }
    </div>
    <div class="sep"></div>
    <div class="fila-ajustes fila-ajustes-col-wrap">
      <div class="fila-ajustes-col">
        <div class="fila-ajustes-tit">${escapeHtml(TXT().dominiosTit)}</div>
        <div class="fila-ajustes-sub">${escapeHtml(TXT().dominiosDet)}</div>
      </div>
    </div>
    <div class="fila-botones">
      <input class="campo-clave" data-testid="ical-hosts" value="${escapeAttr(e.hostsExtra)}" placeholder="${escapeAttr(TXT().dominiosPh)}" autocomplete="off" spellcheck="false" />
      <button type="button" class="boton-vidrio" data-testid="ical-hosts-guardar">${escapeHtml(TXT().guardar)}</button>
    </div>
    <p class="meta" data-testid="ical-ajustes-msg"></p>
  </section>`
}

export function wireCalendarioAjustes(raiz: HTMLElement, api: Api, refrescar: () => Promise<void>): void {
  raiz.querySelector('[data-testid="ical-hosts-guardar"]')?.addEventListener('click', () => {
    const v = (raiz.querySelector('[data-testid="ical-hosts"]') as HTMLInputElement | null)?.value ?? ''
    void api.icalSetHosts(v).then(() => refrescar())
  })
  raiz.querySelector('[data-testid="ical-quitar"]')?.addEventListener('click', () => {
    void api.icalQuitar().then(() => refrescar())
  })
}

export type EstadoAtajos = {
  atajos: AtajoPanel[]
  simAbierta: boolean
  simRes: string
}

export function renderAtajosDictado(st: EstadoAtajos): string {
  const lista =
    st.atajos.length === 0
      ? `<p class="vacio" data-testid="atajo-vacio">${escapeHtml(TXT().atajosVacio)}</p>`
      : st.atajos
          .map(
            (a, i) => `${i ? '<div class="sep"></div>' : ''}<div class="fila-ajustes" data-testid="atajo-fila">
        <div class="fila-ajustes-col"><div class="fila-ajustes-tit">${escapeHtml(a.disparador)}</div>
        <div class="fila-ajustes-sub">${escapeHtml(a.texto.replace(/\s+/g, ' ').slice(0, 120))}</div></div>
        <button type="button" class="boton-vidrio boton-peligro" data-atajo-del="${a.id}">${escapeHtml(TXT().borrar)}</button>
      </div>`,
          )
          .join('')
  return `
  <p class="meta">${escapeHtml(TXT().atajosDet)}</p>
  <div class="fila-botones fila-sim-cab">
    <span class="meta">${escapeHtml(TXT().atajosUsa)}</span>
    <button type="button" class="boton-vidrio" data-testid="sim-abrir">${escapeHtml(TXT().probarBtn)}</button>
  </div>
  ${
    st.simAbierta
      ? `<section class="sim-panel" data-testid="sim-panel">
    <div class="fila-botones">
      <input class="campo-clave" data-testid="sim-frase" placeholder="${escapeAttr(TXT().fraseProbar)}" autocomplete="off" />
      <button type="button" class="boton-vidrio" data-testid="sim-ok">${escapeHtml(TXT().probarBtn)}</button>
    </div>
    <p class="meta" data-testid="sim-res">${escapeHtml(st.simRes)}</p>
  </section>`
      : ''
  }
  <section class="alta-atajo">
    <div class="fila-botones fila-dicc">
      <input class="campo-clave" data-testid="atajo-disp" placeholder="${escapeAttr(TXT().disparador)}" autocomplete="off" />
    </div>
    <textarea class="campo-texto" data-testid="atajo-texto" rows="4" placeholder="${escapeAttr(TXT().textoLargo)}"></textarea>
    <div class="fila-botones">
      <button type="button" class="boton-principal" data-testid="atajo-add">${escapeHtml(TXT().agregar)}</button>
    </div>
    <p class="meta" data-testid="atajo-msg"></p>
  </section>
  <section class="lista-atajos" data-testid="atajo-lista">${lista}</section>`
}

export function wireAtajosDictado(raiz: HTMLElement, api: Api, pintar: () => Promise<void>, toast: (m: string) => void, st: EstadoAtajos): void {
  raiz.querySelector('[data-testid="sim-abrir"]')?.addEventListener('click', () => {
    st.simAbierta = !st.simAbierta
    void pintar()
  })
  raiz.querySelector('[data-testid="sim-ok"]')?.addEventListener('click', () => {
    const f = (raiz.querySelector('[data-testid="sim-frase"]') as HTMLInputElement | null)?.value ?? ''
    void api.simularDictado(f).then((r: SimulacionDictadoPanel) => {
      st.simRes = `${r.texto.replace(/\n/g, ' ↵ ')}  ·  ${T.CONN_ESTILO_LBL} ${r.estilo}${r.fuente === 'atajo' ? ` · ${T.CONN_ATAJO_LBL}` : ''}`
      void pintar()
    })
  })
  raiz.querySelector('[data-testid="atajo-add"]')?.addEventListener('click', () => {
    const d = (raiz.querySelector('[data-testid="atajo-disp"]') as HTMLInputElement | null)?.value ?? ''
    const t = (raiz.querySelector('[data-testid="atajo-texto"]') as HTMLTextAreaElement | null)?.value ?? ''
    void api.agregarAtajo(d, t).then(async (r) => {
      if (!r.ok) {
        toast(r.error || T.CONN_ATAJO_ERR)
        return
      }
      toast(T.CONN_ATAJO_OK)
      await pintar()
    })
  })
  raiz.querySelectorAll<HTMLElement>('[data-atajo-del]').forEach((b) => {
    b.addEventListener('click', () => {
      void api.borrarAtajo(Number(b.dataset.atajoDel)).then(() => pintar())
    })
  })
}

export type EstadoEstilos = {
  reglas: ReglaEstiloPanel[]
  simAbierta: boolean
  simRes: string
}

export function renderEstilosDictado(st: EstadoEstilos): string {
  const opciones = ESTILOS_ELEGIBLES.map((e) => `<option value="${e}">${e}</option>`).join('')
  const lista =
    st.reglas.length === 0
      ? `<p class="vacio" data-testid="estilo-vacio">${escapeHtml(TXT().estilosVacio)}</p>`
      : st.reglas
          .map(
            (r, i) => `${i ? '<div class="sep"></div>' : ''}<div class="fila-ajustes" data-testid="estilo-fila">
        <div class="fila-ajustes-col"><div class="fila-ajustes-tit">${escapeHtml(r.patron)}</div>
        <div class="fila-ajustes-sub">${escapeHtml(r.estilo)}</div></div>
        <button type="button" class="boton-vidrio boton-peligro" data-estilo-del="${r.id}">${escapeHtml(TXT().borrar)}</button>
      </div>`,
          )
          .join('')
  return `
  <p class="meta">${escapeHtml(TXT().estilosDet)}</p>
  <div class="fila-botones fila-sim-cab">
    <span class="meta">${escapeHtml(TXT().estilosUsa)}</span>
    <button type="button" class="boton-vidrio" data-testid="sim-abrir">${escapeHtml(TXT().probarBtn)}</button>
  </div>
  ${
    st.simAbierta
      ? `<section class="sim-panel" data-testid="sim-panel">
    <div class="fila-botones">
      <input class="campo-clave" data-testid="sim-app" placeholder="${escapeAttr(TXT().appProbar)}" autocomplete="off" />
      <button type="button" class="boton-vidrio" data-testid="sim-ok">${escapeHtml(TXT().probarBtn)}</button>
    </div>
    <p class="meta" data-testid="sim-res">${escapeHtml(st.simRes)}</p>
  </section>`
      : ''
  }
  <section class="alta-estilo">
    <div class="fila-botones fila-dicc">
      <input class="campo-clave" data-testid="estilo-patron" placeholder="${escapeAttr(TXT().patron)}" autocomplete="off" />
      <select class="campo-clave" data-testid="estilo-sel">${opciones}</select>
      <button type="button" class="boton-principal" data-testid="estilo-add">${escapeHtml(TXT().agregar)}</button>
    </div>
    <p class="meta" data-testid="estilo-msg"></p>
  </section>
  <section class="lista-estilos" data-testid="estilo-lista">${lista}</section>`
}

export function wireEstilosDictado(raiz: HTMLElement, api: Api, pintar: () => Promise<void>, toast: (m: string) => void, st: EstadoEstilos): void {
  raiz.querySelector('[data-testid="sim-abrir"]')?.addEventListener('click', () => {
    st.simAbierta = !st.simAbierta
    void pintar()
  })
  raiz.querySelector('[data-testid="sim-ok"]')?.addEventListener('click', () => {
    const app = (raiz.querySelector('[data-testid="sim-app"]') as HTMLInputElement | null)?.value ?? ''
    void api.simularDictado('prueba', { clase: app.trim(), titulo: app.trim() }).then((r) => {
      st.simRes = `Estilo: ${r.estilo}`
      void pintar()
    })
  })
  raiz.querySelector('[data-testid="estilo-add"]')?.addEventListener('click', () => {
    const p = (raiz.querySelector('[data-testid="estilo-patron"]') as HTMLInputElement | null)?.value ?? ''
    const e = (raiz.querySelector('[data-testid="estilo-sel"]') as HTMLSelectElement | null)?.value ?? 'normal'
    void api.agregarEstilo(p, e).then(async (r) => {
      if (!r.ok) {
        toast(r.error || T.CONN_REGLA_ERR)
        return
      }
      toast(T.CONN_REGLA_OK)
      await pintar()
    })
  })
  raiz.querySelectorAll<HTMLElement>('[data-estilo-del]').forEach((b) => {
    b.addEventListener('click', () => {
      void api.borrarEstilo(Number(b.dataset.estiloDel)).then(() => pintar())
    })
  })
}
