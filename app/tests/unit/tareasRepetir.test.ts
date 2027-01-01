import { describe, expect, it, afterEach } from 'vitest'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import * as tareas from '../../src/core/tareas'

const dirs: string[] = []
afterEach(async () => {
  for (const d of dirs.splice(0)) await fs.rm(d, { recursive: true, force: true })
})

async function archivo(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lexa-tareas-'))
  dirs.push(dir)
  return path.join(dir, 'tareas.json')
}

describe('tarea repetida marcada dos veces', () => {
  it('crea la siguiente repetición una sola vez', async () => {
    const file = await archivo()
    const t = await tareas.crear(file, 'regar plantas', { rrule: 'FREQ=DAILY' })
    const ahora = new Date('2026-12-14T10:00:00Z')

    await tareas.marcar(file, t.id, true, ahora)
    await tareas.marcar(file, t.id, true, ahora)
    await tareas.marcar(file, t.id, true, ahora)

    const store = await tareas.cargar(file)
    const repes = store.items.filter((x) => x.texto === 'regar plantas')
    expect(repes).toHaveLength(2)
    expect(repes.filter((x) => !x.hecha)).toHaveLength(1)
  })

  it('completar() por voz tampoco duplica al repetir', async () => {
    const file = await archivo()
    await tareas.crear(file, 'regar plantas', { rrule: 'FREQ=DAILY' })
    await tareas.completar(file, 'regar plantas')
    await tareas.completar(file, 'regar plantas')
    const store = await tareas.cargar(file)
    expect(store.items.filter((x) => !x.hecha)).toHaveLength(1)
  })
})

describe('tareas de hoy', () => {
  it('cuenta las hechas en el día local, también de noche', async () => {
    const file = await archivo()
    const noche = new Date(2026, 11, 14, 23, 30)
    const ayer = await tareas.crear(file, 'vieja')
    const hoy = await tareas.crear(file, 'pagar la luz')
    await tareas.crear(file, 'pendiente')
    await tareas.marcar(file, ayer.id, true, new Date(2026, 11, 13, 23, 30))
    await tareas.marcar(file, hoy.id, true, noche)
    expect(await tareas.hechasHoy(file, noche)).toBe(1)
  })

  it('de noche, lo de mañana todavía no es de hoy', async () => {
    const file = await archivo()
    await tareas.crear(file, 'mañana', { vencimiento: '2026-12-15' })
    expect(await tareas.listar(file, 'hoy', new Date(2026, 11, 14, 23, 30))).toHaveLength(0)
    expect(await tareas.listar(file, 'hoy', new Date(2026, 11, 15, 0, 30))).toHaveLength(1)
  })
})
