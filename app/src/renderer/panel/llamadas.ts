/**
 * Notas de una grabación en el panel (Grabaciones): transcribir, "Mis notas", resumen con Lexa,
 * tareas, exportar y ver la transcripción. El audio largo se parte en trozos WAV aquí, en la renderer.
 */
import type { NotasPanel, ResultadoNotasPanel } from '../../shared/ipc'
import { T } from '../../core/textos'
import { codificarWav16, mezclarMuestras, planTrozos, RATE_TRANSCRIPCION } from '../../core/llamadasAudio'
import { mdAHtml } from '../../core/llamadasExportar'
import { mensajeSeguimiento, paraMiIa } from '../../core/seguimiento'
import { escapeAttr, escapeHtml, toast } from './secciones'

type Api = Window['lexa']

function textoDe(n: NotasPanel): string {
  return n.transcripcion ? n.transcripcion.map((s) => `${s.marca} ${s.quien ? `${s.quien}: ` : ''}${s.texto}`).join('\n') : ''
}

function seccionTareas(n: NotasPanel): string {
  if (!n.tareas.length) return `<p class="meta">${escapeHtml(T.NOTAS_SIN_TAREAS)}</p>`
  const pendientes = n.tareas.some((t) => !t.agregada)
  const filas = n.tareas
    .map(
      (t) => `<label class="notas-tarea">
        <input type="checkbox" data-notas-tarea="${t.id}"${t.hecha ? ' checked' : ''} />
        <span class="${t.hecha ? 'tachada' : ''}">${escapeHtml(t.texto)}</span>
        ${t.responsable ? `<span class="meta">${escapeHtml(t.responsable)}</span>` : ''}
        ${t.agregada ? `<span class="meta">✓ ${escapeHtml(T.LLAM_AGREGAR_TAREAS)}</span>` : ''}
      </label>`,
    )
    .join('')
  return `${filas}
    ${pendientes ? `<button type="button" class="boton-vidrio" data-notas-agregar>${escapeHtml(T.LLAM_AGREGAR_TAREAS)}</button>` : ''}`
}

/** HTML de la sección de notas de una grabación. */
export function renderNotasGrab(n: NotasPanel): string {
  const hayTrans = Boolean(n.transcripcion?.length)
  const sinVoz = n.estado === 'sin_voz'
  const resumen = n.resumen
    ? `<h3 class="notas-tit">${escapeHtml(T.NOTAS_LEXA)}</h3>
       <div class="notas-resumen" data-testid="notas-resumen">${mdAHtml(n.resumen)}</div>
       ${n.decisiones.length ? `<h4 class="notas-sub">${escapeHtml(T.LLAM_DECISIONES)}</h4><ul>${n.decisiones.map((d) => `<li>${escapeHtml(d)}</li>`).join('')}</ul>` : ''}
       <h4 class="notas-sub">${escapeHtml(T.LLAM_TAREAS)}</h4>
       <div data-testid="notas-tareas">${seccionTareas(n)}</div>`
    : ''
  const trans = hayTrans
    ? `<details class="notas-trans" data-testid="notas-trans">
         <summary>${escapeHtml(T.NOTAS_VER_TRANS)}</summary>
         ${n.dosPistas ? '' : `<p class="meta">${escapeHtml(T.LLAM_SIN_QUIEN)}</p>`}
         <pre class="notas-texto">${escapeHtml(textoDe(n))}</pre>
       </details>`
    : ''
  const estado = n.error
    ? `<p class="aviso-error" data-testid="notas-estado">${escapeHtml(n.error)}</p>`
    : sinVoz
      ? `<p class="meta" data-testid="notas-estado">${escapeHtml(T.LLAM_SIN_VOZ)}</p>`
      : `<p class="meta" data-testid="notas-estado"></p>`
  return `<div class="notas-grab" data-testid="notas-grab" data-grab-id="${n.grabacionId}">
    <div class="acciones-nota notas-acciones">
      <button type="button" class="boton-principal" data-notas-transcribir${hayTrans ? ' disabled' : ''}>${escapeHtml(T.LLAM_TRANSCRIBIR)}</button>
      <button type="button" class="boton-vidrio" data-notas-resumir${hayTrans ? '' : ' disabled'} title="${escapeAttr(n.iaLista ? '' : T.LLAM_ERR_SIN_IA)}">${escapeHtml(n.resumen ? T.NOTAS_RERESUMIR : T.NOTAS_RESUMIR)}</button>
      ${
        hayTrans
          ? `<button type="button" class="boton-vidrio" data-notas-para-ia data-testid="notas-para-ia">${escapeHtml(T.CONV_PARA_IA)}</button>
             <button type="button" class="boton-vidrio" data-notas-seguimiento data-testid="notas-seguimiento" title="${escapeAttr(T.SEGUIMIENTO_TIP)}"${mensajeSeguimiento('', n) ? '' : ' disabled'}>${escapeHtml(T.SEGUIMIENTO_BTN)}</button>`
          : ''
      }
      <button type="button" class="boton-vidrio" data-notas-md>${escapeHtml(T.LLAM_EXPORTAR_MD)}</button>
      <button type="button" class="boton-vidrio" data-notas-pdf>${escapeHtml(T.LLAM_EXPORTAR_PDF)}</button>
    </div>
    <p class="meta">${escapeHtml(T.LLAM_TRANS_AVISO)} ${escapeHtml(T.LLAM_RESUMIR_AVISO)}</p>
    ${estado}
    <h3 class="notas-tit">${escapeHtml(T.NOTAS_MIS)}</h3>
    <textarea class="notas-mis" data-testid="notas-mis" rows="5" placeholder="${escapeAttr(T.NOTAS_MIS_PLACEHOLDER)}">${escapeHtml(n.misNotas)}</textarea>
    ${resumen}
    ${trans}
  </div>`
}

