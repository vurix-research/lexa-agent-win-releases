import { describe, expect, it } from 'vitest'
import { combinarPistas, etiquetasHablante } from '../../src/core/llamadasPistas'
import {
  estadoInicial,
  segundosGrabados,
  transicionGrabacion,
  type EstadoGrabacion,
} from '../../src/core/grabacionLlamadaEstado'
import {
  crearGrabadorLlamada,
  type MediosDeps,
  type RecorderLike,
} from '../../src/renderer/panel/grabadorLlamada'
import { ES } from '../../src/core/textos'
import { EN as ENTEXTOS } from '../../src/core/textosEn'

describe('etiquetas de hablante', () => {
  it('usa Yo / Otra persona en es y Me / Other person en en', () => {
    expect(etiquetasHablante(ES)).toEqual({ yo: 'Yo', otra: 'Otra persona' })
    expect(etiquetasHablante(ENTEXTOS)).toEqual({ yo: 'Me', otra: 'Other person' })
  })
})

describe('combinarPistas', () => {
  const et = { yo: 'Yo', otra: 'Otra persona' }

  it('intercala por tiempo y pone quien habló en cada segmento', () => {
    const out = combinarPistas(
      [{ t: 5, quien: '', texto: 'hola  che' }, { t: 0, quien: '', texto: 'buenas' }],
      [{ t: 2, quien: '', texto: '  respondo ' }],
      et,
    )
    expect(out.map((s) => [s.t, s.quien, s.texto])).toEqual([
      [0, 'Yo', 'buenas'],
      [2, 'Otra persona', 'respondo'],
      [5, 'Yo', 'hola che'],
    ])
    expect(out[1]?.marca).toBe('00:02')
  })

  it('en empate de tiempo va primero Yo', () => {
    const out = combinarPistas([{ t: 3, quien: '', texto: 'yo' }], [{ t: 3, quien: '', texto: 'otra' }], et)
    expect(out.map((s) => s.quien)).toEqual(['Yo', 'Otra persona'])
  })

  it('descarta segmentos vacíos y tolera listas nulas', () => {
    expect(combinarPistas(null, [{ t: 1, quien: '', texto: '   ' }], et)).toEqual([])
    expect(combinarPistas(undefined, [{ t: 1, quien: '', texto: 'x' }], et)).toHaveLength(1)
  })

  it('con etiquetas en inglés sale Me / Other person', () => {
    const out = combinarPistas([{ t: 0, quien: '', texto: 'a' }], [{ t: 1, quien: '', texto: 'b' }], etiquetasHablante(ENTEXTOS))
    expect(out.map((s) => s.quien)).toEqual(['Me', 'Other person'])
  })
})

describe('máquina de estados de la grabación', () => {
  it('pide consentimiento la primera vez y después no', () => {
    let s = estadoInicial()
    s = transicionGrabacion(s, { tipo: 'pedir' })
    expect(s.fase).toBe('consentimiento')
    s = transicionGrabacion(s, { tipo: 'aceptarConsentimiento' })
    expect(s.fase).toBe('pidiendo')
    expect(s.consentido).toBe(true)
    s = transicionGrabacion(s, { tipo: 'fallo' })
    s = transicionGrabacion(s, { tipo: 'pedir' })
    expect(s.fase).toBe('pidiendo')
  })

  it('cancelar el consentimiento vuelve a inactiva sin grabar', () => {
    let s = transicionGrabacion(estadoInicial(), { tipo: 'pedir' })
    s = transicionGrabacion(s, { tipo: 'cancelarConsentimiento' })
    expect(s.fase).toBe('inactiva')
    expect(s.consentido).toBe(false)
  })

  it('recorre pedir → grabando → guardando → inactiva y cuenta el tiempo', () => {
    let s: EstadoGrabacion = estadoInicial(true)
    s = transicionGrabacion(s, { tipo: 'pedir' })
    s = transicionGrabacion(s, { tipo: 'iniciada', conSistema: true, ahoraMs: 1_000 })
    expect(s.fase).toBe('grabando')
    expect(s.conSistema).toBe(true)
    expect(segundosGrabados(s, 1_000 + 65_900)).toBe(65)
    s = transicionGrabacion(s, { tipo: 'detener' })
    expect(s.fase).toBe('guardando')
    expect(segundosGrabados(s, 999_999)).toBe(0)
    s = transicionGrabacion(s, { tipo: 'guardada' })
    expect(s.fase).toBe('inactiva')
    expect(s.inicioMs).toBeNull()
  })

  it('un fallo al abrir el micrófono deja inactiva, y los eventos fuera de fase no hacen nada', () => {
    let s = transicionGrabacion(estadoInicial(true), { tipo: 'pedir' })
    s = transicionGrabacion(s, { tipo: 'fallo' })
    expect(s.fase).toBe('inactiva')
    expect(transicionGrabacion(s, { tipo: 'detener' })).toBe(s)
    expect(transicionGrabacion(s, { tipo: 'iniciada', conSistema: false, ahoraMs: 0 })).toBe(s)
  })
})

