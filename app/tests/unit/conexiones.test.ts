import { describe, it, expect, vi } from 'vitest'
import { modelosOllama, probarServicio, revisarClave, urlClave, SERVICIOS, pasosClave } from '../../src/core/conexiones'
import { conectar, desconectar, type ClavesConexion } from '../../src/core/conexionesGuardar'
import { aplicarGuardadoIa } from '../../src/core/proveedores'
import { PREFS_DEFAULT } from '../../src/core/prefs'
import { transcribirCon } from '../../src/core/oido'
import { elegirVozEleven, pedirEleven } from '../../src/core/vozEleven'
import { T } from '../../src/core/textos'

const resp = (status: number, body = '{}') => vi.fn(async () => new Response(body, { status })) as unknown as typeof fetch

const claveDe = (c: ClavesConexion, s: string) =>
  s === 'groq' ? (c.groq ?? '') : s === 'openai' ? (c.oidoOpenai || (c.iaProveedor === 'openai' ? (c.ia ?? '') : '')) : s === 'xai' ? (c.xai ?? '') : s === 'eleven' ? (c.eleven ?? '') : c.iaProveedor === s ? (c.ia ?? '') : ''

const deps = (estado: 'ok' | 'invalida' | 'saldo') => ({ guardarIa: aplicarGuardadoIa, claveDe, probar: vi.fn(async () => estado) })

describe('revisar lo pegado', () => {
  it('avisa si está cortada, no es una clave o es de otro servicio', () => {
    expect(revisarClave('openai', 'sk-…a1b2c3d4')).toBe(T.CON_RECORTADA)
    expect(revisarClave('openai', 'hola que tal')).toBe(T.CON_NO_PARECE)
    expect(revisarClave('openai', 'gsk_1234567890')).toContain('Groq')
    expect(revisarClave('groq', 'gsk_1234567890')).toBeNull()
    expect(revisarClave('gemini', 'AIza1234567890')).toBeNull()
  })

  it('cada servicio con clave tiene sus pasos y su página', () => {
    for (const rol of ['oido', 'cerebro', 'voz'] as const) {
      for (const s of SERVICIOS[rol]) {
        if (['ollama', 'compatible', 'compu'].includes(s)) continue
        expect(pasosClave(rol, s).length).toBeGreaterThan(20)
        expect(urlClave(s)).toMatch(/^https:/)
      }
    }
    expect(urlClave('cualquiera')).toBeNull()
  })
})

describe('probar sin gastar', () => {
  it('traduce la respuesta del servicio', async () => {
    expect(await probarServicio('groq', 'gsk_12345678', { fetchImpl: resp(200) })).toBe('ok')
    expect(await probarServicio('openai', 'sk-12345678', { fetchImpl: resp(401) })).toBe('invalida')
    expect(await probarServicio('openai', 'sk-12345678', { fetchImpl: resp(402) })).toBe('saldo')
    expect(await probarServicio('xai', 'xai-12345678', { fetchImpl: resp(429) })).toBe('limite')
    expect(await probarServicio('eleven', 'sk_12345678', { fetchImpl: resp(503) })).toBe('sin_red')
  })

  it('OpenRouter se prueba contra /key, que sí mira la clave', async () => {
    const f = vi.fn(async () => new Response('{}'))
    await probarServicio('openrouter', 'sk-or-12345678', { fetchImpl: f as unknown as typeof fetch })
    expect(String((f.mock.calls[0] as unknown[])[0])).toBe('https://openrouter.ai/api/v1/key')
  })

  it('encuentra los modelos de Ollama, o null si está cerrado', async () => {
    expect(await modelosOllama(resp(200, '{"data":[{"id":"llama3.2"}]}'))).toEqual(['llama3.2'])
    const cerrado = vi.fn(async () => {
      throw new Error('ECONNREFUSED')
    }) as unknown as typeof fetch
    expect(await modelosOllama(cerrado)).toBeNull()
  })
})