async function decodificar(bytes: Uint8Array): Promise<Float32Array> {
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  const ctx = new AudioContext()
  let decodificado: AudioBuffer
  try {
    decodificado = await ctx.decodeAudioData(ab)
  } finally {
    void ctx.close()
  }
  const largo = Math.max(1, Math.ceil(decodificado.duration * RATE_TRANSCRIPCION))
  const off = new OfflineAudioContext(1, largo, RATE_TRANSCRIPCION)
  const src = off.createBufferSource()
  src.buffer = decodificado
  src.connect(off.destination)
  src.start(0)
  const salida = await off.startRendering()
  return salida.getChannelData(0)
}

let urlMezcla: string | null = null

/**
 * Reproductor de una grabación en dos pistas: suena "Yo" y "Otra persona" a la vez. Se mezcla aquí
 * (16 kHz mono) y se pone como blob WAV en el <audio>. Si falta una pista, no toca nada.
 */
export async function reproducirMezcla(api: Api, id: number, audio: HTMLAudioElement): Promise<void> {
  const [yo, otra] = await Promise.all([api.audioGrabacion(id), api.audioGrabacion(id, 'otra')])
  if (!yo || !otra) return
  const mezcla = mezclarMuestras(await decodificar(yo), await decodificar(otra))
  const url = URL.createObjectURL(new Blob([codificarWav16(mezcla).buffer as ArrayBuffer], { type: 'audio/wav' }))
  if (urlMezcla) URL.revokeObjectURL(urlMezcla)
  urlMezcla = url
  audio.src = url
}

/** Transcribe en la renderer: el audio corto va entero; el largo se parte en trozos WAV. */
export async function transcribir(
  api: Api,
  id: number,
  onProgreso: (hecho: number, total: number) => void,
  confirmado = false,
): Promise<ResultadoNotasPanel> {
  const r = await api.transcribirGrabacion(id, confirmado)
  if (r.pideConfirmar) {
    const usd = (r.costoEstimado ?? 0).toFixed(2).replace('.', ',')
    if (!window.confirm(T.LLAM_COSTO_CONFIRMAR.replace('{usd}', usd))) return { ok: false, error: T.LLAM_COSTO_CANCELADO }
    return transcribir(api, id, onProgreso, true)
  }
  if (!r.ok || !r.necesitaTrozos) return r
  const yo = await api.audioGrabacion(id)
  if (!yo) return { ok: false, error: T.LLAM_ERR_TRANS }
  // Dos pistas: primero "Yo" y luego "Otra persona". Cada una se decodifica por separado (memoria).
  const otra = await api.audioGrabacion(id, 'otra')
  const pistas: Array<{ pista: 'yo' | 'otra'; bytes: Uint8Array }> = [{ pista: 'yo', bytes: yo }]
  if (otra) pistas.push({ pista: 'otra', bytes: otra })
  // Total de trozos entre todas las pistas (decodifica cada una para medirla y la suelta).
  let total = 0
  for (const p of pistas) total += planTrozos((await decodificar(p.bytes)).length / RATE_TRANSCRIPCION).length
  let ultimo: ResultadoNotasPanel = { ok: false, error: T.LLAM_ERR_TRANS }
  let indice = 0
  for (const p of pistas) {
    const muestras = await decodificar(p.bytes)
    for (const t of planTrozos(muestras.length / RATE_TRANSCRIPCION)) {
      onProgreso(indice, total)
      const ini = Math.round(t.offset * RATE_TRANSCRIPCION)
      const fin = Math.min(muestras.length, ini + Math.round(t.duracion * RATE_TRANSCRIPCION))
      const wav = codificarWav16(muestras.subarray(ini, fin))
      ultimo = await api.enviarTrozoGrabacion(id, indice, total, t.offset, wav.buffer as ArrayBuffer, p.pista)
      if (!ultimo.ok) return ultimo
      indice++
    }
  }
  return ultimo
}

