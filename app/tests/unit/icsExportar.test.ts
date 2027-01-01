import { describe, it, expect } from 'vitest'
import { cuandoIcs, escaparIcs, tareasAIcs } from '../../src/core/icsExportar'

const AHORA = new Date(Date.UTC(2026, 11, 14, 12, 0, 0))

describe('exportar tareas a .ics', () => {
  it('escapa punto y coma, coma, barra y saltos de línea', () => {
    expect(escaparIcs('a;b,c\\d\ne')).toBe('a\\;b\\,c\\\\d\\ne')
  })

  it('una tarea con fecha sale como VTODO y VEVENT de día completo', () => {
    const ics = tareasAIcs([{ id: 7, texto: 'Pagar luz', hecha: false, vencimiento: '2026-12-20' }], AHORA)
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0')).toBe(true)
    expect(ics).toContain('BEGIN:VTODO\r\nUID:lexa-win-7@localhost')
    expect(ics).toContain('DUE;VALUE=DATE:20261220')
    expect(ics).toContain('STATUS:NEEDS-ACTION')
    expect(ics).toContain('DTSTART;VALUE=DATE:20261220')
    expect(ics).toContain('DTEND;VALUE=DATE:20261221')
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
  })

  it('una tarea con hora usa fecha-hora y dura una hora en el VEVENT', () => {
    const ics = tareasAIcs([{ id: 1, texto: 'Llamar', hecha: true, vencimiento: '2026-12-14T09:30' }], AHORA)
    expect(ics).toContain('DUE:20261214T093000')
    expect(ics).toContain('DTSTART:20261214T093000')
    expect(ics).toContain('DTEND:20261214T103000')
    expect(ics).toContain('STATUS:COMPLETED')
  })

  it('no exporta tareas sin vencimiento ni fechas que no se entienden', () => {
    const ics = tareasAIcs(
      [
        { id: 1, texto: 'Sin fecha', hecha: false, vencimiento: null },
        { id: 2, texto: 'Fecha rara', hecha: false, vencimiento: 'mañana' },
      ],
      AHORA,
    )
    expect(ics).not.toContain('BEGIN:VTODO')
  })

  it('pliega las líneas largas a 75 octetos', () => {
    const largo = 'x'.repeat(200)
    const ics = tareasAIcs([{ id: 3, texto: largo, hecha: false, vencimiento: '2026-01-01' }], AHORA)
    for (const linea of ics.split('\r\n')) {
      expect(Buffer.byteLength(linea, 'utf8')).toBeLessThanOrEqual(75)
    }
    expect(ics.replace(/\r\n /g, '')).toContain(`SUMMARY:${largo}`)
  })

  it('cuandoIcs distingue día completo de fecha-hora', () => {
    expect(cuandoIcs('2026-03-01')?.todo).toBe(true)
    expect(cuandoIcs('2026-03-01T08:05')?.valor).toBe('20260301T080500')
    expect(cuandoIcs(null)).toBeNull()
  })
})
