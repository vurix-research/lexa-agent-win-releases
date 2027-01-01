import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  ErrorAPI,
  ErrorRed,
  FaltaKey,
  MODELO_HAIKU_DEFAULT,
  MODELO_SONNET_DEFAULT,
  MSG_FALTA_KEY,
  PRECIOS,
  SIN_CLAVE,
  aOpenAI,
  baseUrlCompat,
  calcularUsd,
  configIa,
  consultar,
  consultarTexto,
  detectarProveedor,
  iaLista,
  modeloMasCaro,
  modeloPara,
  respuestaDesdeOpenAI,
  type ConfigIA,
} from '../../src/core/llm'
import {
  aplicarGuardadoIa,
  mensajeDeError,
  MSG_MALA,
  MSG_SIN_RED,
  probarGroq,
  probarIA,
  urlConseguirClave,
} from '../../src/core/proveedores'

type Llamada = { url: string; init: RequestInit }

/** fetch falso: responde `respuesta` (o una función) y guarda cada llamada. */
function mockFetch(respuesta: unknown, status = 200): Llamada[] {
  const llamadas: Llamada[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      llamadas.push({ url: String(url), init })
      const cuerpo = typeof respuesta === 'string' ? respuesta : JSON.stringify(respuesta)
      return new Response(cuerpo, { status })
    }),
  )
  return llamadas
}

const respOpenAI = (texto: string, extra: Record<string, unknown> = {}) => ({
  choices: [{ message: { role: 'assistant', content: texto }, finish_reason: 'stop' }],
  usage: { prompt_tokens: 1000, completion_tokens: 200 },
  ...extra,
})

