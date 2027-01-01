/**
 * Agenda por link iCal: descarga (solo https, hosts permitidos, tope de tamaño y tiempo),
 * caché en disco, refresco cada 30 min y la URL secreta guardada cifrada en claves.bin.
 * Puerto de flow_lexa.agenda (bajar_ics, refrescar_url, probar_url, guardar/quitar).
 * Nunca loguea ni muestra la URL entera.
 */
import { app } from 'electron'
import { T } from '../core/textos.js'
import path from 'node:path'
import { promises as fs } from 'node:fs'
import { leerClaves, guardarClaves } from './claves.js'
import { escribirAtomico } from '../core/store.js'
import {
  CACHE_MAX_MS,
  MAX_ICS_BYTES,
  TIMEOUT_MS,
  normalizarUrl,
  ocurrencias,
  pareceIcal,
  parsearIcal,
  urlPermitida,
  urlEnmascarada,
  type VEvento,
} from '../core/ical.js'

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>

export type ResultadoDescarga = { ok: true; texto: string } | { ok: false; motivo: 'host' | 'red' | 'tamano' | 'formato' }

export type EventoIcal = {
  id: 0
  titulo: string
  inicio: string
  fin: string
  lugar: string
  todo_el_dia: boolean
  fuente: 'ical'
}

type Estado = {
  eventos: VEvento[]
  texto: string
  ultimaSync: number | null
  ultimoError: string
  timer: ReturnType<typeof setInterval> | null
}

const estado: Estado = { eventos: [], texto: '', ultimaSync: null, ultimoError: '', timer: null }
const MAX_SALTOS = 3

function cachePath(): string {
  return path.join(app.getPath('userData'), 'ical-cache.ics')
}

/** Descarga con reglas de host en cada salto, tope de tamaño y de tiempo. Nunca incluye la URL en el error. */
export async function descargarIcal(
  url: string,
  hostsExtra: string[],
  fetchImpl: FetchLike = (u, init) => fetch(u, init),
): Promise<ResultadoDescarga> {
  let actual = normalizarUrl(url)
  for (let salto = 0; salto <= MAX_SALTOS; salto++) {
    if (!urlPermitida(actual, hostsExtra)) return { ok: false, motivo: 'host' }
    let res: Response
    try {
      res = await fetchImpl(actual, {
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { 'User-Agent': 'Lexa', Accept: 'text/calendar, text/plain, */*' },
      })
    } catch {
      return { ok: false, motivo: 'red' }
    }
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location')
      if (!loc) return { ok: false, motivo: 'red' }
      try {
        actual = new URL(loc, actual).toString()
      } catch {
        return { ok: false, motivo: 'red' }
      }
      continue
    }
    if (!res.ok || !res.body) return { ok: false, motivo: 'red' }
    const largo = Number(res.headers.get('content-length') || 0)
    if (largo > MAX_ICS_BYTES) return { ok: false, motivo: 'tamano' }
    const buf = await leerConTope(res.body, MAX_ICS_BYTES)
    if (!buf) return { ok: false, motivo: 'tamano' }
    const texto = new TextDecoder('utf-8').decode(buf)
    if (!pareceIcal(texto)) return { ok: false, motivo: 'formato' }
    return { ok: true, texto }
  }
  return { ok: false, motivo: 'red' }
}

async function leerConTope(body: ReadableStream<Uint8Array>, tope: number): Promise<Uint8Array | null> {
  const reader = body.getReader()
  const partes: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > tope) {
      await reader.cancel().catch(() => undefined)
      return null
    }
    partes.push(value)
  }
  const out = new Uint8Array(total)
  let pos = 0
  for (const p of partes) {
    out.set(p, pos)
    pos += p.byteLength
  }
  return out
}

function motivoTexto(m: 'host' | 'red' | 'tamano' | 'formato'): string {
  switch (m) {
    case 'host':
      return T.ICAL_HOST
    case 'tamano':
      return T.ICAL_TAMANO
    case 'formato':
      return T.ICAL_FORMATO
    default:
      return T.ICAL_MOTIVO_DEFECTO
  }
}

/** Prueba el link sin guardarlo. */
export async function probarIcal(
  url: string,
  hostsExtra: string[],
  fetchImpl?: FetchLike,
): Promise<{ ok: boolean; mensaje: string; n: number }> {
  const u = (url || '').trim()
  if (!u) return { ok: false, mensaje: T.ICAL_VACIO, n: 0 }
  const r = await descargarIcal(u, hostsExtra, fetchImpl)
  if (!r.ok) return { ok: false, mensaje: motivoTexto(r.motivo), n: 0 }
  const eventos = parsearIcal(r.texto)
  const n = eventos.length
  const mensaje = n > 0 ? T.ICAL_ANDUVO_N.replace('{n}', String(n)) : T.ICAL_ANDUVO_VACIO
  return { ok: true, mensaje, n }
}

