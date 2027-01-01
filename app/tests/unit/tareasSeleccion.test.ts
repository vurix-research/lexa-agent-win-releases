import { describe, expect, it, vi } from 'vitest'
import {
  alternarTodas,
  idsVisibles,
  podarSeleccion,
  textoContadorSeleccion,
} from '../../src/core/seleccionTareas.js'

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp/lexa-test-userdata' },
  safeStorage: { isEncryptionAvailable: () => false },
}))

describe('selección de tareas', () => {
  const grupos = [
    { titulo: 'Vencidas', items: [{ id: 4 }, { id: 2 }] },
    { titulo: 'Hoy', items: [{ id: 7 }] },
  ]

  it('idsVisibles junta los ids de todos los grupos en orden', () => {
    expect(idsVisibles(grupos)).toEqual([4, 2, 7])
    expect(idsVisibles([])).toEqual([])
  })

  it('podarSeleccion descarta ids que ya no están en la lista', () => {
    const out = podarSeleccion(new Set([2, 9]), [4, 2, 7])
    expect([...out]).toEqual([2])
  })

  it('alternarTodas elige todas y, con todas elegidas, vacía', () => {
    const vis = [4, 2, 7]
    const todas = alternarTodas(new Set([2]), vis)
    expect([...todas].sort()).toEqual([2, 4, 7])
    expect(alternarTodas(todas, vis).size).toBe(0)
  })

  it('alternarTodas sin lista visible deja vacío', () => {
    expect(alternarTodas(new Set(), []).size).toBe(0)
  })

  it('el contador usa el formato de Linux «n de total»', () => {
    expect(textoContadorSeleccion(2, 5)).toBe('2 de 5')
  })
})