/** Monta las notas en el slot de la página de grabaciones y conecta sus botones. */
export async function montarNotasGrab(slot: HTMLElement, api: Api, id: number): Promise<void> {
  const n = await api.notasGrabacion(id)
  pintar(slot, api, n)
}

function pintar(slot: HTMLElement, api: Api, n: NotasPanel): void {
  slot.innerHTML = renderNotasGrab(n)
  const id = n.grabacionId
  const estado = (msg: string, error = false) => {
    const el = slot.querySelector<HTMLElement>('[data-testid="notas-estado"]')
    if (!el) return
    el.textContent = msg
    el.className = error ? 'aviso-error' : 'meta'
  }
  const ocupado = (on: boolean) => {
    slot.querySelectorAll<HTMLButtonElement>('button').forEach((b) => (b.disabled = on))
  }

  let guardado: number | undefined
  const mis = slot.querySelector<HTMLTextAreaElement>('[data-testid="notas-mis"]')
  const guardarMis = async () => {
    if (!mis) return
    await api.guardarMisNotas(id, mis.value)
    estado(T.LLAM_NOTAS_GUARDADAS)
  }
  mis?.addEventListener('input', () => {
    window.clearTimeout(guardado)
    guardado = window.setTimeout(() => void guardarMis(), 700)
  })
  mis?.addEventListener('blur', () => {
    window.clearTimeout(guardado)
    void guardarMis()
  })

  slot.querySelector('[data-notas-transcribir]')?.addEventListener('click', () => {
    void (async () => {
      ocupado(true)
      estado(T.LLAM_TRANSCRIBIENDO.replace('{hecho}', '0').replace('{total}', '…'))
      const r = await transcribir(api, id, (hecho, total) => {
        estado(T.LLAM_TRANSCRIBIENDO.replace('{hecho}', String(hecho + 1)).replace('{total}', String(total)))
      })
      if (!r.ok || !r.notas) {
        const actual = await api.notasGrabacion(id)
        pintar(slot, api, actual)
        const el = slot.querySelector<HTMLElement>('[data-testid="notas-estado"]')
        if (el) el.textContent = r.error || T.LLAM_ERR_TRANS
        return
      }
      pintar(slot, api, r.notas)
      if (r.notas.estado === 'transcrita') toast(T.LLAM_TRANS_LISTA)
    })()
  })

  slot.querySelector('[data-notas-resumir]')?.addEventListener('click', () => {
    void (async () => {
      ocupado(true)
      estado(T.LLAM_RESUMIENDO)
      const r = await api.resumirGrabacion(id)
      if (!r.ok || !r.notas) {
        pintar(slot, api, await api.notasGrabacion(id))
        const el = slot.querySelector<HTMLElement>('[data-testid="notas-estado"]')
        if (el) el.textContent = r.error || T.LLAM_RESUMEN_VACIO
        return
      }
      pintar(slot, api, r.notas)
    })()
  })

  slot.querySelectorAll<HTMLInputElement>('[data-notas-tarea]').forEach((chk) => {
    chk.addEventListener('change', () => {
      void api.marcarTareaGrabacion(id, Number(chk.getAttribute('data-notas-tarea')), chk.checked)
    })
  })

  slot.querySelector('[data-notas-agregar]')?.addEventListener('click', () => {
    void (async () => {
      const ids = n.tareas.filter((t) => !t.agregada).map((t) => t.id)
      const r = await api.agregarTareasGrabacion(id, ids)
      if (r.notas) pintar(slot, api, r.notas)
      toast(T.LLAM_TAREAS_AGREGADAS.replace('{n}', String(r.agregadas ?? 0)))
    })()
  })

  const copiar = (armar: (titulo: string) => string | null) => {
    const titulo = document.querySelector<HTMLInputElement>('[data-testid="grab-titulo"]')?.value.trim() || T.PANEL_GRABACIONES
    const texto = armar(titulo)
    if (!texto) return
    void api.copiarTexto(texto).then(() => toast(T.CONV_COPIADO))
  }
  slot.querySelector('[data-notas-para-ia]')?.addEventListener('click', () => copiar((t) => paraMiIa(t, n)))
  slot.querySelector('[data-notas-seguimiento]')?.addEventListener('click', () => copiar((t) => mensajeSeguimiento(t, n)))

  const exportar = (formato: 'md' | 'pdf') => {
    void (async () => {
      const p = await api.exportarNotasGrabacion(id, formato)
      toast(p ? T.PANEL_EXPORTADO.replace('{ruta}', p) : T.PANEL_CANCELADO)
    })()
  }
  slot.querySelector('[data-notas-md]')?.addEventListener('click', () => exportar('md'))
  slot.querySelector('[data-notas-pdf]')?.addEventListener('click', () => exportar('pdf'))
}
