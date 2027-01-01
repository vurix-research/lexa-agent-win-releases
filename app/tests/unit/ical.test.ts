import { describe, expect, it, vi } from 'vitest'
import {
  expandirEvento,
  normalizarUrl,
  ocurrencias,
  parseDuracion,
  parseFecha,
  parsearHostsExtra,
  parsearIcal,
  pareceIcal,
  urlPermitida,
  type VEvento,
} from '../../src/core/ical.js'
import { descargarIcal, type FetchLike } from '../../src/main/calendarioIcal.js'

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp/lexa-test-userdata' },
  safeStorage: { isEncryptionAvailable: () => false },
}))

const DIA = 86_400_000
const local = (y: number, m: number, d: number, h = 0, mi = 0) => new Date(y, m - 1, d, h, mi).getTime()

function ics(...lineas: string[]): string {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', ...lineas, 'END:VCALENDAR'].join('\r\n')
}

describe('parsearIcal', () => {
  it('lee SUMMARY con escapes, LOCATION y líneas plegadas', () => {
    const evs = parsearIcal(
      ics(
        'BEGIN:VEVENT',
        'UID:abc-1',
        'SUMMARY:Reunión\\, equipo \\; ',
        ' larga',
        'LOCATION:Sala 2',
        'DTSTART:20260301T100000Z',
        'DTEND:20260301T110000Z',
        'END:VEVENT',
      ),
    )
    expect(evs).toHaveLength(1)
    expect(evs[0]!.titulo).toBe('Reunión, equipo ; larga')
    expect(evs[0]!.lugar).toBe('Sala 2')
    expect(evs[0]!.uid).toBe('abc-1')
    expect(evs[0]!.inicio).toBe(Date.UTC(2026, 2, 1, 10))
    expect(evs[0]!.fin).toBe(Date.UTC(2026, 2, 1, 11))
  })

  it('respeta TZID (Buenos Aires, UTC-3 sin horario de verano)', () => {
    const f = parseFecha('20260301T100000', { TZID: 'America/Argentina/Buenos_Aires' })
    expect(f?.epoch).toBe(Date.UTC(2026, 2, 1, 13))
    expect(f?.todoElDia).toBe(false)
  })

  it('día completo (VALUE=DATE) cae a medianoche local y dura un día', () => {
    const evs = parsearIcal(
      ics('BEGIN:VEVENT', 'SUMMARY:Feriado', 'DTSTART;VALUE=DATE:20260305', 'END:VEVENT'),
    )
    expect(evs[0]!.todoElDia).toBe(true)
    expect(evs[0]!.inicio).toBe(local(2026, 3, 5))
    expect(evs[0]!.fin).toBe(local(2026, 3, 5) + DIA)
  })

  it('DURATION sin DTEND: PT1H30M suma 90 minutos', () => {
    const evs = parsearIcal(
      ics('BEGIN:VEVENT', 'SUMMARY:Corto', 'DTSTART:20260301T100000Z', 'DURATION:PT1H30M', 'END:VEVENT'),
    )
    expect(evs[0]!.fin - evs[0]!.inicio).toBe(90 * 60_000)
    expect(parseDuracion('P1DT2H')).toBe(26 * 3_600_000)
    expect(parseDuracion('basura')).toBe(0)
  })

  it('sin fin ni duración: una hora (o un día si es de día completo)', () => {
    const evs = parsearIcal(ics('BEGIN:VEVENT', 'DTSTART:20260301T100000Z', 'END:VEVENT'))
    expect(evs[0]!.fin - evs[0]!.inicio).toBe(3_600_000)
    expect(evs[0]!.titulo).toBe('Evento')
  })

  it('descarta VEVENT sin inicio válido', () => {
    expect(parsearIcal(ics('BEGIN:VEVENT', 'SUMMARY:Sin hora', 'END:VEVENT'))).toEqual([])
  })
})

describe('expansión de recurrencias', () => {
  const base = (over: Partial<VEvento>): VEvento => ({
    titulo: 'Clase',
    inicio: local(2026, 3, 2, 9),
    fin: local(2026, 3, 2, 10),
    lugar: '',
    enlace: '',
    uid: 'u',
    rrule: '',
    exdates: [],
    todoElDia: false,
    ...over,
  })

  it('WEEKLY con BYDAY=MO,WE y COUNT=4, con una excepción', () => {
    // 2026-03-02 es lunes.
    const ev = base({
      rrule: 'FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4',
      exdates: [local(2026, 3, 4, 9)],
    })
    const out = expandirEvento(ev, local(2026, 1, 1), local(2026, 12, 31))
    expect(out.map((o) => new Date(o.inicio).getDate())).toEqual([2, 9, 11])
  })

  it('DAILY con UNTIL corta en la fecha indicada', () => {
    const ev = base({ rrule: 'FREQ=DAILY;UNTIL=20260304T235959' })
    const out = expandirEvento(ev, local(2026, 3, 1), local(2026, 3, 31))
    expect(out.map((o) => new Date(o.inicio).getDate())).toEqual([2, 3, 4])
  })

  it('ventana que cae años después: un DAILY viejo igual muestra hoy', () => {
    const ev = base({ inicio: local(2015, 1, 1, 8), fin: local(2015, 1, 1, 9), rrule: 'FREQ=DAILY' })
    const hoy = local(2026, 6, 10)
    const out = expandirEvento(ev, hoy, hoy + DIA)
    expect(out).toHaveLength(1)
    expect(new Date(out[0]!.inicio).getHours()).toBe(8)
  })

  it('MONTHLY anclado al día 31: febrero se salta, no se corre', () => {
    const ev = base({ inicio: local(2026, 1, 31, 9), fin: local(2026, 1, 31, 10), rrule: 'FREQ=MONTHLY' })
    const out = expandirEvento(ev, local(2026, 2, 1), local(2026, 4, 30))
    expect(out.map((o) => new Date(o.inicio).getMonth() + 1)).toEqual([3])
  })

  it('evento de día completo en EXDATE excluye el día', () => {
    const ev: VEvento = {
      titulo: 'Gym',
      inicio: local(2026, 3, 2),
      fin: local(2026, 3, 3),
      lugar: '',
      enlace: '',
      uid: '',
      rrule: 'FREQ=DAILY;COUNT=3',
      exdates: [local(2026, 3, 3)],
      todoElDia: true,
    }
    const out = ocurrencias([ev], local(2026, 3, 1), local(2026, 3, 10))
    expect(out.map((o) => new Date(o.inicio).getDate())).toEqual([2, 4])
  })

  it('ocurrencias de varios eventos salen ordenadas', () => {
    const a = base({ titulo: 'B', inicio: local(2026, 3, 5, 15), fin: local(2026, 3, 5, 16) })
    const b = base({ titulo: 'A', inicio: local(2026, 3, 5, 9), fin: local(2026, 3, 5, 10) })
    const out = ocurrencias([a, b], local(2026, 3, 5), local(2026, 3, 6))
    expect(out.map((o) => o.titulo)).toEqual(['A', 'B'])
  })
})

