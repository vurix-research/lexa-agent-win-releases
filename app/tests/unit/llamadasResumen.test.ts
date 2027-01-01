import { describe, expect, it } from 'vitest'
import { CHARS_PARTE, SYSTEM_PARTE, parsearResumen, partirTexto, resumirTranscripcion } from '../../src/core/llamadasResumen'

describe('resumen con Lexa', () => {
  it('lee el JSON aunque venga con texto o cercas alrededor', () => {
    const r = parsearResumen('Acá va:\n```json\n{"tipo":"clase","titulo":"Álgebra","resumen":"## Temas","decisiones":["x"],"tareas":[{"texto":"Estudiar","responsable":"Yo"},"Leer cap. 2"]}\n```')
    expect(r).toEqual({
      tipo: 'clase',
      titulo: 'Álgebra',
      resumen: '## Temas',
      decisiones: ['x'],
      tareas: [
        { texto: 'Estudiar', responsable: 'Yo' },
        { texto: 'Leer cap. 2', responsable: '' },
      ],
    })
  })

  it('devuelve null si no hay JSON', () => {
    expect(parsearResumen('no sé')).toBeNull()
    expect(parsearResumen('{roto')).toBeNull()
  })

  it('partirTexto no deja partes más largas que el máximo', () => {
    const texto = Array.from({ length: 500 }, (_, i) => `línea ${i} ${'x'.repeat(50)}`).join('\n')
    const partes = partirTexto(texto)
    expect(partes.length).toBeGreaterThan(1)
    for (const p of partes) expect(p.length).toBeLessThanOrEqual(CHARS_PARTE)
    expect(partes.join('\n').replace(/\n/g, '')).toBe(texto.replace(/\n/g, ''))
  })

  it('resume un texto corto con una sola llamada que incluye las notas', async () => {
    const usos: string[] = []
    const r = await resumirTranscripcion({
      transcripcion: '01:00 hola',
      misNotas: 'precio',
      consultar: async (_s, u) => {
        usos.push(u)
        return JSON.stringify({ tipo: 'llamada', titulo: 'T', resumen: 'R', decisiones: [], tareas: [] })
      },
    })
    expect(r?.titulo).toBe('T')
    expect(usos.length).toBe(1)
    expect(usos[0]).toContain('NOTAS DEL USUARIO')
    expect(usos[0]).toContain('01:00 hola')
  })

  it('texto largo: primero viñetas por parte y después el resumen final', async () => {
    const largo = Array.from({ length: 2000 }, (_, i) => `frase ${i} ${'y'.repeat(40)}`).join('\n')
    let llamadas = 0
    const r = await resumirTranscripcion({
      transcripcion: largo,
      consultar: async (sistema) => {
        llamadas++
        if (sistema === SYSTEM_PARTE) return '- punto'
        return JSON.stringify({ titulo: 'Final', resumen: 'ok' })
      },
    })
    expect(r?.titulo).toBe('Final')
    expect(llamadas).toBeGreaterThan(2)
  })

  it('sin transcripción ni notas no llama a la IA', async () => {
    let llamadas = 0
    const r = await resumirTranscripcion({
      transcripcion: '  ',
      misNotas: '',
      consultar: async () => {
        llamadas++
        return '{}'
      },
    })
    expect(r).toBeNull()
    expect(llamadas).toBe(0)
  })
})
