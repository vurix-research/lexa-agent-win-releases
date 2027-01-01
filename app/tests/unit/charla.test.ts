import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import * as charla from '../../src/core/charla'

describe('charla', () => {
  it('arma mensajes y guarda historial', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'lexa-cha-'))
    const p = path.join(dir, 'charla.json')
    await charla.setActivo(p, true)
    await charla.appendMensaje(p, 'user', 'hola')
    await charla.appendMensaje(p, 'assistant', 'hola!')
    const msgs = charla.armarMensajesParaLlm(await charla.listar(p), 'qué tal')
    expect(msgs.at(-1)?.content).toBe('qué tal')
    expect(charla.SYSTEM_CHARLA).toMatch(/rioplatense/i)
  })
})
