import './pildora.css'
import type { PildoraEstado } from '../../shared/ipc'
import { T, IDIOMA_ACTUAL } from '../../core/textos'

document.documentElement.lang = IDIOMA_ACTUAL

const app = document.getElementById('app')!
app.innerHTML = `
  <div class="pildora" data-testid="pildora">
    <div class="punto-rojo idle" data-testid="punto"></div>
    <div class="texto">
      <div class="titulo" data-testid="titulo">${T.VENTANA}</div>
      <div class="aviso" data-testid="aviso">${T.PILDORA_LISTO}</div>
    </div>
    <button type="button" class="boton-detener" data-testid="cancelar" hidden>${T.TECLA_ESC}</button>
  </div>
`

const titulo = app.querySelector('[data-testid="titulo"]') as HTMLElement
const aviso = app.querySelector('[data-testid="aviso"]') as HTMLElement
const punto = app.querySelector('[data-testid="punto"]') as HTMLElement
const btn = app.querySelector('[data-testid="cancelar"]') as HTMLButtonElement

let media: MediaRecorder | null = null
let chunks: BlobPart[] = []
let stream: MediaStream | null = null
let enviando = false

function aplicarTema(tema: PildoraEstado['tema']): void {
  const oscuro =
    tema === 'oscuro' ||
    (tema === 'sistema' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('tema-oscuro', oscuro)
}

function pintar(e: PildoraEstado): void {
  aplicarTema(e.tema)
  titulo.textContent = e.titulo
  aviso.textContent = e.aviso || (e.grabando ? T.PILDORA_ESC_CANCELA : '')
  punto.classList.toggle('idle', !e.grabando)
  btn.hidden = !e.cancelable
}

btn.addEventListener('click', () => {
  window.lexa?.cancelarDictado()
  void detener(true)
})

async function iniciarGrabacion(): Promise<void> {
  if (media) return
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    chunks = []
    const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : 'audio/webm'
    media = new MediaRecorder(stream, { mimeType: mime })
    media.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data)
    }
    media.start(250)
  } catch {
    aviso.textContent = T.PILDORA_SIN_MIC
  }
}

async function detener(cancelar: boolean): Promise<void> {
  if (enviando) return
  const rec = media
  media = null
  if (rec && rec.state !== 'inactive') {
    await new Promise<void>((resolve) => {
      rec.onstop = () => resolve()
      try {
        rec.stop()
      } catch {
        resolve()
      }
    })
  }
  if (stream) {
    for (const t of stream.getTracks()) t.stop()
    stream = null
  }
  if (cancelar) {
    chunks = []
    return
  }
  if (!window.lexa) return
  enviando = true
  try {
    if (chunks.length === 0) {
      const empty = new Uint8Array([0]).buffer
      await window.lexa.enviarAudio(empty, 'audio/webm')
    } else {
      const blob = new Blob(chunks, { type: 'audio/webm' })
      chunks = []
      const buf = await blob.arrayBuffer()
      await window.lexa.enviarAudio(buf, blob.type || 'audio/webm')
    }
  } finally {
    enviando = false
  }
}

window.lexa?.onPildoraEstado(pintar)
void window.lexa?.getTema().then((t) => aplicarTema(t))

document.addEventListener('lexa:grabacion', ((ev: CustomEvent<{ start?: boolean; cancelar?: boolean }>) => {
  if (ev.detail?.start) void iniciarGrabacion()
  else void detener(Boolean(ev.detail?.cancelar))
}) as EventListener)

;(window as unknown as { __pildoraReady?: boolean }).__pildoraReady = true
