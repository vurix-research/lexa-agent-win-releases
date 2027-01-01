/** Ajustes › Conexiones: tres bloques (Oído, Cerebro, Voz) más el calendario, un botón «Conectar» y un «?». */
import type { ConectarPedido, ConexionesEstado, LexaApi } from '../../shared/ipc'
import { nombreServicio, pasosClave, SERVICIOS, urlClave, type Rol } from '../../core/conexiones'
import { T } from '../../core/textos'
import { URL_DEFECTO_LOCAL } from '../../shared/proveedores'

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Lo que se ve abierto. Queda entre repintados de la página. */
const vista = {
  abierto: null as Rol | null,
  servicio: '',
  ayuda: false,
  otraClave: false,
  mensaje: {} as Partial<Record<Rol, string>>,
  modelos: undefined as string[] | null | undefined,
}

const ROLES: Rol[] = ['oido', 'cerebro', 'voz']
const titulo = (r: Rol) => ({ oido: T.CON_GROQ, cerebro: T.CON_IA, voz: T.CON_XAI })[r]
const detalle = (r: Rol) => ({ oido: T.CON_GROQ_DET, cerebro: T.CON_IA_DET, voz: T.CON_XAI_DET })[r]
const dato = (s: string): string =>
  ({ gemini: T.IA_DATO_GEMINI, anthropic: T.IA_DATO_CLAUDE, openai: T.IA_DATO_OPENAI, openrouter: T.IA_DATO_OPENROUTER })[s] ?? ''

function boton(accion: string, texto: string, clase = 'boton-vidrio', extra = ''): string {
  return `<button type="button" class="${clase}" data-con="${accion}" data-testid="con-${accion}"${extra}>${esc(texto)}</button>`
}

function campo(testid: string, placeholder: string, tipo = 'text', valor = ''): string {
  return `<input class="campo-clave" data-testid="${testid}" type="${tipo}" autocomplete="off" spellcheck="false" placeholder="${esc(placeholder)}" value="${esc(valor)}" />`
}

function cuerpoServicio(rol: Rol, e: ConexionesEstado): string {
  const s = vista.servicio
  const nombre = nombreServicio(rol, s)
  if (s === 'compu') return `<div class="meta">${esc(T.COMPU_VOZ_DET)}</div><div class="fila-botones">${boton('conectar', T.COMPU_USAR, 'boton-principal')}</div>`
  if (s === 'ollama') {
    const m = vista.modelos
    const lista =
      m === undefined
        ? `<div class="meta">${esc(T.OLLAMA_BUSCANDO)}</div>`
        : !m?.length
          ? `<div class="meta">${esc(m ? T.OLLAMA_SIN_MODELO : T.OLLAMA_CERRADO)}</div><div class="fila-botones">${boton('ollama', T.OLLAMA_BUSCAR)}</div>`
          : `<label class="meta">${esc(T.OLLAMA_MODELO)}</label><select class="combo-clave" data-testid="con-modelo">${m
              .map((x) => `<option${x === e.cerebro.modelo ? ' selected' : ''}>${esc(x)}</option>`)
              .join('')}</select><div class="fila-botones">${boton('conectar', T.CARGAR_CLAVE_CONECTAR, 'boton-principal')}</div>`
    return `<div class="meta">${esc(T.COMPU_IA_DET)}</div>${lista}`
  }
  if (s === 'compatible') {
    return `${campo('con-url', URL_DEFECTO_LOCAL, 'text', e.cerebro.servicio === s ? e.cerebro.url : '')}
      ${campo('con-clave', T.IA_CAMPO_CLAVE_OPC, 'password')}
      ${campo('con-modelo', T.IA_MODELO, 'text', e.cerebro.servicio === s ? e.cerebro.modelo : '')}
      <div class="fila-botones">${boton('conectar', T.CARGAR_CLAVE_CONECTAR, 'boton-principal')}</div>`
  }
  if (e.conClave[rol].includes(s) && !vista.otraClave) {
    return `<div class="cuerpo">${esc(T.CON_YA_TENES.replace('{nombre}', nombre))}</div>
      <div class="fila-botones">${boton('usar', T.CON_USAR_ESA, 'boton-principal')}${boton('otra', T.CON_OTRA_CLAVE)}</div>`
  }
  const pasos = vista.ayuda ? `<div class="meta con-pasos" data-testid="con-pasos">${esc(pasosClave(rol, s)).replace(/\n/g, '<br>')}</div>` : ''
  const modelo =
    rol === 'cerebro'
      ? `<details class="mas-opciones"><summary class="meta">${esc(T.IA_AVANZADO)}</summary>${campo('con-modelo', T.IA_MODELO, 'text', e.cerebro.servicio === s ? e.cerebro.modelo : '')}</details>`
      : ''
  return `<div class="fila-botones">
      <span class="cuerpo">${esc(T.CON_PASO_CLAVE.replace('{nombre}', nombre))}</span>
      ${boton('ayuda', '?', 'boton-vidrio con-ayuda', ` aria-label="${esc(T.CON_AYUDA_CLAVE)}" aria-expanded="${vista.ayuda}"`)}
      ${urlClave(s) ? boton('abrir', T.CON_ABRIR.replace('{nombre}', nombre), 'enlace-clave') : ''}
    </div>
    ${pasos}
    <div class="fila-botones con-fila-clave">${campo('con-clave', T.CON_PASO_PEGAR, 'password')}${boton('pegar', T.CON_PEGAR)}${boton('conectar', T.CARGAR_CLAVE_CONECTAR, 'boton-principal')}</div>
    <div class="meta">${esc(T.CON_SE_PRUEBA)}</div>
    ${modelo}`
}

