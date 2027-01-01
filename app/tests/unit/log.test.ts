import { describe, expect, it } from 'vitest'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { appendLog, sanitizarLog } from '../../src/core/log.js'
import { AVISO_VERSION, avisoPendiente, PRIVACY_TABLA } from '../../src/core/aviso.js'
import { cargarPrefs, guardarPrefs, PREFS_DEFAULT } from '../../src/core/prefs.js'

describe('log', () => {
  it('redacta claves y no deja sk-ant / gsk', () => {
    const s = sanitizarLog('key=sk-ant-abc123xyz Bearer tokengroq gsk_secreto123 LEXA_ANTHROPIC_KEY=x')
    expect(s).not.toMatch(/sk-ant/)
    expect(s).not.toMatch(/gsk_/)
    expect(s).not.toMatch(/Bearer\s+\S+/)
    expect(s).toContain('[redacted]')
  })

  it('escribe líneas en log.txt', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'lexa-log-'))
    const p = path.join(dir, 'log.txt')
    await appendLog(p, 'info', 'boot ok')
    const raw = await readFile(p, 'utf8')
    expect(raw).toContain('boot ok')
    expect(raw).toContain('\tinfo\t')
  })
})

describe('aviso primer arranque', () => {
  it('pendiente hasta aceptar versión', async () => {
    expect(avisoPendiente(0)).toBe(true)
    expect(avisoPendiente(AVISO_VERSION)).toBe(false)
    expect(PRIVACY_TABLA.length).toBeGreaterThanOrEqual(3)
    const dir = await mkdtemp(path.join(tmpdir(), 'lexa-aviso-'))
    const p = path.join(dir, 'prefs.json')
    await guardarPrefs(p, { ...PREFS_DEFAULT, avisoAceptado: AVISO_VERSION })
    const got = await cargarPrefs(p)
    expect(got.avisoAceptado).toBe(AVISO_VERSION)
  })
})
