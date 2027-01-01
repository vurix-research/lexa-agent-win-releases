import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import * as notas from '../../src/core/llamadas'
import { htmlGrabacion, markdownGrabacion, nombreArchivo } from '../../src/core/llamadasExportar'

function store(): string {
  return path.join(mkdtempSync(path.join(tmpdir(), 'lexa-notas-')), 'notas.json')
}

describe('notas de grabaciones', () => {
  it('guarda mis notas y las recupera', async () => {
    const p = store()
    await notas.guardarMisNotas(p, 7, 'Acordar fecha')
    const n = await notas.obtener(p, 7)
    expect(n?.misNotas).toBe('Acordar fecha')
    expect(n?.estado).toBe('nueva')
  })

  it('transcripción sin texto queda como sin voz; con texto, transcrita', async () => {
    const p = store()
    const vacia = await notas.guardarTranscripcion(p, 1, [{ t: 0, quien: '', texto: '  ' }])
    expect(vacia.estado).toBe('sin_voz')
    const ok = await notas.guardarTranscripcion(p, 1, [{ t: 61, quien: '', texto: 'hola' }])
    expect(ok.estado).toBe('transcrita')
    expect(notas.transcripcionComoTexto(ok)).toBe('01:01 hola')
  })

  it('el resumen conserva el estado de tareas ya agregadas y hechas si el texto coincide', async () => {
    const p = store()
    await notas.guardarResumen(p, 2, {
      tipo: 'llamada',
      titulo: 'Cliente',
      resumen: '## Acuerdos',
      decisiones: ['Subir precio'],
      tareas: [{ texto: 'Mandar propuesta', responsable: 'Yo' }, { texto: 'Revisar contrato', responsable: '' }],
    })
    await notas.marcarTarea(p, 2, 1, true)
    await notas.marcarAgregadas(p, 2, [1])
    const r = await notas.guardarResumen(p, 2, {
      tipo: 'llamada',
      titulo: 'Cliente',
      resumen: 'nuevo',
      decisiones: [],
      tareas: [{ texto: 'Mandar propuesta', responsable: 'Yo' }],
    })
    expect(r.tareas).toEqual([{ id: 1, texto: 'Mandar propuesta', responsable: 'Yo', hecha: true, agregada: true }])
    expect(r.estado).toBe('resumida')
  })

  it('quitar y reinsertar mueven las notas entre la grabación vieja y la nueva', async () => {
    const p = store()
    await notas.guardarMisNotas(p, 5, 'nota')
    const quitadas = await notas.quitar(p, 5)
    expect(quitadas?.misNotas).toBe('nota')
    expect(await notas.obtener(p, 5)).toBeNull()
    const vuelta = await notas.reinsertar(p, 9, quitadas!)
    expect(vuelta.grabacionId).toBe(9)
    expect((await notas.obtener(p, 9))?.misNotas).toBe('nota')
  })

  it('planTrozos parte en tramos de hasta el largo pedido', () => {
    expect(notas.planTrozos(0)).toEqual([])
    expect(notas.planTrozos(1300, 600)).toEqual([
      { offset: 0, duracion: 600 },
      { offset: 600, duracion: 600 },
      { offset: 1200, duracion: 100 },
    ])
  })

  it('marcaSeg usa horas cuando hace falta', () => {
    expect(notas.marcaSeg(5)).toBe('00:05')
    expect(notas.marcaSeg(3723)).toBe('1:02:03')
  })
})

describe('exportar grabación', () => {
  const datos = { titulo: 'Reunión <cliente>', fecha: '2026-12-10T15:30:00.000Z', duracionSec: 125 }
  const n: notas.NotasGrabacion = {
    ...notas.notasVacias(3),
    estado: 'resumida',
    tipo: 'llamada',
    titulo: 'Reunión cliente',
    resumen: '## Acuerdos\n- **Precio** cerrado',
    decisiones: ['Subir precio'],
    tareas: [{ id: 1, texto: 'Mandar propuesta', responsable: 'Yo', hecha: false, agregada: false }],
    misNotas: 'Preguntar por plazos',
    transcripcion: [{ t: 65, quien: '', texto: 'Hola a todos' }],
  }

  it('markdown incluye resumen, tareas, notas y transcripción con tiempos', () => {
    const md = markdownGrabacion(datos, n)
    expect(md).toContain('# Reunión cliente')
    expect(md).toContain('## Acuerdos')
    expect(md).toContain('- [ ] Mandar propuesta (Yo)')
    expect(md).toContain('Preguntar por plazos')
    expect(md).toContain('**01:05** Hola a todos')
  })

  it('markdown sin resumen sigue siendo válido', () => {
    const md = markdownGrabacion(datos, null)
    expect(md.startsWith('# Reunión <cliente>')).toBe(true)
    expect(md).not.toContain('## ')
  })

  it('html escapa el título y pasa el resumen a HTML', () => {
    const html = htmlGrabacion(datos, { ...n, titulo: '' })
    expect(html).toContain('Reunión &lt;cliente&gt;')
    expect(html).toContain('<strong>Precio</strong>')
    expect(html).not.toContain('<cliente>')
  })

  it('nombreArchivo quita acentos y signos raros', () => {
    expect(nombreArchivo('Reunión: "clientes" / año', '2026-12-10T00:00:00Z')).toBe('Reunion-clientes-ano-2026-12-10')
  })
})