const respClaude = (texto: string) => ({
  content: [{ type: 'text', text: texto }],
  stop_reason: 'end_turn',
  usage: { input_tokens: 1000, output_tokens: 200 },
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('detección de proveedor por clave', () => {
  it('reconoce el formato de cada proveedor', () => {
    expect(detectarProveedor('sk-ant-api03-abc')).toBe('anthropic')
    expect(detectarProveedor('sk-or-v1-abc')).toBe('openrouter')
    expect(detectarProveedor('AIzaSyD-abc')).toBe('gemini')
    expect(detectarProveedor('sk-proj-abc')).toBe('openai')
    expect(detectarProveedor('  ')).toBe('')
    expect(detectarProveedor('clave-rara')).toBe('')
  })
})

describe('configIa (misma regla que voz_llm.config_ia)', () => {
  it('sin nada configurado no hay proveedor', () => {
    const c = configIa({})
    expect(c.proveedor).toBe('')
    expect(iaLista(c)).toBe(false)
  })
  it('LEXA_ANTHROPIC_KEY sola = Claude (config vieja)', () => {
    const c = configIa({ LEXA_ANTHROPIC_KEY: 'sk-ant-api03-legado' })
    expect(c).toMatchObject({ proveedor: 'anthropic', key: 'sk-ant-api03-legado' })
  })
  it('sin proveedor elegido, la clave decide el proveedor', () => {
    expect(configIa({ LEXA_IA_KEY: 'AIzaXYZ123456' }).proveedor).toBe('gemini')
    expect(configIa({ LEXA_IA_KEY: 'sk-or-v1-123' }).proveedor).toBe('openrouter')
  })
  it('un proveedor elegido pisa la detección', () => {
    const c = configIa({ LEXA_IA_PROVEEDOR: 'openai', LEXA_IA_KEY: 'AIzaXYZ123456', LEXA_IA_MODELO: 'gpt-x' })
    expect(c).toMatchObject({ proveedor: 'openai', key: 'AIzaXYZ123456', modelo: 'gpt-x' })
  })
  it('Ollama no pide clave', () => {
    const c = configIa({ LEXA_IA_PROVEEDOR: 'ollama' })
    expect(iaLista(c)).toBe(true)
  })
  it('clave sin formato reconocible y sin proveedor = Claude de siempre', () => {
    expect(configIa({ LEXA_IA_KEY: 'rara-123' })).toMatchObject({ proveedor: 'anthropic', key: 'rara-123' })
  })
})

describe('modelos por proveedor y clase (sin inventar ids)', () => {
  const cfg = (proveedor: ConfigIA['proveedor'], modelo = ''): ConfigIA => ({
    proveedor,
    key: 'k',
    modelo,
    url: '',
  })
  it('defaults de cada proveedor, igual que Linux', () => {
    expect(modeloPara('rapido', cfg('openai'), {})).toBe('gpt-5-mini')
    expect(modeloPara('charla', cfg('openai'), {})).toBe('gpt-5')
    expect(modeloPara('rapido', cfg('gemini'), {})).toBe('gemini-flash-latest')
    expect(modeloPara('charla', cfg('gemini'), {})).toBe('gemini-pro-latest')
    expect(modeloPara('rapido', cfg('openrouter'), {})).toBe('openai/gpt-5-mini')
    expect(modeloPara('charla', cfg('openrouter'), {})).toBe('openai/gpt-5')
    expect(modeloPara('rapido', cfg('ollama'), {})).toBe('llama3.2')
    expect(modeloPara('rapido', cfg('compatible'), {})).toBe('gpt-5-mini')
  })
  it('Claude usa sus defaults; el override de Avanzado solo vale fuera de Claude', () => {
    expect(modeloPara('rapido', null, {})).toBe(MODELO_HAIKU_DEFAULT)
    expect(modeloPara('charla', null, {})).toBe(MODELO_SONNET_DEFAULT)
    expect(modeloPara('rapido', cfg('openai', 'mi-modelo'), {})).toBe('mi-modelo')
    expect(modeloPara('rapido', cfg('anthropic', 'mi-modelo'), {})).toBe(MODELO_HAIKU_DEFAULT)
  })
})

describe('traducción Anthropic ↔ chat/completions', () => {
  it('system + mensajes + max_completion_tokens solo para OpenAI', () => {
    const body = {
      model: 'gpt-5-mini',
      max_tokens: 256,
      system: [{ type: 'text', text: 'Sos Lexa', cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: 'hola' }],
    }
    const o = aOpenAI(body, 'openai')
    expect(o.messages).toEqual([
      { role: 'system', content: 'Sos Lexa' },
      { role: 'user', content: 'hola' },
    ])
    expect(o.max_completion_tokens).toBe(256)
    expect(o.max_tokens).toBeUndefined()
    expect(aOpenAI(body, 'gemini').max_tokens).toBe(256)
  })
  it('web_search (solo Claude) se descarta y las imágenes pasan a image_url', () => {
    const body = {
      model: 'gpt-5',
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: 'mirá' },
            { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAA' } },
          ],
        },
      ],
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 }],
    }
    const o = aOpenAI(body, 'openai')
    expect(o.tools).toBeUndefined()
    expect(o.messages).toEqual([
      {
        role: 'user',
        content: [
          { type: 'text', text: 'mirá' },
          { type: 'image_url', image_url: { url: 'data:image/png;base64,AAA' } },
        ],
      },
    ])
  })
  it('respuesta de OpenAI a forma Anthropic (texto, uso, stop)', () => {
    const r = respuestaDesdeOpenAI(respOpenAI('listo'))
    expect(r.content).toEqual([{ type: 'text', text: 'listo' }])
    expect(r.stop_reason).toBe('end_turn')
    expect(r.usage).toEqual({ input_tokens: 1000, output_tokens: 200 })
    const largo = respuestaDesdeOpenAI({ choices: [{ message: { content: 'x' }, finish_reason: 'length' }] })
    expect(largo.stop_reason).toBe('max_tokens')
  })
  it('tool_calls de OpenAI pasan a tool_use', () => {
    const r = respuestaDesdeOpenAI({
      choices: [
        {
          message: {
            content: null,
            tool_calls: [{ id: 'c1', function: { name: 'buscar', arguments: '{"q":"x"}' } }],
          },
          finish_reason: 'tool_calls',
        },
      ],
    })
    expect(r.stop_reason).toBe('tool_use')
    expect(r.content).toEqual([{ type: 'tool_use', id: 'c1', name: 'buscar', input: { q: 'x' } }])
  })
})

