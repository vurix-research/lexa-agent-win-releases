import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as agenda from '../../src/core/agenda'
import { limpiarPendienteAgenda, type BackendAgenda } from '../../src/core/agendaVoz'
import { parseEventoEn, partirCuandoEn } from '../../src/core/calParse'
import { parsearClic } from '../../src/core/clic'
import { setHttpGetJson } from '../../src/core/clima'
import { idiomaDeFrase } from '../../src/core/idioma'
import { configurarCompu } from '../../src/core/ordenes/compu'
import { clasificar, procesarFrase } from '../../src/core/ordenes/index'
import { respaldoLlm } from '../../src/core/ordenes/llmRespaldo'
import * as tareas from '../../src/core/tareas'
import { parsearMirar } from '../../src/core/vision'
import { elegirVoz } from '../../src/core/voz'

// Jueves 31 de diciembre: fin de mes y de año, donde «mañana» fallaba.
const AHORA = new Date(2026, 11, 31, 19, 8)

const dirs: string[] = []
function armar() {
  const d = mkdtempSync(path.join(tmpdir(), 'lexa-en-'))
  dirs.push(d)
  const rutas = { tareasPath: path.join(d, 't.json'), agendaPath: path.join(d, 'a.json') }
  const backend: BackendAgenda = {
    buscar: (desde, hasta) => agenda.eventosRango(rutas.agendaPath, desde, hasta),
    crear: (p) =>
      agenda.crear(rutas.agendaPath, { titulo: p.titulo, inicio: p.inicio.toISOString(), fin: p.fin?.toISOString() ?? null, todo_el_dia: p.todoElDia }),
    mover: async (id, inicio) =>
      (await agenda.actualizar(rutas.agendaPath, id, { inicio: inicio.toISOString(), fin: new Date(inicio.getTime() + 3_600_000).toISOString() }))!,
    borrar: async (id) => {
      await agenda.borrar(rutas.agendaPath, id)
    },
  }
  const opts = {
    rutas,
    ahora: AHORA,
    usarLlm: false,
    aprendidasPath: path.join(d, 'ap.json'),
    agenda: { backend: async () => backend, deshacer: async () => 'x' },
  }
  return { rutas, decir: async (f: string) => (await procesarFrase(f, opts)).texto }
}