function cargarEnMemoria(texto: string): void {
  estado.texto = texto
  estado.eventos = parsearIcal(texto)
}

/** Guarda el link cifrado (safeStorage) y baja el calendario. */
export async function guardarIcal(
  url: string,
  hostsExtra: string[],
  fetchImpl?: FetchLike,
): Promise<{ ok: boolean; mensaje: string; n: number }> {
  const normal = normalizarUrl(url)
  const r = await descargarIcal(normal, hostsExtra, fetchImpl)
  if (!r.ok) return { ok: false, mensaje: motivoTexto(r.motivo), n: 0 }
  const claves = await leerClaves()
  await guardarClaves({ ...claves, icalUrl: normal })
  await escribirAtomico(cachePath(), r.texto, { mode: 0o600 })
  cargarEnMemoria(r.texto)
  estado.ultimaSync = Date.now()
  estado.ultimoError = ''
  const n = estado.eventos.length
  return { ok: true, mensaje: T.ICAL_GUARDADO_N.replace('{n}', String(n)), n }
}

export async function quitarIcal(): Promise<void> {
  const claves = await leerClaves()
  await guardarClaves({ ...claves, icalUrl: '' })
  await fs.rm(cachePath(), { force: true })
  estado.eventos = []
  estado.texto = ''
  estado.ultimaSync = null
  estado.ultimoError = ''
}

/** Lee la caché del disco al arrancar (sin red). */
export async function cargarCache(): Promise<void> {
  try {
    const texto = await fs.readFile(cachePath(), 'utf8')
    if (pareceIcal(texto)) cargarEnMemoria(texto)
    const st = await fs.stat(cachePath())
    estado.ultimaSync = st.mtimeMs
  } catch {
    /* sin caché todavía */
  }
}

/** Baja el calendario si la caché tiene más de 30 min (o si `forzar`). No hace nada sin link. */
export async function refrescarIcal(forzar = false, hostsExtra: string[] = []): Promise<void> {
  const claves = await leerClaves()
  const url = (claves.icalUrl || '').trim()
  if (!url) {
    estado.eventos = []
    return
  }
  const fresca = estado.ultimaSync !== null && Date.now() - estado.ultimaSync < CACHE_MAX_MS
  if (!forzar && fresca && estado.eventos.length) return
  const r = await descargarIcal(url, hostsExtra)
  if (r.ok) {
    await escribirAtomico(cachePath(), r.texto, { mode: 0o600 })
    cargarEnMemoria(r.texto)
    estado.ultimaSync = Date.now()
    estado.ultimoError = ''
  } else {
    // Sin red: queda lo último que se bajó (como Linux).
    estado.ultimoError = motivoTexto(r.motivo)
  }
}

export function iniciarRefresco(getHosts: () => Promise<string[]>): void {
  if (estado.timer) return
  estado.timer = setInterval(() => {
    void getHosts()
      .then((h) => refrescarIcal(false, h))
      .catch(() => undefined)
  }, CACHE_MAX_MS)
  estado.timer.unref?.()
}

export type EstadoIcal = {
  conectado: boolean
  host: string
  ultimaSync: number | null
  eventos: number
  ultimoError: string
}

export async function estadoIcal(): Promise<EstadoIcal> {
  const claves = await leerClaves()
  const url = (claves.icalUrl || '').trim()
  return {
    conectado: Boolean(url),
    host: url ? urlEnmascarada(url) : '',
    ultimaSync: url ? estado.ultimaSync : null,
    eventos: url ? estado.eventos.length : 0,
    ultimoError: url ? estado.ultimoError : '',
  }
}

/** Ocurrencias del calendario iCal entre desde y hasta, en el formato de la agenda local. */
export function eventosIcalRango(desde: Date, hasta: Date): EventoIcal[] {
  return ocurrencias(estado.eventos, desde.getTime(), hasta.getTime()).map((o) => ({
    id: 0,
    titulo: o.titulo,
    inicio: new Date(o.inicio).toISOString(),
    fin: new Date(o.fin).toISOString(),
    lugar: o.lugar,
    todo_el_dia: o.todoElDia,
    fuente: 'ical',
  }))
}