function tarjeta(rol: Rol, e: ConexionesEstado): string {
  const est = e[rol]
  const estado = est.conectado ? T.CON_CONECTADO.replace('{con}', nombreServicio(rol, est.servicio)) : rol === 'voz' ? T.CON_OPCIONAL : T.CON_FALTA
  const abierto = vista.abierto === rol
  const chips = abierto
    ? `<div class="segmento con-chips">${SERVICIOS[rol]
        .map(
          (s) =>
            `<button type="button" class="chip${s === vista.servicio ? ' activo' : ''}" data-con="servicio" data-servicio="${s}" data-testid="con-servicio-${s}">${esc(nombreServicio(rol, s))}${dato(s) ? ` <small>${esc(dato(s))}</small>` : ''}</button>`,
        )
        .join('')}</div>`
    : ''
  const quitar = abierto && est.conectado && est.servicio !== 'compu' ? boton('desconectar', T.CON_DESCONECTAR, 'boton-vidrio boton-peligro') : ''
  const msg = vista.mensaje[rol]
  return `<section class="tarjeta con-tarjeta" data-rol="${rol}" data-testid="con-${rol}">
    <div class="fila-ajustes">
      <div class="fila-ajustes-col">
        <div class="fila-ajustes-tit">${esc(titulo(rol))}</div>
        <div class="fila-ajustes-sub">${esc(detalle(rol))}</div>
        <div class="meta con-estado" data-testid="con-estado-${rol}">${esc(estado)}</div>
      </div>
      <div class="fila-ajustes-ctl">${boton('abrir-bloque', abierto ? T.BTN_CERRAR : est.conectado ? T.CON_CAMBIAR : T.CARGAR_CLAVE_CONECTAR, est.conectado || abierto ? 'boton-vidrio' : 'boton-principal')}</div>
    </div>
    ${abierto ? `${chips}<div class="con-cuerpo">${cuerpoServicio(rol, e)}</div>${quitar ? `<div class="fila-botones">${quitar}</div>` : ''}` : ''}
    ${msg ? `<div class="meta estado-clave" role="status" data-testid="con-mensaje">${esc(msg)}</div>` : ''}
  </section>`
}

/** «?» junto al título: qué son el Oído, el Cerebro y la Voz. Se ve recién al tocarlo. */
export function ayudaComoFunciona(): string {
  const partes = [
    [T.CON_COMO_1_TIT, T.CON_COMO_1],
    [T.CON_COMO_2_TIT, T.CON_COMO_2],
    [T.CON_COMO_3_TIT, T.CON_COMO_3],
  ]
    .map(([t, x]) => `<div class="cuerpo">${esc(t!)}</div><p class="meta">${esc(x!)}</p>`)
    .join('')
  return `<details class="con-como" data-testid="con-como"><summary title="${esc(T.CON_COMO_TIT)}" aria-label="${esc(T.CON_COMO_TIT)}">?</summary>
    <div class="tarjeta con-globo"><div class="fila-ajustes-tit">${esc(T.CON_COMO_TIT)}</div>${partes}</div></details>`
}