describe('Conectar', () => {
  it('guarda y elige solo si la clave anda', async () => {
    const mala = await conectar({} as ClavesConexion, PREFS_DEFAULT, { rol: 'oido', servicio: 'openai', clave: 'sk-mala-123456' }, deps('invalida'))
    expect(mala.ok).toBe(false)
    expect(mala.claves).toBeUndefined()
    expect(mala.prefs).toBeUndefined()
    const bien = await conectar({} as ClavesConexion, PREFS_DEFAULT, { rol: 'oido', servicio: 'openai', clave: 'sk-buena-123456' }, deps('ok'))
    expect(bien.claves?.oidoOpenai).toBe('sk-buena-123456')
    expect(bien.prefs?.oido).toBe('openai')
  })

  it('usa la clave que Lexa ya tiene, sin pedirla de nuevo', async () => {
    const claves: ClavesConexion = { iaProveedor: 'openai', ia: 'sk-del-cerebro-1' }
    const r = await conectar(claves, PREFS_DEFAULT, { rol: 'oido', servicio: 'openai' }, deps('ok'))
    expect(r.ok).toBe(true)
    expect(r.prefs?.oido).toBe('openai')
  })

  it('sin saldo la guarda igual y lo avisa', async () => {
    const r = await conectar({} as ClavesConexion, PREFS_DEFAULT, { rol: 'cerebro', servicio: 'anthropic', clave: 'sk-ant-12345678' }, deps('saldo'))
    expect(r.ok).toBe(true)
    expect(r.claves?.iaProveedor).toBe('anthropic')
    expect(r.mensaje).toContain('saldo')
  })

  it('la voz de la compu no pide nada; desconectar vuelve a lo de fábrica', async () => {
    const r = await conectar({} as ClavesConexion, { ...PREFS_DEFAULT, voz: 'xai', vozEve: true }, { rol: 'voz', servicio: 'compu' }, deps('invalida'))
    expect(r.prefs).toMatchObject({ voz: 'compu', vozEve: false })
    const d = desconectar({ eleven: 'sk_abcdefgh' } as ClavesConexion, { ...PREFS_DEFAULT, voz: 'eleven', oido: 'eleven' }, 'voz')
    expect(d.claves.eleven).toBe('sk_abcdefgh') // la sigue usando el Oído
    expect(d.prefs.voz).toBe('compu')
    const o = desconectar(d.claves, d.prefs, 'oido')
    expect(o.claves.eleven).toBe('')
    expect(o.prefs.oido).toBe('groq')
  })
})

describe('Oído y voz de ElevenLabs y OpenAI', () => {
  it('transcribe con el servicio elegido', async () => {
    const f = vi.fn(async () => new Response('{"text":" hola   mundo "}'))
    const texto = await transcribirCon('eleven', { apiKey: 'sk_x', audio: Buffer.from('a'), filename: 'd.webm', fetchImpl: f as unknown as typeof fetch })
    expect(texto).toBe('hola mundo')
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toContain('elevenlabs.io')
    expect((init.body as FormData).get('model_id')).toBe('scribe_v2')
    await expect(transcribirCon('openai', { apiKey: 'sk-x', audio: Buffer.from('a'), filename: 'd.webm', fetchImpl: resp(500) })).rejects.toThrow('500')
  })

  it('elige una voz en el idioma y la devuelve como WAV', async () => {
    const voces = [
      { voice_id: 'en', labels: { language: 'en' } },
      { voice_id: 'es', labels: { language: 'es' } },
    ]
    expect(elegirVozEleven(voces, 'es')).toBe('es')
    expect(elegirVozEleven([], 'es')).toBe('')
    let n = 0
    const f = vi.fn(async () => (n++ === 0 ? new Response(JSON.stringify({ voices: voces })) : new Response(Buffer.from([1, 2, 3, 4]))))
    const wav = await pedirEleven('hola', 'sk_x', 'es', f as unknown as typeof fetch)
    expect(wav?.toString('ascii', 0, 4)).toBe('RIFF')
    expect(wav?.length).toBe(48)
  })
})