describe('URL de proveedores compatibles (sin mandar la clave en claro)', () => {
  it('https siempre; http solo en localhost cuando hay clave', () => {
    expect(baseUrlCompat({ proveedor: 'openai', key: 'sk-x', modelo: '', url: '' })).toBe('https://api.openai.com/v1')
    expect(() => baseUrlCompat({ proveedor: 'compatible', key: 'k', modelo: '', url: 'http://10.0.0.5:8080/v1' })).toThrow(ErrorAPI)
    expect(baseUrlCompat({ proveedor: 'ollama', key: SIN_CLAVE, modelo: '', url: 'http://192.168.1.9:11434/v1' })).toBe(
      'http://192.168.1.9:11434/v1',
    )
    expect(baseUrlCompat({ proveedor: 'ollama', key: SIN_CLAVE, modelo: '', url: '' })).toBe('http://localhost:11434/v1')
  })
  it('compatible sin URL no sigue', () => {
    expect(() => baseUrlCompat({ proveedor: 'compatible', key: 'k', modelo: '', url: '' })).toThrow(/URL/)
  })
})

describe('consultar() con fetch falso (sin red)', () => {
  it('OpenAI: URL, cabecera Bearer, modelo por clase y cuerpo traducido', async () => {
    const llamadas = mockFetch(respOpenAI('hola desde OpenAI'))
    const r = await consultarTexto('Sos Lexa', 'hola', {
      ia: { proveedor: 'openai', key: 'sk-proj-TEST1234567', modelo: '', url: '' },
      clase: 'charla',
      max_tokens: 64,
      registrar: false,
    })
    expect(r.texto).toBe('hola desde OpenAI')
    expect(r.proveedor).toBe('openai')
    expect(r.modelo).toBe('gpt-5')
    expect(llamadas).toHaveLength(1)
    expect(llamadas[0]!.url).toBe('https://api.openai.com/v1/chat/completions')
    const headers = llamadas[0]!.init.headers as Record<string, string>
    expect(headers.Authorization).toBe('Bearer sk-proj-TEST1234567')
    expect(headers['x-api-key']).toBeUndefined()
    const cuerpo = JSON.parse(String(llamadas[0]!.init.body))
    expect(cuerpo.model).toBe('gpt-5')
    expect(cuerpo.max_completion_tokens).toBe(64)
    expect(cuerpo.messages[0]).toEqual({ role: 'system', content: 'Sos Lexa' })
    expect(cuerpo.temperature).toBeUndefined()
  })

  it('Gemini: base OpenAI-compatible de Google y modelo rápido', async () => {
    const llamadas = mockFetch(respOpenAI('ok'))
    await consultarTexto('', 'hola', {
      ia: { proveedor: 'gemini', key: 'AIzaSyTEST1234567890', modelo: '', url: '' },
      registrar: false,
    })
    expect(llamadas[0]!.url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    )
    expect(JSON.parse(String(llamadas[0]!.init.body)).model).toBe('gemini-flash-latest')
  })

  it('Ollama local: sin clave no manda Authorization y usa su URL', async () => {
    const llamadas = mockFetch(respOpenAI('local'))
    const r = await consultarTexto('', 'hola', {
      ia: { proveedor: 'ollama', key: '', modelo: 'qwen2.5', url: '' },
      registrar: false,
    })
    expect(r.texto).toBe('local')
    expect(llamadas[0]!.url).toBe('http://localhost:11434/v1/chat/completions')
    expect((llamadas[0]!.init.headers as Record<string, string>).Authorization).toBeUndefined()
    expect(JSON.parse(String(llamadas[0]!.init.body)).model).toBe('qwen2.5')
  })

  it('Claude sigue igual: x-api-key, endpoint de Anthropic y modelo por defecto', async () => {
    const llamadas = mockFetch(respClaude('hola Claude'))
    const r = await consultar('', [{ role: 'user', content: 'hola' }], {
      key: 'sk-ant-api03-TEST1234567',
      clase: 'rapido',
      registrar: false,
    })
    expect(r.texto).toBe('hola Claude')
    expect(r.proveedor).toBe('anthropic')
    expect(llamadas[0]!.url).toBe('https://api.anthropic.com/v1/messages')
    const headers = llamadas[0]!.init.headers as Record<string, string>
    expect(headers['x-api-key']).toBe('sk-ant-api03-TEST1234567')
    expect(headers['anthropic-version']).toBe('2023-06-01')
    expect(JSON.parse(String(llamadas[0]!.init.body)).model).toBe(MODELO_HAIKU_DEFAULT)
  })

  it('sin clave ni proveedor: FaltaKey sin llamar a la red', async () => {
    const llamadas = mockFetch(respOpenAI('no'))
    await expect(consultar('', [{ role: 'user', content: 'x' }], { ia: { proveedor: 'openai', key: '' } })).rejects.toBeInstanceOf(FaltaKey)
    expect(llamadas).toHaveLength(0)
    expect(MSG_FALTA_KEY).toMatch(/Conexiones/)
  })

  it('HTTP 401 se reporta con status para mostrar "Clave inválida"', async () => {
    mockFetch({ error: { message: 'bad key' } }, 401)
    const err = await consultarTexto('', 'x', {
      ia: { proveedor: 'openai', key: 'sk-proj-MALA12345' },
      registrar: false,
    }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ErrorAPI)
    expect((err as ErrorAPI).status).toBe(401)
    expect(mensajeDeError(err)).toBe(MSG_MALA)
  })

  it('error de red se reporta como sin conexión', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('fetch failed') }))
    const err = await consultarTexto('', 'x', { ia: { proveedor: 'gemini', key: 'AIzaSyTEST1234567890' }, registrar: false }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ErrorRed)
    expect(mensajeDeError(err)).toBe(MSG_SIN_RED)
  })
})