/** Fakes de medios: grabadora que emite un trozo al parar. */
function fakeMedios(opts: { sistema: 'ok' | 'sin-audio' | 'rechaza' }) {
  const parados: string[] = []
  const trackStop: string[] = []
  const track = (kind: 'audio' | 'video', nombre: string): MediaStreamTrack =>
    ({ kind, stop: () => trackStop.push(nombre) }) as unknown as MediaStreamTrack
  const stream = (tracks: MediaStreamTrack[]): MediaStream =>
    ({
      getTracks: () => tracks,
      getAudioTracks: () => tracks.filter((t) => t.kind === 'audio'),
      getVideoTracks: () => tracks.filter((t) => t.kind === 'video'),
    }) as unknown as MediaStream
  const deps: MediosDeps = {
    getUserMedia: async () => stream([track('audio', 'mic')]),
    getDisplayMedia: async () => {
      if (opts.sistema === 'rechaza') throw new Error('denegado')
      if (opts.sistema === 'sin-audio') return stream([track('video', 'pantalla')])
      return stream([track('video', 'pantalla'), track('audio', 'sistema')])
    },
    nuevoStream: (tracks) => stream(tracks),
    mimeSoportado: (m) => m.includes('opus'),
    crearRecorder: (_s, mime): RecorderLike => {
      const rec: RecorderLike & { state: string } = {
        state: 'inactive',
        ondataavailable: null,
        onstop: null,
        onerror: null,
        start() {
          this.state = 'recording'
        },
        stop() {
          this.state = 'inactive'
          parados.push(mime)
          this.ondataavailable?.({ data: new Blob([mime]) })
          queueMicrotask(() => this.onstop?.())
        },
      }
      return rec
    },
  }
  return { deps, parados, trackStop }
}

describe('grabadorLlamada con fakes de medios', () => {
  it('graba dos pistas cuando hay audio del sistema y corta el video', async () => {
    const f = fakeMedios({ sistema: 'ok' })
    const g = crearGrabadorLlamada(f.deps)
    expect(await g.iniciar()).toEqual({ conSistema: true })
    const r = await g.detener()
    expect(r.conSistema).toBe(true)
    expect(r.otra).not.toBeNull()
    expect(r.mime).toBe('audio/webm;codecs=opus')
    expect(f.trackStop).toContain('pantalla')
    expect(f.trackStop).toContain('mic')
    expect(f.trackStop).toContain('sistema')
  })

  it('sin audio del sistema graba solo el micrófono', async () => {
    const g = crearGrabadorLlamada(fakeMedios({ sistema: 'sin-audio' }).deps)
    expect(await g.iniciar()).toEqual({ conSistema: false })
    const r = await g.detener()
    expect(r.conSistema).toBe(false)
    expect(r.otra).toBeNull()
    expect(r.yo.size).toBeGreaterThan(0)
  })

  it('si el usuario o main niegan el sistema, sigue solo con micrófono', async () => {
    const g = crearGrabadorLlamada(fakeMedios({ sistema: 'rechaza' }).deps)
    expect(await g.iniciar()).toEqual({ conSistema: false })
  })

  it('si el micrófono falla, iniciar lanza el error', async () => {
    const deps = fakeMedios({ sistema: 'ok' }).deps
    deps.getUserMedia = async () => {
      throw new Error('NotAllowedError')
    }
    await expect(crearGrabadorLlamada(deps).iniciar()).rejects.toThrow('NotAllowedError')
  })

  it('detener sin iniciar falla', async () => {
    await expect(crearGrabadorLlamada(fakeMedios({ sistema: 'ok' }).deps).detener()).rejects.toThrow()
  })
})
