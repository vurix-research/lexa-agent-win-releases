/** Ajustes › General: carpeta de Obsidian (cerebro) y botón de escribir el diario. */
import type { LexaApi, PrefsPanel } from '../../shared/ipc'
import { T } from '../../core/textos'

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Control de la fila «Carpeta de Obsidian». Sin carpeta solo muestra «Elegir». */
export function cerebroControl(prefs: PrefsPanel): string {
  const ruta = prefs.cerebroCarpeta
  const etiqueta = ruta ? esc(ruta) : esc(T.OBSIDIAN_NINGUNA)
  const acciones = ruta
    ? `<button type="button" class="boton-vidrio" data-testid="cerebro-quitar">${esc(T.OBSIDIAN_QUITAR)}</button>
       <button type="button" class="boton-vidrio" data-testid="cerebro-diario">${esc(T.DIARIO_ESCRIBIR)}</button>`
    : ''
  return `<div class="fila-botones"><span class="meta" data-testid="cerebro-ruta">${etiqueta}</span>
    <button type="button" class="boton-vidrio" data-testid="cerebro-elegir">${esc(T.OBSIDIAN_ELEGIR)}</button>${acciones}</div>
    <div class="meta" data-testid="cerebro-aviso"></div>
    ${ruta ? interruptorIa(prefs.cerebroIa) : ''}`
}

/** Interruptor «Clasificar notas con IA» (apagado por defecto). */
function interruptorIa(on: boolean): string {
  return `<div class="fila-botones"><button type="button" class="interruptor${on ? ' on' : ''}" data-testid="cerebro-ia" role="switch" aria-checked="${on}" aria-label="${esc(T.CEREBRO_IA)}">
    <span class="interruptor-knob"></span></button><span class="meta">${esc(T.CEREBRO_IA)} · ${esc(T.CEREBRO_IA_DET)}</span></div>`
}

type ApiCerebro = Pick<LexaApi, 'setPrefs' | 'elegirCarpetaCerebro' | 'escribirDiarioHoy'>

/** Conecta los botones de la fila. `alCambiar` recibe las preferencias nuevas para refrescar la página. */
export function enlazarCerebroAjustes(
  pagina: HTMLElement,
  api: ApiCerebro,
  alCambiar: (p: PrefsPanel) => Promise<void>,
): void {
  const aviso = pagina.querySelector<HTMLElement>('[data-testid="cerebro-aviso"]')
  pagina.querySelector('[data-testid="cerebro-elegir"]')?.addEventListener('click', () => {
    void (async () => {
      const ruta = await api.elegirCarpetaCerebro()
      if (!ruta) return
      await alCambiar(await api.setPrefs({ cerebroCarpeta: ruta }))
    })()
  })
  pagina.querySelector('[data-testid="cerebro-quitar"]')?.addEventListener('click', () => {
    void (async () => {
      await alCambiar(await api.setPrefs({ cerebroCarpeta: '' }))
    })()
  })
  pagina.querySelector('[data-testid="cerebro-ia"]')?.addEventListener('click', () => {
    void (async () => {
      const on = pagina.querySelector('[data-testid="cerebro-ia"]')?.classList.contains('on') ?? false
      await alCambiar(await api.setPrefs({ cerebroIa: !on }))
    })()
  })
  pagina.querySelector('[data-testid="cerebro-diario"]')?.addEventListener('click', () => {
    void (async () => {
      const r = await api.escribirDiarioHoy()
      if (aviso) aviso.textContent = r.texto
    })()
  })
}