describe('gasto por proveedor', () => {
  it('modelo más caro de la tabla = el de Linux (Sonnet)', () => {
    expect(modeloMasCaro(PRECIOS)).toMatchObject({ input_per_mtok: 2.0, output_per_mtok: 10.0 })
  })
  it('modelo sin precio se cobra al más caro (y se marca estimado)', () => {
    const uso = { input_tokens: 1_000_000, output_tokens: 0, cache_write_tokens: 0, cache_read_tokens: 0, web_search_requests: 0 }
    expect(calcularUsd('gpt-5-mini', uso, PRECIOS)).toBeNull()
    expect(calcularUsd('gpt-5-mini', uso, PRECIOS, { estimarSiFalta: true })).toBeCloseTo(2.0, 6)
  })
  it('precio conocido se usa tal cual', () => {
    const uso = { input_tokens: 1_000_000, output_tokens: 1_000_000, cache_write_tokens: 0, cache_read_tokens: 0, web_search_requests: 0 }
    expect(calcularUsd('claude-haiku-5-5', uso, PRECIOS)).toBeCloseTo(0.6, 6)
  })
  it('registra proveedor y USD: OpenAI estimado, Ollama 0', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'lexa-ia-'))
    const uso = path.join(dir, 'uso.jsonl')
    mockFetch(respOpenAI('a'))
    await consultarTexto('', 'x', { ia: { proveedor: 'openai', key: 'sk-proj-TEST1234567' }, usoPath: uso })
    mockFetch(respOpenAI('b'))
    await consultarTexto('', 'x', { ia: { proveedor: 'ollama', key: '' }, usoPath: uso })
    const filas = readFileSync(uso, 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    expect(filas[0]).toMatchObject({ proveedor: 'openai', precio_estimado: true, input_tokens: 1000, output_tokens: 200 })
    expect(filas[0].usd).toBeGreaterThan(0)
    expect(filas[1]).toMatchObject({ proveedor: 'ollama', precio_estimado: false, usd: 0 })
    expect(existsSync(uso)).toBe(true)
  })
})

