import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import * as agenda from '../../src/core/agenda'
import * as tareas from '../../src/core/tareas'
import { semanaLunes } from '../../src/core/agenda'

describe('agenda+tareas panel helpers', () => {
  it('semanaLunes cae en lunes', () => {
    const d = semanaLunes(new Date('2026-10-30T12:00:00')) // viernes
    expect(d.getDay()).toBe(1)
  })

  it('CRUD básico agenda y tareas', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'lexa-at-'))
    const a = path.join(dir, 'agenda.json')
    const t = path.join(dir, 'tareas.json')
    const ev = await agenda.crear(a, {
      titulo: 'Dentista',
      inicio: '2026-10-30T15:00:00.000Z',
      recordar_min: 15,
    })
    expect(ev.id).toBe(1)
    const hoy = await agenda.listar(a, 'hoy', new Date('2026-10-30T12:00:00.000Z'))
    expect(hoy.length).toBe(1)
    const tarea = await tareas.crear(t, 'Llamar', { vencimiento: '2026-10-30', prioridad: 'p1' })
    const v = await tareas.vistaHoy(t, new Date('2026-10-30T12:00:00.000Z'))
    expect(v.hoy.some((x) => x.id === tarea.id)).toBe(true)
  })
})
