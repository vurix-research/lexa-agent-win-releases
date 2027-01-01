import { describe, expect, it } from 'vitest'
import {
  LIMITE_SUBIDA_BYTES,
  necesitaTrozos,
  segmentosDeVerbose,
  transcribirTrozoGroq,
  unirSegmentos,
} from '../../src/core/llamadasTranscripcion'
import { codificarWav16, mezclarMuestras } from '../../src/core/llamadasAudio'

function fetchFalso(status: number, body: unknown) {
  const calls: Array<{ url: string; init: RequestInit }> = []
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), init })
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
  }) as typeof fetch
  return { fn, calls }
}

describe('transcripción con marcas de tiempo', () => {
  it('suma el offset del trozo a cada segmento verbose', () => {
    const segs = segmentosDeVerbose({ segments: [{ start: 1.5, text: ' hola  mundo ' }, { start: 4, text: '' }] }, 600)
    expect(segs).toEqual([{ t: 601.5, quien: '', texto: 'hola mundo' }])
  })

  it('sin segmentos usa el texto completo en el offset', () => {
    expect(segmentosDeVerbose({ text: 'algo' }, 30)).toEqual([{ t: 30, quien: '', texto: 'algo' }])
    expect(segmentosDeVerbose({ text: '   ' }, 30)).toEqual([])
  })

  it('llama a Groq con verbose_json y devuelve los segmentos', async () => {
    const f = fetchFalso(200, { segments: [{ start: 2, text: 'buenas' }] })
    const segs = await transcribirTrozoGroq({
      apiKey: 'k',
      audio: Buffer.from('abc'),
      filename: 'trozo.wav',
      mime: 'audio/wav',
      offset: 10,
      fetchImpl: f.fn,
    })
    expect(segs).toEqual([{ t: 12, quien: '', texto: 'buenas' }])
    expect(f.calls[0]!.url).toContain('/audio/transcriptions')
    const form = f.calls[0]!.init.body as FormData
    expect(form.get('response_format')).toBe('verbose_json')
    expect(f.calls[0]!.init.headers).toEqual({ Authorization: 'Bearer k' })
  })

  it('un error de Groq se informa sin audio ni clave', async () => {
    const f = fetchFalso(401, 'invalid key')
    await expect(
      transcribirTrozoGroq({ apiKey: 'secreta', audio: Buffer.from('x'), filename: 'a.webm', fetchImpl: f.fn }),
    ).rejects.toThrow('(401)')
  })

  it('sin clave no llama a la red', async () => {
    const f = fetchFalso(200, {})
    await expect(transcribirTrozoGroq({ apiKey: ' ', audio: Buffer.from('x'), filename: 'a', fetchImpl: f.fn })).rejects.toThrow()
    expect(f.calls.length).toBe(0)
  })

  it('necesitaTrozos respeta el límite de subida', () => {
    expect(necesitaTrozos(LIMITE_SUBIDA_BYTES)).toBe(false)
    expect(necesitaTrozos(LIMITE_SUBIDA_BYTES + 1)).toBe(true)
  })

  it('unirSegmentos ordena por tiempo entre trozos', () => {
    const u = unirSegmentos([[{ t: 600, quien: '', texto: 'b' }], [{ t: 1, quien: '', texto: 'a' }]])
    expect(u.map((s) => s.texto)).toEqual(['a', 'b'])
  })
})

describe('WAV para trozos', () => {
  it('genera cabecera RIFF PCM 16 bits mono con el largo correcto', () => {
    const muestras = new Float32Array([0, 1, -1, 0.5])
    const wav = codificarWav16(muestras, 16000)
    const v = new DataView(wav.buffer)
    const ascii = (a: number, b: number) => String.fromCharCode(...wav.slice(a, b))
    expect(wav.length).toBe(44 + 8)
    expect(ascii(0, 4)).toBe('RIFF')
    expect(ascii(8, 12)).toBe('WAVE')
    expect(v.getUint16(22, true)).toBe(1)
    expect(v.getUint32(24, true)).toBe(16000)
    expect(v.getUint32(40, true)).toBe(8)
    expect(v.getInt16(46, true)).toBe(32767)
    expect(v.getInt16(48, true)).toBe(-32768)
  })
})

describe('mezcla de dos pistas', () => {
  it('suma las pistas y recorta a [-1, 1]; la corta queda en silencio al final', () => {
    const m = mezclarMuestras(new Float32Array([0.5, 0.9, -0.8]), new Float32Array([0.5, 0.9]))
    expect(m[0]).toBe(1)
    expect(m[1]).toBe(1)
    expect(m[2]).toBeCloseTo(-0.8, 5)
  })
})