describe('guardado y prueba de Claves API', () => {
  it('clave vacía del mismo proveedor conserva la guardada', () => {
    const r = aplicarGuardadoIa({ ia: 'AIzaSyTEST1234567890', iaProveedor: 'gemini' }, { proveedor: 'gemini', clave: '' })
    expect(r).toMatchObject({ ok: true, claves: { ia: 'AIzaSyTEST1234567890', iaProveedor: 'gemini' } })
  })
  it('clave corta y proveedor sin elegir son errores', () => {
    expect(aplicarGuardadoIa({}, { proveedor: 'openai', clave: 'corta' })).toEqual({ ok: false, error: 'La clave es demasiado corta.' })
    expect(aplicarGuardadoIa({}, { proveedor: '', clave: 'sk-proj-12345678' })).toEqual({ ok: false, error: 'Elegí un proveedor de IA.' })
  })
  it('Claude también deja la clave en el campo de antes; ollama pone URL por defecto', () => {
    const c = aplicarGuardadoIa({}, { proveedor: 'anthropic', clave: 'sk-ant-api03-TEST1234567' })
    expect(c).toMatchObject({ ok: true, claves: { anthropic: 'sk-ant-api03-TEST1234567', iaProveedor: 'anthropic' } })
    const o = aplicarGuardadoIa({}, { proveedor: 'ollama', clave: '', url: '' })
    expect(o).toMatchObject({ ok: true, claves: { iaUrl: 'http://localhost:11434/v1' } })
  })
  it('compatible exige URL', () => {
    expect(aplicarGuardadoIa({}, { proveedor: 'compatible', clave: '' })).toEqual({ ok: false, error: 'Falta la dirección (URL) del servicio.' })
  })
  it('"Conseguir clave" solo abre URLs de la lista fija', () => {
    expect(urlConseguirClave('gemini')).toBe('https://aistudio.google.com/apikey')
    expect(urlConseguirClave('ollama')).toBeNull()
    expect(urlConseguirClave('file:///etc/passwd')).toBeNull()
  })
  it('Probar: sin clave en proveedor que la pide no llama a la red; con clave hace una llamada mínima', async () => {
    const sinRed = mockFetch(respOpenAI('x'))
    expect(await probarIA({ proveedor: 'gemini', clave: '' })).toEqual({ ok: false, mensaje: 'Pegá la clave y tocá Probar o Guardar.' })
    expect(sinRed).toHaveLength(0)
    const llamadas = mockFetch(respOpenAI('ok'))
    const r = await probarIA({ proveedor: 'openai', clave: 'sk-proj-TEST1234567' })
    expect(r).toEqual({ ok: true, mensaje: 'Funciona' })
    expect(JSON.parse(String(llamadas[0]!.init.body)).max_completion_tokens).toBe(16)
  })
  it('Probar no manda una URL ajena (la del campo oculto) a un proveedor que no la usa', async () => {
    const llamadas = mockFetch(respOpenAI('ok'))
    await probarIA({ proveedor: 'openai', clave: 'sk-proj-TEST1234567', url: 'http://localhost:11434/v1' })
    expect(llamadas[0]!.url).toBe('https://api.openai.com/v1/chat/completions')
  })
  it('Probar con clave mala muestra "Clave inválida"', async () => {
    mockFetch({ error: 'nope' }, 403)
    expect(await probarIA({ proveedor: 'openai', clave: 'sk-proj-MALA12345' })).toEqual({ ok: false, mensaje: 'Clave inválida' })
  })
  it('Probar Groq hace GET /models con Bearer y mapea 401', async () => {
    const llamadas = mockFetch({ data: [] })
    expect(await probarGroq('gsk_TEST1234567890')).toEqual({ ok: true, mensaje: 'Funciona' })
    expect(llamadas[0]!.url).toBe('https://api.groq.com/openai/v1/models')
    expect(llamadas[0]!.init.method).toBe('GET')
    mockFetch({}, 401)
    expect(await probarGroq('gsk_MALA1234567890')).toEqual({ ok: false, mensaje: 'Clave inválida' })
  })
})
