import { describe, it, expect, afterEach } from 'vitest'
import { armarMensajeVision, parsearMirar, PREGUNTA_VISION_DEFECTO, tamanoCaptura } from '../../src/core/vision'
import { mirarPantalla } from '../../src/main/vision'
import { TEXTOS_ASISTENTE_ES } from '../../src/core/textosAsistente'

const cfgCon = { proveedor: 'anthropic' as const, key: 'clave-falsa', modelo: '', url: '' }
const usoVacio = '/nonexistent-dir-lexa-test/uso.jsonl'

describe('parsearMirar', () => {
  it('mirá la pantalla sin pregunta usa la pregunta por defecto', () => {
    expect(parsearMirar('Mirá la pantalla')).toEqual({ pregunta: PREGUNTA_VISION_DEFECTO })
    expect(parsearMirar('qué hay en la pantalla?')).toEqual({ pregunta: PREGUNTA_VISION_DEFECTO })
    expect(parsearMirar('look at the screen')).toEqual({ pregunta: "What's on the screen?" })
  })

  it('con pregunta la toma del resto de la frase', () => {
    expect(parsearMirar('mirá la pantalla y decime si es un error')).toEqual({ pregunta: 'si es un error' })
    expect(parsearMirar('mirá mi pantalla y decime qué significa este mensaje')).toEqual({
      pregunta: 'que significa este mensaje',
    })
  })

  it('otras frases no son mirar', () => {
    expect(parsearMirar('hacé clic en Descargar')).toBeNull()
    expect(parsearMirar('abrí la pantalla de config')).toBeNull()
  })
})

describe('armarMensajeVision y tamaño', () => {
  it('la captura va como imagen base64 con la pregunta', () => {
    const m = armarMensajeVision('qué hay', 'QUJD')
    expect(m[0]!.role).toBe('user')
    expect(m[0]!.content[0]).toEqual({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'QUJD' } })
    expect(m[0]!.content[1]).toEqual({ type: 'text', text: 'qué hay' })
  })

  it('la miniatura no pasa de 1600 px de ancho', () => {
    expect(tamanoCaptura(1920, 1080)).toEqual({ width: 1600, height: 900 })
    expect(tamanoCaptura(1280, 720)).toEqual({ width: 1280, height: 720 })
  })
})

describe('mirarPantalla', () => {
  const envPrev = process.env.LEXA_BOT_BUDGET_USD
  afterEach(() => {
    if (envPrev === undefined) delete process.env.LEXA_BOT_BUDGET_USD
    else process.env.LEXA_BOT_BUDGET_USD = envPrev
  })

  it('sin presupuesto no captura ni llama', async () => {
    process.env.LEXA_BOT_BUDGET_USD = '0'
    let capturo = false
    const r = await mirarPantalla('qué hay', {
      cfg: cfgCon,
      usoPath: usoVacio,
      capturar: async () => {
        capturo = true
        return 'QUJD'
      },
      consultar: (async () => ({ texto: 'x' })) as never,
    })
    expect(r).toEqual({ ok: false, texto: TEXTOS_ASISTENTE_ES.VISION_TOPE })
    expect(capturo).toBe(false)
  })

  it('sin clave de IA no captura', async () => {
    let capturo = false
    const r = await mirarPantalla('qué hay', {
      cfg: { proveedor: '', key: '', modelo: '', url: '' },
      usoPath: usoVacio,
      capturar: async () => {
        capturo = true
        return 'QUJD'
      },
    })
    expect(r.texto).toBe(TEXTOS_ASISTENTE_ES.VISION_FALTA_IA)
    expect(capturo).toBe(false)
  })

  it('con presupuesto manda la captura a la IA de visión (fake) y devuelve la respuesta', async () => {
    process.env.LEXA_BOT_BUDGET_USD = '50'
    let clase = ''
    let imagen = ''
    const r = await mirarPantalla('qué hay', {
      cfg: cfgCon,
      usoPath: usoVacio,
      capturar: async () => 'QUJD',
      consultar: (async (_sys: string, msgs: Array<{ content: Array<Record<string, unknown>> }>, opts: { clase: string }) => {
        clase = opts.clase
        imagen = String((msgs[0]!.content[0] as { source: { data: string } }).source.data)
        return { texto: 'Es el navegador con un error 404.' }
      }) as never,
    })
    expect(clase).toBe('vision')
    expect(imagen).toBe('QUJD')
    expect(r).toEqual({ ok: true, texto: 'Es el navegador con un error 404.' })
  })

  it('si no hay captura avisa', async () => {
    process.env.LEXA_BOT_BUDGET_USD = '50'
    const r = await mirarPantalla('qué hay', { cfg: cfgCon, usoPath: usoVacio, capturar: async () => null })
    expect(r).toEqual({ ok: false, texto: TEXTOS_ASISTENTE_ES.VISION_NO_PUDE })
  })
})

describe('mirar la pantalla: miniatura de la tarjeta', () => {
  it('la miniatura se pide con la captura y viaja con la respuesta (solo en RAM)', async () => {
    const { mirarPantalla } = await import('../../src/main/vision')
    const r = await mirarPantalla('¿qué hay?', {
      cfg: { proveedor: 'anthropic', key: 'k' } as never,
      usoPath: '/tmp/uso-no-existe-test.jsonl',
      capturar: async () => 'Zm9v',
      miniatura: (c) => `mini(${c})`,
      consultar: (async () => ({ texto: 'un escritorio' })) as never,
    })
    expect(r.ok).toBe(true)
    expect(r.miniatura).toBe('mini(Zm9v)')
  })
})
