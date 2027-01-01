import { describe, it, expect } from 'vitest'
import {
  elegirBoton,
  esRiesgoso,
  limpiarObjetivo,
  parsearCandidatos,
  parsearClic,
  puntaje,
  requiereConfirmacion,
  type Candidato,
} from '../../src/core/clic'
import { intentarClicPorVoz, type ClicDeps } from '../../src/main/clic'
import { TEXTOS_ASISTENTE_ES } from '../../src/core/textosAsistente'

const bot = (nombre: string, x = 10, y = 20): Candidato => ({ nombre, tipo: 'Button', x, y })

describe('parsearClic', () => {
  it('reconoce las formas en español e inglés', () => {
    expect(parsearClic('Hacé clic en Descargar')).toBe('descargar')
    expect(parsearClic('hace click en el botón de Guardar')).toBe('guardar')
    expect(parsearClic('dale clic a Aceptar')).toBe('aceptar')
    expect(parsearClic('click on the Send button')).toBe('send')
    expect(parsearClic('toca el botón Siguiente')).toBe('siguiente')
  })

  it('una frase que no es clic devuelve null', () => {
    expect(parsearClic('borrá eso')).toBeNull()
    expect(parsearClic('mirá la pantalla')).toBeNull()
    expect(parsearClic('hacé clic')).toBeNull()
  })

  it('limpiarObjetivo quita artículos y la palabra botón', () => {
    expect(limpiarObjetivo('el botón de Descargar')).toBe('descargar')
    expect(limpiarObjetivo('Enviar boton')).toBe('enviar')
  })
})

describe('elegirBoton', () => {
  it('mismo texto es exacto; contener es parecido', () => {
    expect(puntaje('descargar', 'Descargar')).toBe(3)
    expect(puntaje('descargar', 'Descargar PDF')).toBe(2)
    expect(puntaje('pdf descargar', 'Descargar el PDF')).toBe(1)
    expect(puntaje('guardar', 'Cancelar')).toBe(0)
  })

  it('elige el mejor y marca si es exacto', () => {
    const r = elegirBoton('descargar', [bot('Cancelar'), bot('Descargar PDF', 1, 2), bot('Descargar', 5, 6)])
    expect(r?.candidato.nombre).toBe('Descargar')
    expect(r?.exacto).toBe(true)
    expect(elegirBoton('zzz', [bot('Cancelar')])).toBeNull()
  })

  it('pide confirmación si no es exacto o es riesgoso', () => {
    const exacto = elegirBoton('Aceptar', [bot('Aceptar')])!
    expect(requiereConfirmacion('Aceptar', exacto)).toBe(false)
    const parecido = elegirBoton('Descargar', [bot('Descargar PDF')])!
    expect(requiereConfirmacion('Descargar', parecido)).toBe(true)
    expect(esRiesgoso('Enviar')).toBe(true)
    expect(requiereConfirmacion('Pagar', elegirBoton('Pagar', [bot('Pagar')])!)).toBe(true)
  })
})

describe('parsearCandidatos', () => {
  it('lee la salida JSON de la búsqueda, un objeto o una lista, y descarta basura', () => {
    expect(parsearCandidatos('[{"n":"Ok","t":"x","x":3,"y":4}]')).toEqual([{ nombre: 'Ok', tipo: 'x', x: 3, y: 4 }])
    expect(parsearCandidatos('{"n":"Ok","t":"x","x":3,"y":4}')).toHaveLength(1)
    expect(parsearCandidatos('no es json')).toEqual([])
    expect(parsearCandidatos('[{"n":"","x":1,"y":1}]')).toEqual([])
  })
})

describe('intentarClicPorVoz', () => {
  function fakes(candidatos: Candidato[], respuesta = true) {
    const clics: Array<[number, number]> = []
    const preguntas: string[] = []
    const deps: ClicDeps = {
      buscar: async () => candidatos,
      clicar: async (x, y) => {
        clics.push([x, y])
        return true
      },
      confirmar: async (t) => {
        preguntas.push(t)
        return respuesta
      },
      enWindows: true,
    }
    return { deps, clics, preguntas }
  }

  it('una frase que no es clic no se toca', async () => {
    const { deps, clics } = fakes([bot('Descargar')])
    expect(await intentarClicPorVoz('hola', deps)).toEqual({ manejado: false })
    expect(clics).toEqual([])
  })

  it('botón exacto: hace clic sin preguntar', async () => {
    const { deps, clics, preguntas } = fakes([bot('Descargar', 100, 200)])
    const r = await intentarClicPorVoz('hacé clic en Descargar', deps)
    expect(r).toEqual({ manejado: true, ok: true, mensaje: 'Hice clic en «Descargar»' })
    expect(clics).toEqual([[100, 200]])
    expect(preguntas).toEqual([])
  })

  it('botón parecido: pregunta y si dice que no no toca', async () => {
    const { deps, clics, preguntas } = fakes([bot('Descargar PDF')], false)
    const r = await intentarClicPorVoz('hacé clic en Descargar', deps)
    expect(preguntas).toHaveLength(1)
    expect(clics).toEqual([])
    expect(r).toEqual({ manejado: true, ok: false, mensaje: TEXTOS_ASISTENTE_ES.CLIC_NO_PUDE })
  })

  it('botón parecido y el usuario confirma: hace clic', async () => {
    const { deps, clics } = fakes([bot('Descargar PDF', 7, 8)], true)
    const r = await intentarClicPorVoz('hacé clic en Descargar', deps)
    expect(r.manejado && r.ok).toBe(true)
    expect(clics).toEqual([[7, 8]])
  })

  it('sin botón que se parezca: avisa y no toca', async () => {
    const { deps, clics } = fakes([bot('Cancelar')])
    const r = await intentarClicPorVoz('hacé clic en Enviar', deps)
    expect(r).toEqual({ manejado: true, ok: false, mensaje: TEXTOS_ASISTENTE_ES.CLIC_NO_ENCUENTRO('enviar') })
    expect(clics).toEqual([])
  })

  it('fuera de Windows dice que no sirve', async () => {
    const { deps } = fakes([bot('Descargar')])
    const r = await intentarClicPorVoz('hacé clic en Descargar', { ...deps, enWindows: false })
    expect(r).toEqual({ manejado: true, ok: false, mensaje: TEXTOS_ASISTENTE_ES.CLIC_NO_SO })
  })
})