beforeEach(() => limpiarPendienteAgenda())
afterEach(() => {
  setHttpGetJson(null)
  configurarCompu(null)
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

describe('idioma de la frase', () => {
  it('decide por las palabras, y el español con inglés es español', () => {
    for (const f of ['what time is it', 'open Gmail', '15 percent of 230', 'a 10 minute timer', 'work mode', 'yes', 'click on seven']) {
      expect(idiomaDeFrase(f, 'es'), f).toBe('en')
    }
    for (const f of ['abrí Spotify', 'poné play', 'el timer', 'mandá el mail', 'sí', 'agendá meeting con Ana mañana']) {
      expect(idiomaDeFrase(f, 'en'), f).toBe('es')
    }
  })

  it('ante la duda, el de la app', () => {
    expect(idiomaDeFrase('YouTube', 'en')).toBe('en')
    expect(idiomaDeFrase('YouTube', 'es')).toBe('es')
    expect(idiomaDeFrase('ok', 'es')).toBe('es')
  })
})

describe('cuándo en inglés', () => {
  it('am, pm, sin sufijo y días', () => {
    expect(partirCuandoEn('call Camila at 5 pm', AHORA)).toMatchObject({ resto: 'call Camila', hora: 17, dia: null })
    expect(partirCuandoEn('send it tomorrow at 9 a.m.', AHORA)).toMatchObject({ resto: 'send it', hora: 9 })
    expect(partirCuandoEn('dinner on Friday at noon', AHORA)).toMatchObject({ resto: 'dinner', hora: 12 })
    expect(partirCuandoEn('gym at 3', AHORA).hora).toBe(15)
    expect(partirCuandoEn('gym at 10', AHORA).hora).toBe(10)
    expect(partirCuandoEn('12 am', AHORA).hora).toBe(0)
    expect(partirCuandoEn("prepare tomorrow's demo", AHORA)).toMatchObject({ resto: "prepare tomorrow's demo", dia: null })
  })

  it('el título conserva las mayúsculas y no arrastra pm ni artículos', () => {
    expect(parseEventoEn('schedule lunch with Lucia tomorrow at 1 pm', AHORA).titulo).toBe('Lunch with Lucia')
    expect(parseEventoEn('schedule a dentist appointment on Monday at 10 am', AHORA).titulo).toBe('Dentist appointment')
    expect(parseEventoEn('add a meeting with Camila tomorrow at 3 pm to my calendar', AHORA).titulo).toBe('Meeting with Camila')
  })
})

describe('mover: el artículo y el «cuándo» no son parte del nombre', () => {
  it('corta donde empieza el día, en los dos idiomas', () => {
    expect(clasificar('move the dentist to Friday at 10')).toMatchObject({ q: 'dentist', extra: 'friday at 10' })
    expect(clasificar('mové el dentista al viernes a las 11')).toMatchObject({ q: 'dentista', extra: 'viernes a las 11' })
    expect(clasificar('mové la llamada a Juan a las 5').extra).toBe('5')
  })
})

describe('órdenes en inglés sin IA', () => {
  it('hora, fecha, cuentas y batería', async () => {
    configurarCompu({
      carpetas: () => ({}) as never,
      abrir: async () => true,
      bateria: async () => ({ n: 80, enchufada: false }),
      avisarEn: () => {},
      comprimir: async () => true,
    })
    const { decir } = armar()
    expect(await decir('what time is it')).toBe("It's 7:08 PM.")
    expect(await decir("What's the date today?")).toBe('Today is Thursday, December 31.')
    expect(await decir('what day is it today')).toBe('Today is Thursday, December 31.')
    expect(await decir("what's 15 percent of 230")).toBe('That is 34.5.')
    expect(await decir('15 percent of 230')).toBe('That is 34.5.')
    expect(await decir("what's 48 times 12")).toBe('That is 576.')
    expect(await decir('how much battery do I have left')).toBe('80 percent left.')
    expect(await decir('a 10 minute timer')).toBe('Done, I’ll tell you in 10 min (keep Lexa open).')
    expect(await decir('what time is it in Tokyo')).toMatch(/^In Tokyo it is \d{1,2}:\d{2} (AM|PM)\.$/)
    expect(await decir('qué hora es')).toBe('Son las 19:08.')
  })

  it('abrir sí, cerrar todavía no', async () => {
    const { decir } = armar()
    expect(await decir('open the calculator')).toBe('I would open Calculator.')
    expect(await decir('close Notepad')).toBe("I can't close apps yet.")
    expect(await decir('abrí la calculadora')).toBe('Abriría la calculadora.')
  })

  it('clima: °F solo en inglés y en Estados Unidos', async () => {
    const pedidos: string[] = []
    let pais = 'US'
    setHttpGetJson(async (u) => {
      pedidos.push(u)
      return u.includes('geocoding')
        ? { results: [{ name: new URL(u).searchParams.get('name'), latitude: 1, longitude: 2, country_code: pais, admin1: 'Washington' }] }
        : { current: { temperature_2m: 50, apparent_temperature: 48 }, daily: { temperature_2m_max: [55, 52], temperature_2m_min: [40, 41], precipitation_probability_max: [10, 60] } }
    })
    const { decir } = armar()
    expect(await decir('will it rain tomorrow in Seattle')).toBe('Tomorrow in Seattle, Washington: 41 to 52°F. Chance of rain ~60%.')
    expect(await decir("what's the weather in Seattle")).toContain("In Seattle, Washington it's 50°F (feels like 48°F). No rain right now.")
    expect(await decir('clima en Seattle')).toContain('50°C')
    pais = 'ES'
    expect(await decir("what's the weather in Madrid")).toContain('50°C')
  })

  it('tareas y recordatorios', async () => {
    const { decir, rutas } = armar()
    expect(await decir('add send the report to my tasks')).toBe('Task added: Send the report.')
    expect(await decir('add a task to buy coffee')).toBe('Task added: Buy coffee.')
    expect(await decir('add buy bread to the list')).toBe('Task added: Buy bread.')
    expect(await decir('remind me to call Camila at 5 pm')).toBe('Reminder set: Call Camila, tomorrow at 5:00 PM.')
    expect(await decir('remind me to send the budget tomorrow at 9 am')).toBe('Reminder set: Send the budget, tomorrow at 9:00 AM.')
    expect(await decir('what tasks do I have')).toBe('Tasks: 1. Send the report; 2. Buy coffee; 3. Buy bread.')
    expect(await decir('what do I have to do today')).toContain('Tasks:')
    expect(await decir('mark send the report as done')).toBe('Done, I marked it complete: Send the report.')
    expect(await decir('I already bought coffee')).toBe('Done, I marked it complete: Buy coffee.')
    const call = (await tareas.listar(rutas.tareasPath, 'todas')).find((t) => t.texto === 'Call Camila')!
    expect(call.recordar_min).toBe(0)
    expect(new Date(call.vencimiento!).getHours()).toBe(17)
  })

  it('agenda: agendar, preguntar, mover y cancelar, a fin de año', async () => {
    const { decir } = armar()
    expect(await decir('schedule lunch with Lucia tomorrow at 1 pm')).toBe('Done: Lunch with Lucia · 1:00 PM')
    expect(await decir('schedule a dentist appointment on Monday at 10 am')).toBe('Done: Dentist appointment · 10:00 AM')
    expect(await decir('add a meeting with Camila tomorrow at 3 pm to my calendar')).toBe('Done: Meeting with Camila · 3:00 PM')
    expect(await decir('what do I have today')).toBe('You have no events today.')
    expect(await decir('what do I have tomorrow')).toBe('Your agenda for tomorrow:\n· 1:00 PM Lunch with Lucia\n· 3:00 PM Meeting with Camila')
    expect(await decir('what do I have on Friday')).toContain('Your agenda for Friday:')
    expect(await decir("what's on my calendar this week")).toContain('· Monday 10:00 AM Dentist appointment')
    expect(await decir("what's my next meeting")).toBe('Your next event: Lunch with Lucia, tomorrow at 1:00 PM.')
    expect(await decir('move the lunch with Lucia to Friday at 2 pm')).toBe('Move Lunch with Lucia to 2:00 PM? Say yes or no.')
    expect(await decir('yes')).toBe('Done, Lunch with Lucia at 2:00 PM.')
    expect(await decir('move the dentist to Friday at 10')).toBe('Move Dentist appointment to Friday at 10:00 AM? Say yes or no.')
    expect(await decir('no')).toBe('Canceled.')
    expect(await decir('cancel the meeting with Camila')).toBe('Cancel Meeting with Camila? Say yes or no.')
    expect(await decir('yes')).toBe('Canceled Meeting with Camila.')
    expect(await decir('undo that')).toBe('Undone')
  })

  it('«qué tengo mañana» a fin de mes, en español', async () => {
    const { decir, rutas } = armar()
    expect(await decir('agendá dentista mañana a las 10')).toBe('Listo: Dentista · 10:00')
    expect(await decir('qué tengo mañana')).toBe('Agenda de mañana:\n· 10:00 Dentista')
    expect(await agenda.listar(rutas.agendaPath, 'manana', AHORA)).toHaveLength(1)
  })

  it('enseñar una frase con dos órdenes', async () => {
    const { decir } = armar()
    expect(await decir('when I say work mode, open the calculator and my downloads')).toBe(
      "Done: when you say «work mode», I'll do this: open the calculator and my downloads.",
    )
    // Sin la parte de Windows, «my downloads» no se puede abrir: alcanza con que corran las dos.
    expect(await decir('Work mode.')).toBe("I would open Calculator. Couldn't finish. Try again.")
    expect(await decir('when I say party, dance on the table')).toContain("I can't learn that yet")
  })

  it('lo que no entiende, lo dice en el idioma de la persona', async () => {
    const { decir } = armar()
    expect(await decir('how tall is Mount Everest')).toBe("I didn't understand that.")
    expect(await decir('contame un chiste')).toBe('No entendí esa orden.')
  })
})

describe('pantalla y voz', () => {
  it('las frases de pantalla van a mirar o a hacer clic', () => {
    expect(parsearMirar("what's on my screen")).toEqual({ pregunta: "What's on the screen?" })
    expect(parsearMirar('what does this error on my screen say')?.pregunta).toBe('what does this error on my screen say')
    expect(parsearClic('click on seven')).toBe('seven')
  })

  it('elige la voz del idioma del texto', () => {
    const voces = [
      { nombre: 'Sabina', cultura: 'es-MX' },
      { nombre: 'Hazel', cultura: 'en-GB' },
      { nombre: 'Zira', cultura: 'en-US' },
    ]
    expect(elegirVoz(voces)).toBe('Sabina')
    expect(elegirVoz(voces, 'en')).toBe('Zira')
  })
})

describe('antes de publicar: nunca hacer otra cosa', () => {
  const abre = [
    'close Spotify', 'quit Chrome', 'close Word', 'exit', 'cerrá Spotify', 'cierra Chrome', "don't open Spotify", 'no abras Spotify',
    'put Firefox and Spotify side by side', 'turn the volume down', 'volume up', 'turn the brightness down', 'pause the music',
    'bajá el volumen', 'Find the contract PDF', 'open Firefox', 'email me the Spotify invoice',
  ]
  it.each(abre)('%s no abre nada', async (frase) => {
    const { decir } = armar()
    expect(await decir(frase)).not.toMatch(/^(?:I would open|Abriría)/)
  })

  it('lo que no existe en Windows se dice en el idioma hablado', async () => {
    const { decir } = armar()
    expect(await decir('turn the volume down')).toBe("I can't do that on Windows yet.")
    expect(await decir('close Spotify')).toBe("I can't close apps yet.")
    expect(await decir('bajá el volumen')).toBe('Eso todavía no lo puedo hacer en Windows.')
  })

  it('enseñar no abre la app, y no aprende lo que no puede', async () => {
    const { decir } = armar()
    expect(await decir('when I say coffee, open Spotify')).toMatch(/^Done: when you say/)
    expect(await decir('when I say focus, close Spotify')).toMatch(/^I can't learn that yet/)
    expect(await decir('cuando diga café, abrí Spotify')).toMatch(/^Listo: cuando digas/)
  })

  it('las frases que promete la web', async () => {
    const { decir } = armar()
    expect(await decir('add buy coffee to tasks')).toBe('Task added: Buy coffee.')
    expect(await decir('Call the accountant tomorrow at 10')).toMatch(/^Done: Call the accountant/)
    configurarCompu({ avisarEn: () => {} } as never)
    expect(await decir('a 10 minute timer')).toMatch(/10 min/)
    configurarCompu(null)
    expect(await decir('15 percent of 230')).toBe('That is 34.5.')
    expect(await decir('Open the calendar')).toBe('I would open Calendar.')
  })

  it('en español: recordatorio con hora y tarea sin el pedido', async () => {
    const { rutas, decir } = armar()
    await decir('agregá una tarea de comprar pan')
    await decir('recordáme llamar a mamá mañana a las 10')
    const guardadas = await tareas.listar(rutas.tareasPath, 'todas', AHORA)
    expect(guardadas.map((x) => x.texto).sort()).toEqual(['Comprar pan', 'Llamar a mamá'])
  })

  it('sin IA configurada contesta en el idioma hablado, no «modo prueba»', async () => {
    const r = await respaldoLlm('something odd', { permitirRed: false }, 'en')
    expect(r.texto).toMatch(/^I didn't understand that/)
  })

  it('las frases en espa\u00f1ol que promete la web', async () => {
    const { decir } = armar()
    expect(await decir('agreg\u00e1 comprar pan a mis tareas')).toBe('Tarea anotada: Comprar pan.')
    expect(await decir('agreg\u00e1 comprar yerba a la lista')).toMatch(/yerba/i)
    expect(await decir('15 por ciento de 230')).toBe('Da 34,5.')
    expect(await decir('llamar al contador ma\u00f1ana a las 10')).toMatch(/contador/i)
    expect(await decir('cuando digo mate, abr\u00ed Spotify')).toMatch(/^Listo: cuando digas/)
  })
})