export function renderConexiones(e: ConexionesEstado, calendario: boolean): string {
  const faltan = [e.oido.conectado, e.cerebro.conectado].filter((x) => !x).length
  const resumen = !faltan ? T.CON_TODO : faltan === 1 ? T.CON_FALTA_UNA : T.CON_FALTAN.replace('{n}', String(faltan))
  return `<div class="cuerpo" data-testid="con-resumen">${esc(resumen)}</div>
    ${ROLES.map((r) => tarjeta(r, e)).join('')}
    <section class="tarjeta" data-testid="con-calendario"><div class="fila-ajustes">
      <div class="fila-ajustes-col">
        <div class="fila-ajustes-tit">${esc(T.CON_CAL)}</div>
        <div class="fila-ajustes-sub">${esc(T.CON_CAL_DET)}</div>
        <div class="meta">${esc(calendario ? T.PANEL_CONECTADO : T.CON_OPCIONAL)}</div>
      </div>
      <div class="fila-ajustes-ctl">${boton('calendario', calendario ? T.CON_CAMBIAR : T.CARGAR_CLAVE_CONECTAR)}</div>
    </div></section>
    <div class="meta${e.cifradas ? '' : ' aviso-claves-sin-cifrar'}" data-testid="claves-cifrado">${esc(e.cifradas ? T.CLAVES_CIFRADAS : T.CLAVES_SIN_CIFRAR)}</div>`
}

type Deps = { api: LexaApi; irACalendario: () => void }

export async function llenarConexiones(slot: HTMLElement, deps: Deps): Promise<void> {
  const { api } = deps
  const estado = await api.conexionesEstado()
  const ical = await api.icalEstado()
  const g = await api.gcalEstado()
  slot.innerHTML = renderConexiones(estado, ical.conectado || g.conectado)
  const otraVez = () => llenarConexiones(slot, deps)

  const buscarOllama = () => {
    vista.modelos = undefined
    void api.modelosOllama().then((m) => {
      vista.modelos = m
      if (vista.servicio === 'ollama') void otraVez()
    })
  }
  const elegir = (servicio: string) => {
    vista.servicio = servicio
    vista.ayuda = false
    vista.otraClave = false
    if (servicio === 'ollama') buscarOllama()
  }

  slot.querySelectorAll<HTMLButtonElement>('[data-con]').forEach((b) => {
    const rol = (b.closest('[data-rol]')?.getAttribute('data-rol') ?? '') as Rol
    const leer = (id: string) => b.closest('[data-rol]')?.querySelector<HTMLInputElement>(`[data-testid="${id}"]`)?.value.trim() ?? ''
    const conectar = async (conClave: boolean) => {
      const pedido: ConectarPedido = { rol, servicio: vista.servicio, clave: conClave ? leer('con-clave') : '', url: leer('con-url'), modelo: leer('con-modelo') }
      b.disabled = true
      vista.mensaje = { [rol]: T.CONN_PROBANDO }
      const r = await api.conectar(pedido)
      vista.mensaje = { [rol]: r.mensaje }
      if (r.ok) {
        vista.abierto = null
      }
      await otraVez()
    }
    b.addEventListener('click', () => {
      const accion = b.dataset.con
      if (accion === 'calendario') return deps.irACalendario()
      if (accion === 'conectar') return void conectar(true)
      if (accion === 'usar') return void conectar(false)
      if (accion === 'abrir') return void api.abrirPaginaClave(vista.servicio)
      if (accion === 'pegar') {
        return void api.pegarClave().then((t) => {
          const input = b.closest('[data-rol]')?.querySelector<HTMLInputElement>('[data-testid="con-clave"]')
          if (t && input) input.value = t
          else vista.mensaje = { [rol]: T.CON_NADA_COPIADO }
          if (!t) void otraVez()
        })
      }
      if (accion === 'desconectar') {
        const nombre = nombreServicio(rol, estado[rol].servicio)
        if (!window.confirm(`${T.CON_QUITAR_TIT.replace('{nombre}', nombre)}\n\n${T.CON_QUITAR_CLAVE}`)) return
        return void api.desconectar(rol).then(() => {
          vista.abierto = null
          vista.mensaje = { [rol]: T.CON_DESCONECTADO }
          return otraVez()
        })
      }
      if (accion === 'abrir-bloque') {
        vista.mensaje = {}
        if (vista.abierto === rol) vista.abierto = null
        else {
          vista.abierto = rol
          elegir(estado[rol].servicio || SERVICIOS[rol][0]!)
        }
      } else if (accion === 'servicio') {
        vista.mensaje = {}
        elegir(b.dataset.servicio ?? '')
      } else if (accion === 'ayuda') vista.ayuda = !vista.ayuda
      else if (accion === 'otra') vista.otraClave = true
      else if (accion === 'ollama') buscarOllama()
      void otraVez()
    })
  })
}
