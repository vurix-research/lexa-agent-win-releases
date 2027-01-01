/** Aviso de versión nueva y fila «Buscar actualizaciones» en Ajustes › General. */
import { T } from '../../core/textos'
import type { ActualizacionEstado, LexaApi } from '../../shared/ipc'
import { ACT_BANNER, ACT_BANNER_BOTON, ACT_BUSCAR, ACT_REINICIAR, puedeBuscar, textoActualizacion } from '../../core/actualizaciones'
import { escapeHtml } from './secciones'

type ApiAct = Pick<LexaApi, 'getActualizacion' | 'buscarActualizacion' | 'instalarActualizacion' | 'onActualizacion' | 'getVersion'>

/** Banner arriba del panel: solo cuando la versión nueva ya se descargó. */
export async function montarActualizacion(main: HTMLElement, api: ApiAct): Promise<void> {
  const banner = document.createElement('div')
  banner.className = 'banner-actualizacion'
  banner.dataset.testid = 'banner-actualizacion'
  banner.hidden = true
  banner.setAttribute('role', 'status')
  main.prepend(banner)

  const pintar = (e: ActualizacionEstado): void => {
    banner.hidden = e.estado !== 'lista'
    if (e.estado !== 'lista') return
    banner.innerHTML = `<span class="banner-actualizacion-txt">${ACT_BANNER}</span>
      <button type="button" class="boton-vidrio" data-testid="actualizar-reiniciar">${ACT_BANNER_BOTON}</button>`
    banner.querySelector('[data-testid="actualizar-reiniciar"]')?.addEventListener('click', () => {
      void api.instalarActualizacion()
    })
  }
  api.onActualizacion(pintar)
  pintar(await api.getActualizacion())
}

/** Llena el slot de Ajustes › General (no hace nada en otras categorías). */
export async function llenarSlotActualizacion(raiz: HTMLElement, api: ApiAct): Promise<void> {
  const slot = raiz.querySelector('[data-testid="actualizacion-ajustes-slot"]') as HTMLElement | null
  if (!slot) return
  const version = await api.getVersion()

  const pintar = (e: ActualizacionEstado): void => {
    const lista = e.estado === 'lista'
    const boton = lista ? ACT_REINICIAR : ACT_BUSCAR
    const deshabilitado = lista ? false : !puedeBuscar(e)
    slot.innerHTML = `<section class="tarjeta" data-testid="actualizacion-ajustes">
      <div class="fila-ajustes">
        <div class="fila-ajustes-col">
          <div class="fila-ajustes-tit">${T.PANEL_ACTUALIZACIONES}</div>
          <div class="fila-ajustes-sub" data-testid="actualizacion-estado">${escapeHtml(textoActualizacion({ ...e, version: e.version || version }))}</div>
        </div>
        <div class="fila-ajustes-ctl">
          <button type="button" class="boton-vidrio" data-testid="buscar-actualizacion"${deshabilitado ? ' disabled' : ''}>${boton}</button>
        </div>
      </div>
    </section>`
    slot.querySelector('[data-testid="buscar-actualizacion"]')?.addEventListener('click', () => {
      if (lista) void api.instalarActualizacion()
      else void api.buscarActualizacion()
    })
  }

  const cancelar = api.onActualizacion((e) => {
    if (!slot.isConnected) {
      cancelar()
      return
    }
    pintar(e)
  })
  pintar(await api.getActualizacion())
}
