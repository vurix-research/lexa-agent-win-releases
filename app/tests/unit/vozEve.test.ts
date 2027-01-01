import { describe, it, expect } from 'vitest'
import { cuerpoEve, decidirEve, pedirEve, usdEve, URL_TTS_XAI } from '../../src/core/vozEve'
import { PREFS_DEFAULT } from '../../src/core/prefs'

function wav(): Buffer {
  const b = Buffer.alloc(64)
  b.write('RIFF', 0, 'ascii')
  b.write('WAVE', 8, 'ascii')
  return b
}

describe('decidirEve', () => {
  const base = { activa: true, clave: 'clave-falsa', gastadoMes: 1, presupuestoUsd: 60 }

  it('usa Eve solo si está activa, tiene clave y hay presupuesto', () => {
    expect(decidirEve(base)).toBe('usar')
    expect(decidirEve({ ...base, activa: false })).toBe('apagada')
    expect(decidirEve({ ...base, clave: '  ' })).toBe('sin_clave')
    expect(decidirEve({ ...base, gastadoMes: 60 })).toBe('tope')
  })

  it('la voz Eve está apagada por defecto', () => {
    expect(PREFS_DEFAULT.vozEve).toBe(false)
  })
})

describe('cuerpoEve y costo', () => {
  it('pide la voz eve en WAV a 24 kHz', () => {
    expect(cuerpoEve('hola')).toEqual({
      text: 'hola',
      voice_id: 'eve',
      language: 'auto',
      output_format: { codec: 'wav', sample_rate: 24000 },
    })
  })

  it('el costo estimado crece con los caracteres', () => {
    expect(usdEve('')).toBe(0)
    expect(usdEve('a'.repeat(1_000_000))).toBeCloseTo(15, 6)
    expect(usdEve('a'.repeat(1000))).toBeLessThan(usdEve('a'.repeat(2000)))
  })
})

describe('pedirEve', () => {
  it('devuelve el WAV con la clave en el encabezado (fetch falso)', async () => {
    let url = ''
    let auth = ''
    const fake = (async (u: string | URL | Request, init?: RequestInit) => {
      url = String(u)
      auth = String((init?.headers as Record<string, string>).Authorization)
      return new Response(new Uint8Array(wav()), { status: 200 })
    }) as typeof fetch
    const audio = await pedirEve('hola', 'clave-falsa', fake)
    expect(url).toBe(URL_TTS_XAI)
    expect(auth).toBe('Bearer clave-falsa')
    expect(audio?.toString('ascii', 0, 4)).toBe('RIFF')
  })

  it('error del servicio, respuesta que no es WAV o sin clave: null', async () => {
    const malo = (async () => new Response('no', { status: 402 })) as typeof fetch
    expect(await pedirEve('hola', 'k', malo)).toBeNull()
    const noWav = (async () => new Response(new Uint8Array(Buffer.from('ID3 otra cosa mas larga que cuarenta y cuatro bytes de verdad ok')), { status: 200 })) as typeof fetch
    expect(await pedirEve('hola', 'k', noWav)).toBeNull()
    expect(await pedirEve('hola', '', malo)).toBeNull()
  })

  it('si la red falla devuelve null sin lanzar', async () => {
    const roto = (async () => {
      throw new Error('sin red')
    }) as typeof fetch
    expect(await pedirEve('hola', 'k', roto)).toBeNull()
  })
})
