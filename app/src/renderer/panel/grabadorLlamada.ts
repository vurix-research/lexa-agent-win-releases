/**
 * Captura de una llamada o clase en la renderer: micrófono (getUserMedia) y audio del sistema
 * (getDisplayMedia con loopback que concede main). Dos MediaRecorder, una pista cada uno.
 * Sin Electron ni DOM directo: los medios entran por `deps`, así se prueba con fakes.
 */

export type RecorderLike = {
  readonly state: string
  start(): void
  stop(): void
  ondataavailable: ((e: { data: Blob }) => void) | null
  onstop: (() => void) | null
  onerror: (() => void) | null
}

export type MediosDeps = {
  getUserMedia: (c: { audio: boolean }) => Promise<MediaStream>
  getDisplayMedia: (c: { audio: boolean; video: boolean }) => Promise<MediaStream>
  nuevoStream: (tracks: MediaStreamTrack[]) => MediaStream
  crearRecorder: (stream: MediaStream, mime: string) => RecorderLike
  mimeSoportado: (mime: string) => boolean
}

export type ResultadoCaptura = {
  /** Pista del micrófono ("Yo"). */
  yo: Blob
  /** Pista del sistema ("Otra persona"); null si no hubo audio del sistema. */
  otra: Blob | null
  mime: string
  conSistema: boolean
}

export type GrabadorLlamada = {
  /** Abre el micrófono y, si se puede, el audio del sistema. Devuelve si hay pista de sistema. */
  iniciar(): Promise<{ conSistema: boolean }>
  /** Para ambas pistas y devuelve los audios. */
  detener(): Promise<ResultadoCaptura>
}

function elegirMime(deps: MediosDeps): string {
  return deps.mimeSoportado('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm'
}

/** Para una pista y espera sus últimos datos. Si ya estaba parada, devuelve lo que tiene. */
function parar(rec: RecorderLike, chunks: Blob[], mime: string): Promise<Blob> {
  return new Promise((resolve) => {
    const cerrar = () => resolve(new Blob(chunks, { type: mime }))
    rec.onstop = cerrar
    rec.onerror = cerrar
    if (rec.state === 'inactive') cerrar()
    else rec.stop()
  })
}

export function crearGrabadorLlamada(deps: MediosDeps): GrabadorLlamada {
  let streams: MediaStream[] = []
  let recMic: RecorderLike | null = null
  let recSis: RecorderLike | null = null
  let chunksMic: Blob[] = []
  let chunksSis: Blob[] = []
  let mime = ''

  const liberar = () => {
    for (const s of streams) s.getTracks().forEach((t) => t.stop())
    streams = []
  }

  return {
    async iniciar() {
      mime = elegirMime(deps)
      const mic = await deps.getUserMedia({ audio: true })
      streams = [mic]
      let sis: MediaStream | null = null
      try {
        sis = await deps.getDisplayMedia({ audio: true, video: true })
      } catch {
        sis = null
      }
      // El video no hace falta: se corta de una. Sin audio del sistema, se graba solo el micrófono.
      sis?.getVideoTracks().forEach((t) => t.stop())
      const audioSis = sis?.getAudioTracks() ?? []
      if (sis) streams.push(sis)
      const conSistema = audioSis.length > 0
      chunksMic = []
      chunksSis = []
      recMic = deps.crearRecorder(deps.nuevoStream(mic.getAudioTracks()), mime)
      recMic.ondataavailable = (e) => {
        if (e.data.size) chunksMic.push(e.data)
      }
      recMic.start()
      if (conSistema) {
        recSis = deps.crearRecorder(deps.nuevoStream([audioSis[0]!]), mime)
        recSis.ondataavailable = (e) => {
          if (e.data.size) chunksSis.push(e.data)
        }
        recSis.start()
      } else {
        recSis = null
      }
      return { conSistema }
    },

    async detener() {
      if (!recMic) throw new Error('no hay grabación en curso')
      const yo = await parar(recMic, chunksMic, mime)
      const otra = recSis ? await parar(recSis, chunksSis, mime) : null
      const conSistema = otra !== null && otra.size > 0
      recMic = null
      recSis = null
      liberar()
      return { yo, otra: conSistema ? otra : null, mime, conSistema }
    },
  }
}