describe('reglas de host', () => {
  it('webcal se convierte a https', () => {
    expect(normalizarUrl('webcal://p01-caldav.icloud.com/x.ics')).toBe('https://p01-caldav.icloud.com/x.ics')
  })

  it('acepta https de Google, Outlook y subdominios de iCloud', () => {
    expect(urlPermitida('https://calendar.google.com/calendar/ical/a%40b/private-x/basic.ics')).toBe(true)
    expect(urlPermitida('https://outlook.live.com/owa/calendar/x/calendar.ics')).toBe(true)
    expect(urlPermitida('https://p12-caldav.icloud.com/published/2/abc')).toBe(true)
    expect(urlPermitida('webcal://calendar.google.com/x.ics')).toBe(true)
  })

  it('rechaza http, hosts ajenos, sufijos falsos y credenciales en la URL', () => {
    expect(urlPermitida('http://calendar.google.com/x.ics')).toBe(false)
    expect(urlPermitida('https://evil.com/x.ics')).toBe(false)
    expect(urlPermitida('https://calendar.google.com.evil.com/x.ics')).toBe(false)
    expect(urlPermitida('https://icloud.com.evil.net/x.ics')).toBe(false)
    expect(urlPermitida('https://user:pass@calendar.google.com/x.ics')).toBe(false)
    expect(urlPermitida('no es una url')).toBe(false)
  })

  it('hosts extra de Ajustes se limpian y se aceptan solo si son host', () => {
    const extra = parsearHostsExtra(' Mi.Calendario.com. ; https://x.org , con espacio.net , ')
    expect(extra).toEqual(['mi.calendario.com', 'con espacio.net'].filter((h) => !h.includes(' ')))
    expect(urlPermitida('https://mi.calendario.com/cal.ics', extra)).toBe(true)
    expect(urlPermitida('https://otro.org/cal.ics', extra)).toBe(false)
  })

  it('pareceIcal exige VCALENDAR o VEVENT', () => {
    expect(pareceIcal('BEGIN:VCALENDAR\nEND:VCALENDAR')).toBe(true)
    expect(pareceIcal('<html>login</html>')).toBe(false)
  })
})

describe('descargarIcal (fetch falso, sin red)', () => {
  const URL_OK = 'https://calendar.google.com/calendar/ical/secreto%40x/private-tok/basic.ics'
  const respuesta = (body: string, init: ResponseInit = {}) => new Response(body, { status: 200, ...init })

  it('baja y devuelve el texto', async () => {
    const f: FetchLike = async () => respuesta(ics('BEGIN:VEVENT', 'DTSTART:20260301T100000Z', 'END:VEVENT'))
    const r = await descargarIcal(URL_OK, [], f)
    expect(r.ok).toBe(true)
  })

  it('no sigue redirecciones a hosts no permitidos', async () => {
    const f: FetchLike = async () =>
      new Response(null, { status: 302, headers: { location: 'https://evil.com/robar' } })
    const r = await descargarIcal(URL_OK, [], f)
    expect(r).toEqual({ ok: false, motivo: 'host' })
  })

  it('rechaza un cuerpo que no es iCal y uno que supera el tamaño', async () => {
    const html: FetchLike = async () => respuesta('<html>nope</html>')
    expect(await descargarIcal(URL_OK, [], html)).toEqual({ ok: false, motivo: 'formato' })
    const grande: FetchLike = async () =>
      respuesta('x', { headers: { 'content-length': String(3 * 1024 * 1024) } })
    expect(await descargarIcal(URL_OK, [], grande)).toEqual({ ok: false, motivo: 'tamano' })
  })

  it('el error nunca incluye la URL', async () => {
    const f: FetchLike = async () => {
      throw new Error(`fallo en ${URL_OK}`)
    }
    const r = await descargarIcal(URL_OK, [], f)
    expect(JSON.stringify(r)).not.toContain('secreto')
    expect(JSON.stringify(r)).not.toContain('private-tok')
  })
})
