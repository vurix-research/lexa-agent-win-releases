import { describe, it, expect, afterEach } from 'vitest'
import { baseE2E, e2eActivo, icalLocalE2E } from '../../src/core/e2e'
import { urlPermitida } from '../../src/core/ical'
import { GROQ_TRANSCRIBE_URL, urlTranscripcionGroq } from '../../src/core/transcribir'

const ORIG = { ...process.env }
afterEach(() => {
  for (const k of Object.keys(process.env)) if (!(k in ORIG)) delete process.env[k]
  Object.assign(process.env, ORIG)
})

describe('ganchos E2E (inertes sin LEXA_E2E_HOOKS=1)', () => {
  it('sin la variable, todo queda como en uso normal', () => {
    delete process.env.LEXA_E2E_HOOKS
    process.env.LEXA_E2E_GROQ_BASE = 'http://127.0.0.1:9'
    process.env.LEXA_E2E_ICAL_LOCAL = '1'
    expect(e2eActivo()).toBe(false)
    expect(baseE2E('LEXA_E2E_GROQ_BASE', 'https://api.groq.com/openai/v1')).toBe('https://api.groq.com/openai/v1')
    expect(icalLocalE2E()).toBe(false)
    expect(urlTranscripcionGroq()).toBe(GROQ_TRANSCRIBE_URL)
    expect(urlPermitida('http://127.0.0.1:8080/a.ics')).toBe(false)
  })

  it('con LEXA_E2E_HOOKS=1 usa la base de prueba y permite iCal local en http', () => {
    process.env.LEXA_E2E_HOOKS = '1'
    process.env.LEXA_E2E_GROQ_BASE = 'http://127.0.0.1:9/openai/v1'
    process.env.LEXA_E2E_ICAL_LOCAL = '1'
    expect(urlTranscripcionGroq()).toBe('http://127.0.0.1:9/openai/v1/audio/transcriptions')
    expect(urlPermitida('http://127.0.0.1:8080/a.ics')).toBe(true)
    expect(urlPermitida('http://localhost:8080/a.ics')).toBe(true)
    expect(urlPermitida('http://example.com/a.ics')).toBe(false)
    expect(urlPermitida('http://user:pw@127.0.0.1/a.ics')).toBe(false)
    expect(urlPermitida('https://example.com/a.ics')).toBe(false)
  })

  it('iCal local exige también LEXA_E2E_ICAL_LOCAL=1', () => {
    process.env.LEXA_E2E_HOOKS = '1'
    delete process.env.LEXA_E2E_ICAL_LOCAL
    expect(urlPermitida('http://127.0.0.1:8080/a.ics')).toBe(false)
    expect(urlPermitida('https://calendar.google.com/x.ics')).toBe(true)
  })
})
