import { describe, it, expect } from 'vitest'
import { conHostDelLink, urlPermitida } from '../../src/core/ical'

describe('link iCal de cualquier página', () => {
  it('suma el host del link pegado, solo si es https sin usuario', () => {
    const hosts = conHostDelLink('webcal://calendario.ejemplo.org/x.ics', [])
    expect(hosts).toEqual(['calendario.ejemplo.org'])
    expect(urlPermitida('https://calendario.ejemplo.org/x.ics', hosts)).toBe(true)
    expect(conHostDelLink('http://ejemplo.org/x.ics', [])).toEqual([])
    expect(conHostDelLink('https://u:c@ejemplo.org/x.ics', [])).toEqual([])
    expect(conHostDelLink('no es un link', [])).toEqual([])
    expect(conHostDelLink('https://calendar.google.com/a.ics', [])).toEqual([])
  })
})
