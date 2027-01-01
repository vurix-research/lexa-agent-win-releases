import { describe, expect, it, vi } from 'vitest'
import { expandirEvento, MAX_OCURRENCIAS, type VEvento } from '../../src/core/ical.js'

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp/lexa-test-userdata' },
  safeStorage: { isEncryptionAvailable: () => false },
}))

const local = (y: number, m: number, d: number, h = 0, mi = 0) => new Date(y, m - 1, d, h, mi).getTime()

function evento(inicio: number, rrule: string, extra: Partial<VEvento> = {}): VEvento {
  return {
    titulo: 'Recurrente',
    inicio,
    fin: inicio + 60 * 60 * 1000,
    lugar: '',
    enlace: '',
    uid: 'uid-1',
    rrule,
    exdates: [],
    todoElDia: false,
    ...extra,
  }
}

describe('expandirEvento: el tope cuenta desde el rango visible', () => {
  it('un diario que empezó hace años muestra las ocurrencias del rango pedido', () => {
    // Antes del fix, 400 pasos desde 2024 terminaban en 2025 y el rango de diciembre salía vacío.
    const ev = evento(local(2024, 1, 1, 9), 'FREQ=DAILY')
    const out = expandirEvento(ev, local(2026, 12, 10), local(2026, 12, 13))
    expect(out.map((o) => o.inicio)).toEqual([
      local(2026, 12, 10, 9),
      local(2026, 12, 11, 9),
      local(2026, 12, 12, 9),
    ])
  })

  it('un diario con más de 400 días de historial sigue saliendo en la vista semana', () => {
    const ev = evento(local(2020, 6, 1, 8), 'FREQ=DAILY')
    const out = expandirEvento(ev, local(2026, 12, 7), local(2026, 12, 14))
    expect(out).toHaveLength(7)
    expect(out[0]!.inicio).toBe(local(2026, 12, 7, 8))
  })

  it('el tope de MAX_OCURRENCIAS sigue aplicando dentro del rango visible', () => {
    const ev = evento(local(2026, 1, 1, 9), 'FREQ=DAILY')
    const out = expandirEvento(ev, local(2026, 1, 1), local(2028, 1, 1))
    expect(out).toHaveLength(MAX_OCURRENCIAS)
    expect(out[0]!.inicio).toBe(local(2026, 1, 1, 9))
  })

  it('semanal con BYDAY e INTERVAL=2 mantiene la fase de las semanas', () => {
    // 2024-01-01 es lunes. Semanas 0, 2, 4... desde el inicio, lunes y miércoles.
    const inicio = local(2024, 1, 1, 10)
    const ev = evento(inicio, 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE')
    const desde = local(2026, 12, 1)
    const hasta = local(2026, 12, 31)
    const out = expandirEvento(ev, desde, hasta).map((o) => o.inicio)

    const esperado: number[] = []
    const ancla = new Date(2024, 0, 1)
    for (let k = 0; k < 2000; k++) {
      const d = new Date(ancla.getFullYear(), ancla.getMonth(), ancla.getDate() + k, 10)
      if (d.getTime() > hasta) break
      if (d.getTime() < desde) continue
      const semanaOk = Math.floor(k / 7) % 2 === 0
      const diaOk = d.getDay() === 1 || d.getDay() === 3
      if (semanaOk && diaOk) esperado.push(d.getTime())
    }
    expect(out).toEqual(esperado)
    expect(out.length).toBeGreaterThan(0)
  })

  it('mensual sin COUNT sale en el rango aunque el inicio sea viejo', () => {
    const ev = evento(local(2024, 1, 15, 10), 'FREQ=MONTHLY')
    const out = expandirEvento(ev, local(2026, 11, 1), local(2026, 12, 31))
    expect(out.map((o) => o.inicio)).toEqual([local(2026, 11, 15, 10), local(2026, 12, 15, 10)])
  })

  it('con COUNT el conteo sigue desde el primer paso del evento', () => {
    const ev = evento(local(2024, 1, 1, 9), 'FREQ=DAILY;COUNT=3')
    expect(expandirEvento(ev, local(2026, 12, 1), local(2026, 12, 31))).toEqual([])
    const primeras = expandirEvento(ev, local(2024, 1, 1), local(2024, 12, 31))
    expect(primeras).toHaveLength(3)
  })

  it('EXDATE de una ocurrencia reciente se respeta con el rango nuevo', () => {
    const ev = evento(local(2024, 1, 1, 9), 'FREQ=DAILY', { exdates: [local(2026, 12, 11, 9)] })
    const out = expandirEvento(ev, local(2026, 12, 10), local(2026, 12, 13)).map((o) => o.inicio)
    expect(out).toEqual([local(2026, 12, 10, 9), local(2026, 12, 12, 9)])
  })
})
