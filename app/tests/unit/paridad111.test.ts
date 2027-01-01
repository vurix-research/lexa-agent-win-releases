import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mirarAntes, limpiarPendienteAgenda, type BackendAgenda, type EventoNuevo } from '../../src/core/agendaVoz'
import type { Evento } from '../../src/core/agenda'
import { pierdeTexto, postprocesarDictado } from '../../src/core/dictadoPost'
import { agregar, leer } from '../../src/core/historial'
import { procesarFrase } from '../../src/core/ordenes/index'
import { hayPrivada } from '../../src/core/vision'
import { esOtraVentana, parsearVentana } from '../../src/main/ventanaActiva'
import { mirarPantalla } from '../../src/main/vision'

const LARGO = 'mañana a la tarde tengo que llamar al contador para revisar los números del trimestre con Camila y Lucas'

describe('dictado: la IA no puede perder texto', () => {
  it('menos de la mitad de lo dicho no sirve', () => {
    expect(pierdeTexto(LARGO, 'Llamar al contador.')).toBe(true)
    expect(pierdeTexto(LARGO, `${LARGO}.`)).toBe(false)
  })

  it('las muletillas, lo repetido, lo corto y las correcciones no cuentan', () => {
    expect(pierdeTexto('eh este bueno eh em tipo eh nos vemos eh em mañana mañana a las cinco', 'Nos vemos mañana a las cinco.')).toBe(false)
    expect(pierdeTexto('comprar pan y leche', 'Pan.')).toBe(false)
    expect(pierdeTexto(`${LARGO} perdón, solo llamar`, 'Mañana tengo que llamar al contador.')).toBe(false)
  })

  it('si la IA pierde texto se pega lo local', async () => {
    const r = await postprocesarDictado(LARGO, {
      atajos: [],
      reglas: [{ id: 1, patron: '*', estilo: 'mail' }],
      ventana: { clase: 'outlook', titulo: '' },
      ia: async () => 'Llamar.',
    })
    expect(r).toMatchObject({ texto: LARGO, fuente: 'local' })
  })
})

describe('dictado: misma ventana', () => {
  it('lee la ventana y distingue dos de la misma app', () => {
    const a = parsearVentana('Notepad\tuno\th10')
    expect(a).toEqual({ clase: 'notepad', titulo: 'uno', id: 'h10' })
    expect(esOtraVentana(a, parsearVentana('Notepad\tdos\th11'))).toBe(true)
    expect(esOtraVentana(a, parsearVentana('Notepad\tuno (cambió el título)\th10'))).toBe(false)
  })

  it('ante la duda se pega', () => {
    const a = parsearVentana('Notepad\tuno\th10')
    expect(esOtraVentana(a, { clase: 'desconocida', titulo: '' })).toBe(false)
    expect(esOtraVentana(parsearVentana('Notepad\tuno'), a)).toBe(false)
    expect(parsearVentana('Notepad\tuno\th0')).toEqual({ clase: 'notepad', titulo: 'uno' })
  })
})

it('historial: guarda lo que se oyó solo si es distinto', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'lexa-oido-'))
  const f = path.join(dir, 'h.jsonl')
  await agregar(f, { texto: 'Hola, Ana.', oido: 'eh hola ana' })
  await agregar(f, { texto: 'Hola', oido: ' Hola ' })
  const [b, a] = await leer(f)
  expect(a!.oido).toBe('eh hola ana')
  expect(b).not.toHaveProperty('oido')
  await rm(dir, { recursive: true })
})

describe('agenda: mira antes de anotar', () => {
  const AHORA = new Date(2026, 11, 14, 12)
  const ev = (titulo: string, h: number, m = 0, todo = false): Evento => {
    const i = new Date(2026, 11, 15, h, m)
    return { id: 1, titulo, inicio: i.toISOString(), fin: new Date(i.getTime() + 3_600_000).toISOString(), lugar: '', todo_el_dia: todo, creada: '' }
  }
  const nuevo: EventoNuevo = { titulo: 'Dentista', inicio: new Date(2026, 11, 15, 10), fin: null, todoElDia: false, lugar: '' }
  beforeEach(() => limpiarPendienteAgenda())

  it('encuentra el repetido y los que se cruzan', () => {
    expect(mirarAntes(nuevo, [ev('dentista', 10)]).igual?.titulo).toBe('dentista')
    expect(mirarAntes(nuevo, [ev('Clase', 9, 30), ev('Gimnasio', 11), ev('Feriado', 0, 0, true)]).cruces.map((e) => e.titulo)).toEqual(['Clase'])
  })

  const armar = (hay: Evento[]) => {
    const crear = vi.fn(async (p: EventoNuevo) => ({ ...ev(p.titulo, 10), inicio: p.inicio.toISOString() }))
    const backend = { buscar: async () => hay, crear } as unknown as BackendAgenda
    const decir = (f: string) =>
      procesarFrase(f, {
        rutas: { tareasPath: '/nunca/t.json', agendaPath: '/nunca/a.json' },
        usarLlm: false,
        ahora: AHORA,
        agenda: { backend: async () => backend, deshacer: async () => null, ahoraMs: () => AHORA.getTime() },
      })
    return { crear, decir }
  }

  it('el repetido no se anota otra vez', async () => {
    const { crear, decir } = armar([ev('dentista', 10)])
    expect((await decir('agendá dentista mañana a las 10')).texto).toMatch(/Ya estaba/)
    expect(crear).not.toHaveBeenCalled()
  })

  it('si se cruza pregunta: con sí anota, con no deja todo igual', async () => {
    const a = armar([ev('Clase', 9, 30)])
    expect((await a.decir('agendá dentista mañana a las 10')).texto).toMatch(/Se cruza con «Clase» \(09:30\)/)
    expect(a.crear).not.toHaveBeenCalled()
    await a.decir('sí')
    expect(a.crear).toHaveBeenCalledTimes(1)
    const b = armar([ev('Clase', 9, 30)])
    await b.decir('agendá dentista mañana a las 10')
    expect((await b.decir('no')).texto).toMatch(/no agendé/)
    expect(b.crear).not.toHaveBeenCalled()
  })
})

describe('mirar la pantalla: ventanas privadas', () => {
  it('reconoce Proton Mail y los gestores de contraseñas', () => {
    expect(hayPrivada(['Inbox | Proton Mail - Firefox'])).toBe(true)
    expect(hayPrivada(['Bitwarden'])).toBe(true)
    expect(hayPrivada(['Documento 1 - Word'])).toBe(false)
  })

  it('con una a la vista, o sin saber qué hay, no captura', async () => {
    const capturar = vi.fn(async () => 'QUJD')
    const cfg = { proveedor: 'anthropic' as const, key: 'clave-falsa', modelo: '', url: '' }
    for (const ventanas of [async () => ['Proton Pass'], async () => null]) {
      expect((await mirarPantalla('qué hay', { cfg, usoPath: '/nunca/uso.jsonl', capturar, ventanas })).ok).toBe(false)
    }
    expect(capturar).not.toHaveBeenCalled()
  })
})
