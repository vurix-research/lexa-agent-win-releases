/** Nota rápida (Ctrl+N y paleta): texto libre que va al Inbox de Obsidian. Con IA, propone título, etiquetas y carpeta. */
import type { LexaApi, PropuestaNotaPanel } from '../../shared/ipc'
import { T } from '../../core/textos'

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export type OpcionesNotaRapida = {
  /** Muestra el botón «Ordenar con IA» (pref cerebroIa encendida). */
  iaVisible: boolean
  /** Sin carpeta de Obsidian: avisa y no deja guardar. */
  sinCarpeta: boolean
}

export function notaRapidaHtml(opts: OpcionesNotaRapida): string {
  const ia = opts.iaVisible
    ? `<button type="button" class="boton-vidrio" data-testid="nota-rapida-ordenar">${esc(T.NOTA_RAPIDA_ORDENAR)}</button>`
    : ''
  const aviso = opts.sinCarpeta ? esc(T.OBSIDIAN_SIN_CARPETA) : ''
  return `<div class="buscar-fondo" data-testid="nota-rapida" role="dialog">
    <div class="buscar-vidrio nota-rapida">
      <h2 class="nota-rapida-tit">${esc(T.NOTA_RAPIDA_TIT)}</h2>
      <p class="meta">${esc(T.NOTA_RAPIDA_DET)}</p>
      <textarea class="nota-rapida-texto" data-testid="nota-rapida-texto" rows="6" placeholder="${esc(T.NOTA_RAPIDA_PLACEHOLDER)}"></textarea>
      <div class="meta" data-testid="nota-rapida-propuesta"></div>
      <div class="fila-botones">
        ${ia}
        <button type="button" class="boton-vidrio" data-testid="nota-rapida-cancelar">${esc(T.BTN_CANCELAR)}</button>
        <button type="button" class="boton-vidrio" data-testid="nota-rapida-guardar"${opts.sinCarpeta ? ' disabled' : ''}>${esc(T.NOTA_RAPIDA_GUARDAR)}</button>
      </div>
      <div class="meta" data-testid="nota-rapida-aviso">${aviso}</div>
    </div>
  </div>`
}

function textoPropuesta(p: PropuestaNotaPanel): string {
  return T.NOTA_RAPIDA_PROPUESTA.replace('{titulo}', () => p.titulo)
    .replace('{carpeta}', () => p.carpeta)
    .replace('{etiquetas}', () => p.etiquetas.join(', ') || '—')
}

/**
 * Conecta la nota rápida. La propuesta de la IA solo vale para el texto con el que se pidió:
 * si la persona lo cambia, se descarta y se guarda como nota normal.
 */
export function enlazarNotaRapida(
  host: HTMLElement,
  api: Pick<LexaApi, 'guardarNotaCerebro' | 'ordenarNotaCerebro'>,
  cerrar: () => void,
): void {
  const area = host.querySelector<HTMLTextAreaElement>('[data-testid="nota-rapida-texto"]')
  const propuestaEl = host.querySelector<HTMLElement>('[data-testid="nota-rapida-propuesta"]')
  const aviso = host.querySelector<HTMLElement>('[data-testid="nota-rapida-aviso"]')
  const btnGuardar = host.querySelector<HTMLButtonElement>('[data-testid="nota-rapida-guardar"]')
  const btnIa = host.querySelector<HTMLButtonElement>('[data-testid="nota-rapida-ordenar"]')
  let propuesta: { texto: string; prop: PropuestaNotaPanel } | null = null

  area?.focus()
  area?.addEventListener('input', () => {
    propuesta = null
    if (propuestaEl) propuestaEl.textContent = ''
  })
  host.querySelector('[data-testid="nota-rapida-cancelar"]')?.addEventListener('click', () => cerrar())
  host.querySelector('.buscar-fondo')?.addEventListener('click', (e) => {
    if (e.target === host.querySelector('.buscar-fondo')) cerrar()
  })

  btnIa?.addEventListener('click', () => {
    void (async () => {
      const texto = area?.value ?? ''
      btnIa.disabled = true
      try {
        const r = await api.ordenarNotaCerebro(texto)
        if (!r.ok || !r.propuesta) {
          if (aviso) aviso.textContent = r.texto
          propuesta = null
          return
        }
        propuesta = { texto, prop: r.propuesta }
        if (propuestaEl) propuestaEl.textContent = textoPropuesta(r.propuesta)
        if (aviso) aviso.textContent = ''
      } finally {
        btnIa.disabled = false
      }
    })()
  })

  btnGuardar?.addEventListener('click', () => {
    void (async () => {
      const texto = area?.value ?? ''
      const prop = propuesta && propuesta.texto === texto ? propuesta.prop : null
      btnGuardar.disabled = true
      try {
        const r = await api.guardarNotaCerebro(texto, prop)
        if (r.ok) {
          cerrar()
          return
        }
        if (aviso) aviso.textContent = r.texto
      } finally {
        btnGuardar.disabled = false
      }
    })()
  })
}
