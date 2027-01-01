/**
 * Google Calendar en el panel: tarjeta de Ajustes › Calendario (ID y secreto, entrar, salir,
 * exportar tareas a .ics) y el diálogo «Ordenar» de la Agenda. Cada render devuelve HTML; cada wire conecta.
 */
import type { CalendariosGcalPanel, EstadoGcalPanel, OrdenGcalPanel, PropuestaGcalPanel } from '../../shared/ipc'
import { T } from '../../core/textos'

type Api = Window['lexa']

function esc(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function hora(ms: number | null): string {
  if (!ms) return ''
  return new Date(ms).toLocaleString(undefined, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function resumen(e: EstadoGcalPanel): string {
  if (!e.conectado) return T.CAL_ESTADO_SIN_CUENTA
  if (e.offline) return T.CAL_ESTADO_OFFLINE.replace('{cuenta}', e.cuenta)
  if (e.ultimaSync) return T.CAL_ESTADO_SYNC.replace('{cuenta}', e.cuenta).replace('{hora}', hora(e.ultimaSync))
  return T.CAL_ESTADO_OK.replace('{cuenta}', e.cuenta)
}

/** Qué calendarios de Google se muestran (casillas) y dónde se crean eventos (radio). Solo con sesión. */
function bloqueCalendarios(c: CalendariosGcalPanel): string {
  const filas = c.lista
    .map((cal) => {
      const marca = c.elegidos.includes(cal.id) ? ' checked' : ''
      const radio = cal.id === c.escritura ? ' checked' : ''
      return `<div class="gcal-cal-fila">
        <label class="gcal-cal"><input type="checkbox" data-gcal-cal="${esc(cal.id)}"${marca} /> <span>${esc(cal.nombre)}</span>${cal.primario ? ` <span class="meta">(${esc(T.GCAL_PRINCIPAL)})</span>` : ''}</label>
        <label class="gcal-cal-esc"><input type="radio" name="gcal-escritura" value="${esc(cal.id)}"${radio}${cal.puedeEscribir ? '' : ' disabled'} /> <span class="meta">${esc(T.GCAL_ESCRIBIR_EN)}</span></label>
      </div>`
    })
    .join('')
  return `<div class="gcal-cals" data-testid="gcal-calendarios">
    <div class="fila-ajustes-tit">${esc(T.GCAL_CALENDARIOS)}</div>
    ${filas || `<p class="meta">${esc(c.aviso)}</p>`}
    <div class="fila-botones"><button type="button" class="boton-vidrio" data-testid="gcal-cal-guardar">${esc(T.GCAL_GUARDAR_CALENDARIOS)}</button></div>
  </div>`
}

export function renderGcalAjustes(e: EstadoGcalPanel, cals: CalendariosGcalPanel | null = null): string {
  const campos = e.conectado
    ? ''
    : `<div class="fila-botones">
        <input class="campo-clave" data-testid="gcal-id" placeholder="${esc(T.CAL_WIZ_ID)}" autocomplete="off" spellcheck="false" />
        <input class="campo-clave" data-testid="gcal-secreto" type="password" placeholder="${esc(T.CAL_WIZ_SECRETO)}" autocomplete="off" spellcheck="false" />
        <button type="button" class="boton-vidrio" data-testid="gcal-guardar">${esc(T.GUARDAR_CREDS)}</button>
      </div>`
  const reconectar =
    e.ultimoError === T.GCAL_REVOCADO
      ? `<button type="button" class="boton-principal" data-testid="gcal-entrar">${esc(T.GCAL_RECONECTAR)}</button>`
      : ''
  const accion = e.conectado
    ? `<button type="button" class="boton-vidrio boton-peligro" data-testid="gcal-salir">${esc(T.GCAL_DESCONECTAR)}</button>`
    : `<button type="button" class="boton-principal" data-testid="gcal-entrar" ${e.clienteGuardado ? '' : 'disabled'}>${esc(T.CAL_WIZ_CONECTAR)}</button>`
  return `
  <section class="cal-ajustes gcal-ajustes" data-testid="gcal-ajustes">
    <div class="fila-ajustes fila-ajustes-col-wrap">
      <div class="fila-ajustes-col">
        <div class="fila-ajustes-tit">${esc(T.GCAL_CUENTA)}</div>
        <div class="fila-ajustes-sub" data-testid="gcal-estado">${esc(resumen(e))}</div>
        <div class="fila-ajustes-sub">${esc(T.GCAL_ENTRAR_DET)}</div>
      </div>
      ${reconectar}${accion}
    </div>
    ${campos}
    ${cals ? bloqueCalendarios(cals) : ''}
    <div class="fila-botones">
      <button type="button" class="boton-vidrio" data-testid="gcal-ics">${esc(T.GCAL_EXPORTAR_ICS)}</button>
    </div>
    <p class="meta" data-testid="gcal-msg"></p>
  </section>`
}

export function wireGcalAjustes(
  raiz: HTMLElement,
  api: Api,
  refrescar: () => Promise<void>,
  toast: (m: string) => void,
): void {
  const msg = (m: string) => {
    const p = raiz.querySelector('[data-testid="gcal-msg"]')
    if (p) p.textContent = m
  }
  raiz.querySelector('[data-testid="gcal-guardar"]')?.addEventListener('click', () => {
    const id = (raiz.querySelector('[data-testid="gcal-id"]') as HTMLInputElement | null)?.value ?? ''
    const sec = (raiz.querySelector('[data-testid="gcal-secreto"]') as HTMLInputElement | null)?.value ?? ''
    void api
      .gcalGuardarCliente(id, sec)
      .then(() => {
        toast(T.GCAL_CLIENTE_GUARDADO)
        return refrescar()
      })
      .catch((e: unknown) => msg(e instanceof Error ? e.message : T.NO_PUDE))
  })
  raiz.querySelector('[data-testid="gcal-entrar"]')?.addEventListener('click', () => {
    msg(T.GCAL_ABRIENDO)
    void api.gcalConectar().then(async (r) => {
      toast(r.ok ? T.GCAL_CONECTADO : r.mensaje)
      await refrescar()
    })
  })
  raiz.querySelector('[data-testid="gcal-salir"]')?.addEventListener('click', () => {
    void api.gcalDesconectar().then(async () => {
      toast(T.GCAL_DESCONECTADO)
      await refrescar()
    })
  })
  raiz.querySelector('[data-testid="gcal-cal-guardar"]')?.addEventListener('click', () => {
    const ids = [...raiz.querySelectorAll<HTMLInputElement>('[data-gcal-cal]')]
      .filter((c) => c.checked)
      .map((c) => c.dataset.gcalCal ?? '')
      .filter(Boolean)
    const escritura = raiz.querySelector<HTMLInputElement>('input[name="gcal-escritura"]:checked')?.value ?? ''
    if (ids.length === 0) {
      msg(T.CAL_ELEGIR_UNO)
      return
    }
    void api
      .gcalElegirCalendarios(ids, escritura)
      .then(() => {
        toast(T.GCAL_CALENDARIOS_OK)
        return refrescar()
      })
      .catch((e: unknown) => msg(e instanceof Error ? e.message : T.NO_PUDE))
  })
  raiz.querySelector('[data-testid="gcal-ics"]')?.addEventListener('click', () => {
    void api.exportarTareasIcs().then((r) => {
      msg(r.mensaje)
      if (r.ok) toast(r.mensaje)
    })
  })
}

/** Diálogo de «Ordenar»: lista de propuestas con casillas. Nada se aplica sin marcar y confirmar. */
export function renderDialogoOrdenar(o: OrdenGcalPanel | null, costo: number | null): string {
  const filas = (o?.propuestas ?? [])
    .map(
      (p: PropuestaGcalPanel) =>
        `<label class="gcal-prop"><input type="checkbox" data-gcal-prop="${esc(p.id)}" data-accion="${esc(p.accion)}" ${p.accion === 'revisar' ? '' : 'checked'} /> ${esc(p.texto)}${p.accion === 'borrar' ? ' · ' + esc(T.CAL_BORRAR) : ''}</label>`,
    )
    .join('')
  const cuerpo =
    costo != null
      ? `<p class="meta">${esc(T.CAL_ORDENAR_IA_BODY.replace('{costo}', costo.toFixed(4)))}</p>`
      : `<div class="gcal-lista">${filas || `<p class="meta">${esc(T.CAL_NADA_ORDENAR)}</p>`}</div>
         ${o?.aviso ? `<p class="meta">${esc(o.aviso)}</p>` : ''}`
  const botones =
    costo != null
      ? `<button type="button" class="boton-vidrio" data-dlg-cancel>${esc(T.CAL_CANCELAR)}</button>
         <button type="button" class="boton-principal" data-testid="gcal-ia-ok">${esc(T.CAL_ORDENAR_IA)}</button>`
      : `<button type="button" class="boton-vidrio" data-dlg-cancel>${esc(T.CAL_CANCELAR)}</button>
         <button type="button" class="boton-vidrio" data-testid="gcal-ia">${esc(T.CAL_ORDENAR_IA)}</button>
         <button type="button" class="boton-principal" data-testid="gcal-aplicar" ${filas ? '' : 'disabled'}>${esc(T.CAL_APLICAR)}</button>`
  return `<div class="dialogo-fondo" data-testid="dlg-ordenar" role="dialog">
    <div class="dialogo-vidrio">
      <h2 class="titulo-seccion">${esc(costo != null ? T.CAL_ORDENAR_IA_TIT : T.CAL_PROPUESTAS)}</h2>
      ${cuerpo}
      <div class="dialogo-acc">${botones}</div>
    </div>
  </div>`
}

/**
 * Flujo de Ordenar: propuestas locales → (opcional) Ordenar con IA con confirmación de costo → aplicar marcadas.
 * Los borrados piden un último «¿Sí?».
 */
export async function abrirOrdenarCalendario(o: {
  api: Api
  host: HTMLElement
  cerrar: () => void
  toast: (m: string) => void
  pintar: () => Promise<void>
}): Promise<void> {
  const pintarDlg = (html: string) => {
    o.host.innerHTML = html
    o.host.querySelector('[data-dlg-cancel]')?.addEventListener('click', o.cerrar)
  }
  const cargar = async (conIa: boolean, confirmado: boolean): Promise<OrdenGcalPanel> => o.api.gcalOrdenar(conIa, confirmado)

  const actual = await cargar(false, false)
  const mostrarLista = (r: OrdenGcalPanel) => {
    pintarDlg(renderDialogoOrdenar(r, null))
    o.host.querySelector('[data-testid="gcal-ia"]')?.addEventListener('click', () => {
      void (async () => {
        const previa = await cargar(true, false)
        if (previa.aviso) {
          o.toast(previa.aviso)
          return
        }
        pintarDlg(renderDialogoOrdenar(previa, previa.costo))
        o.host.querySelector('[data-testid="gcal-ia-ok"]')?.addEventListener('click', () => {
          void (async () => {
            const con = await cargar(true, true)
            mostrarLista(con)
          })()
        })
      })()
    })
    o.host.querySelector('[data-testid="gcal-aplicar"]')?.addEventListener('click', () => {
      const marcadas = [...o.host.querySelectorAll<HTMLInputElement>('[data-gcal-prop]')].filter((c) => c.checked)
      const ids = marcadas.map((c) => c.dataset.gcalProp ?? '').filter(Boolean)
      const hayBorrado = marcadas.some((c) => c.dataset.accion === 'borrar')
      if (ids.length === 0) return
      if (hayBorrado && !window.confirm(T.CAL_BORRAR_TIT)) return
      void (async () => {
        const n = await o.api.gcalAplicar(ids)
        o.cerrar()
        o.toast(T.CAL_APLIQUE.replace('{n}', String(n)))
        await o.pintar()
      })()
    })
  }
  mostrarLista(actual)
}
