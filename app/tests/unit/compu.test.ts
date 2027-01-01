import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { configurarCompu, ejecutarCompu, pedidoCompu, nombreValido, type Carpeta } from '../../src/core/ordenes/compu'
import { clasificar } from '../../src/core/ordenes/clasificar'

let casa = ''
let avisos: number[] = []
let carpetas: Record<Carpeta, string>
const si = (p: string) => fs.lstat(p).then(() => true, () => false)
const hacer = (frase: string) => ejecutarCompu(pedidoCompu(frase)!, new Date(Date.UTC(2026, 11, 25, 15, 0)))

beforeEach(async () => {
  casa = await fs.mkdtemp(path.join(os.tmpdir(), 'lexa-compu-'))
  const en = (n: string) => path.join(casa, n)
  carpetas = { casa, escritorio: en('Desktop'), documentos: en('Documents'), descargas: en('Downloads'), imagenes: en('Pictures'), videos: en('Videos'), musica: en('Music') }
  for (const d of Object.values(carpetas)) await fs.mkdir(d, { recursive: true })
  avisos = []
  configurarCompu({
    carpetas: () => carpetas,
    abrir: async () => true,
    bateria: async () => ({ n: 80, enchufada: false }),
    avisarEn: (ms) => void avisos.push(ms),
    comprimir: async (_o, d) => {
      await fs.writeFile(d, 'zip')
      return true
    },
  })
})
afterEach(async () => {
  configurarCompu(null)
  await fs.rm(casa, { recursive: true, force: true })
})

describe('órdenes de la compu sin IA', () => {
  it('batería, hora en otra ciudad, cuentas y temporizador', async () => {
    expect((await hacer('cuánta batería queda')).texto).toBe('Queda 80 por ciento.')
    expect((await hacer('¿Qué hora es en Tokio?')).texto).toBe('En Tokio son las 0:00.')
    expect((await hacer('cuánto es 15 por ciento de 230')).texto).toBe('Da 34,5.')
    expect((await hacer('cuánto es 3 por 4')).texto).toBe('Da 12.')
    await hacer('poné un temporizador de diez minutos')
    expect(avisos).toEqual([600_000])
    expect(pedidoCompu('cuánto es 1 dividido 0')).toBeNull()
    expect(pedidoCompu('qué hora es en Narnia')).toBeNull()
  })

  it('no se confunde con tareas, agenda ni abrir', () => {
    expect(clasificar('creá una carpeta que se llame Fotos en Descargas').intent).toBe('compu')
    expect(clasificar('poné un timer de 5 minutos').intent).toBe('compu')
    expect(clasificar('abrí youtube').intent).toBe('abrir')
    expect(clasificar('agendá dentista mañana a las 10').intent).toBe('agenda_crear')
  })

  it('crea, renombra, copia y comprime sin pisar nada', async () => {
    expect((await hacer('creá una carpeta que se llame Fotos Viejas en Descargas')).ok).toBe(true)
    const vieja = path.join(carpetas.descargas, 'Fotos Viejas')
    expect(await si(vieja)).toBe(true)
    expect((await hacer('creá una carpeta llamada Fotos Viejas en descargas')).ok).toBe(false)
    expect((await hacer('renombrá la carpeta fotos viejas a Fotos 2025')).ok).toBe(true)
    const nueva = path.join(carpetas.descargas, 'Fotos 2025')
    expect(await si(nueva)).toBe(true)
    expect((await hacer('copiá la carpeta Fotos 2025 a Documentos')).ok).toBe(true)
    expect((await hacer('copiá la carpeta Fotos 2025 a Documentos')).ok).toBe(false)
    await fs.rm(path.join(carpetas.documentos, 'Fotos 2025'), { recursive: true })
    expect((await hacer('comprimí la carpeta Fotos 2025')).ok).toBe(true)
    expect((await hacer('comprimí la carpeta Fotos 2025')).ok).toBe(false)
  })

  it('no toca las carpetas del sistema ni sale de las de la persona', async () => {
    expect((await hacer('renombrá la carpeta descargas a otra')).texto).toContain('sistema')
    expect((await hacer('comprimí la carpeta documentos')).ok).toBe(false)
    await fs.mkdir(path.join(carpetas.escritorio, 'x'))
    expect((await hacer('renombrá la carpeta x a ..\\fuera')).ok).toBe(false)
    expect(nombreValido('CON')).toBe(false)
    expect(nombreValido('a/b')).toBe(false)
  })
})
