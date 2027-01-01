import { describe, expect, it } from 'vitest'
import { TecladoStub } from '../../src/main/teclas'

describe('TecladoStub', () => {
  it('simula mantenido y esc', async () => {
    const t = new TecladoStub()
    const ev: string[] = []
    await t.start({
      onDictadoDown: () => ev.push('down'),
      onDictadoUp: () => ev.push('up'),
      onEsc: () => ev.push('esc'),
    })
    t.simular({ tipo: 'down', codigo: 'Dictado' })
    t.simular({ tipo: 'up', codigo: 'Dictado' })
    t.simular({ tipo: 'tap', codigo: 'Escape' })
    expect(ev).toEqual(['down', 'up', 'esc'])
    expect(t.stub).toBe(true)
    expect(await t.keyTapCtrlV()).toBe(false)
    await t.stop()
  })

  it('simula F12 down/up para órdenes', async () => {
    const t = new TecladoStub()
    const ev: string[] = []
    await t.start({
      onOrdenDown: () => ev.push('odown'),
      onOrdenUp: () => ev.push('oup'),
      onOrdenTap: () => ev.push('otap'),
    })
    t.simular({ tipo: 'down', codigo: 'F12' })
    t.simular({ tipo: 'up', codigo: 'F12' })
    t.simular({ tipo: 'tap', codigo: 'F12' })
    expect(ev).toEqual(['odown', 'oup', 'otap'])
    await t.stop()
  })
})
