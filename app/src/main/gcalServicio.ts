/**
 * Google Calendar en la app: cuenta cifrada (safeStorage), caché de eventos y operaciones de agenda.
 * Solo proceso main. Fuente de verdad = Google; la caché sirve cuando no hay red.
 * Nunca loguea tokens, ID ni secreto.
 */
import { app, safeStorage, shell } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { T } from '../core/textos.js'
import {
  GCAL_TIMEOUT_MS,
  GcalError,
  aGoogle,
  claveEvento,
  deGoogle,
  idNumericoGcal,
  type EntradaEvento,
  type EventoGcal,
} from '../core/gcal.js'
import { crearApiGcal, type CalendarioGoogle } from '../core/gcalApi.js'
import {
  clienteValido,
  conectarCuenta,
  desconectarCuenta,
  tokenVigente,
  type AlmacenGcal,
  type DatosGcal,
  type DepsCuenta,
} from '../core/gcalCuenta.js'
import { pilaDeshacer as pilaPorDefecto, type PilaDeshacer } from '../core/deshacerAgenda.js'
import { cargarPrefs, guardarPrefs } from '../core/prefs.js'
import { rutasDesde } from '../core/paths.js'
import {
  parsearPropuestasIa,
  promptOrdenIa,
  proponerLocal,
  tokensEstimados,
  type Propuesta,
} from '../core/gcalOrden.js'

/** Igual que Linux: ayer + 16 días. */
const DIAS_ANTES = 1
const DIAS_RANGO = 16
/** Sincronizar en segundo plano como mucho cada 2 minutos. */
const INTERVALO_SYNC_MS = 120_000

function archivoPath(): string {
  return path.join(app.getPath('userData'), 'gcal.bin')
}

/** Cifrado con DPAPI (Windows). Sin safeStorage (solo dev Linux) queda en archivo privado, como claves.ts. */
export const almacenGcal: AlmacenGcal = {
  async leer(): Promise<DatosGcal> {
    try {
      const raw = await fs.readFile(archivoPath())
      const texto = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString('utf8')
      const d = JSON.parse(texto) as DatosGcal
      return d && typeof d === 'object' ? d : {}
    } catch {
      return {}
    }
  },
  async guardar(d: DatosGcal): Promise<void> {
    const p = archivoPath()
    const json = JSON.stringify(d)
    await fs.mkdir(path.dirname(p), { recursive: true })
    if (safeStorage.isEncryptionAvailable()) {
      await fs.writeFile(p, safeStorage.encryptString(json), { mode: 0o600 })
    } else {
      await fs.writeFile(p, json, { mode: 0o600 })
    }
  },
}

/** Qué calendarios de Google se muestran y en cuál se crea (Ajustes › Calendario). En prefs.json. */
export type EleccionCalendarios = { ids: string[]; escritura: string }
export type AlmacenElecciones = {
  leer(): Promise<EleccionCalendarios>
  guardar(v: EleccionCalendarios): Promise<void>
}

export const almacenElecciones: AlmacenElecciones = {
  async leer() {
    try {
      const p = await cargarPrefs(rutasDesde(app.getPath('userData')).prefs)
      return { ids: p.gcalCalendarios, escritura: p.gcalEscritura }
    } catch {
      return { ids: [], escritura: '' }
    }
  },
  async guardar(v) {
    const ruta = rutasDesde(app.getPath('userData')).prefs
    const p = await cargarPrefs(ruta)
    await guardarPrefs(ruta, { ...p, gcalCalendarios: v.ids, gcalEscritura: v.escritura })
  },
}

export type CalendarioElegible = { id: string; nombre: string; primario: boolean; puedeEscribir: boolean }
export type CalendariosGcal = { lista: CalendarioElegible[]; elegidos: string[]; escritura: string; aviso: string }

/** Campos que la UI puede cambiar; los ausentes (o undefined) se quedan como están. */
export type CambiosEvento = {
  titulo?: string | undefined
  inicio?: Date | undefined
  fin?: Date | null | undefined
  lugar?: string | undefined
  descripcion?: string | undefined
  todoElDia?: boolean | undefined
  recordarMin?: number | null | undefined
}

export type EstadoGcal = {
  conectado: boolean
  cuenta: string
  clienteGuardado: boolean
  ultimaSync: number | null
  offline: boolean
  ultimoError: string
}

export type ResultadoGcal = { ok: boolean; mensaje: string; estado: EstadoGcal }

function mensajeDe(e: unknown): string {
  if (e instanceof GcalError) {
    if (e.clave === 'offline' || e.clave === 'timeout') return T.CAL_SIN_RED_GOOGLE
    if (e.clave === 'cliente') return T.CAL_CLIENT_FALTA
    if (e.clave === 'sin_cuenta') return T.GCAL_NO_CUENTA
    if (e.clave === 'revocado') return T.GCAL_REVOCADO
    if (e.clave === 'login') return e.message
    return T.CAL_IA_NO_ORDENO
  }
  return T.NO_PUDE
}

function esSinRed(e: unknown): boolean {
  return e instanceof GcalError && (e.clave === 'offline' || e.clave === 'timeout')
}

export function crearServicioGcal(opts: {
  almacen?: AlmacenGcal
  fetch?: DepsCuenta['fetch']
  abrir?: (url: string) => void | Promise<void>
  zona?: () => string
  ahora?: () => Date
  urls?: DepsCuenta['urls']
  timeoutMs?: number
  pila?: PilaDeshacer
  elecciones?: AlmacenElecciones
} = {}) {
  const pila = opts.pila ?? pilaPorDefecto
  const elecciones = opts.elecciones ?? almacenElecciones
  const almacen = opts.almacen ?? almacenGcal
  const ahora = opts.ahora ?? (() => new Date())
  const zona = opts.zona ?? (() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC')
  const fetchFn = opts.fetch ?? (globalThis.fetch as unknown as DepsCuenta['fetch'])
  const deps: DepsCuenta = {
    almacen,
    fetch: fetchFn,
    abrir: opts.abrir ?? ((url) => shell.openExternal(url)),
    ahora: () => ahora().getTime(),
    timeoutMs: opts.timeoutMs ?? GCAL_TIMEOUT_MS,
    urls: opts.urls,
  }
  const apiCon = () =>
    crearApiGcal({
      fetch: fetchFn,
      token: (forzar) => tokenVigente(deps, forzar),
      base: opts.urls?.api,
      timeoutMs: deps.timeoutMs,
    })

  let ultimoError = ''
  let offline = false
  let sincronizando: Promise<void> | null = null
  let ultimoIntento = 0
  /** Numérico de panel → evento de Google. Se rearma en cada sync. */
  const registro = new Map<number, { calendarId: string; eventId: string }>()
  const propuestasVigentes = new Map<string, Propuesta>()

  function rearmar(eventos: EventoGcal[]): void {
    registro.clear()
    const usados = new Map<number, string>()
    for (const e of eventos) {
      const clave = claveEvento(e.calendarId, e.id)
      let n = idNumericoGcal(e.calendarId, e.id)
      while (usados.has(n) && usados.get(n) !== clave) n++
      usados.set(n, clave)
      registro.set(n, { calendarId: e.calendarId, eventId: e.id })
    }
  }

  function idPanel(e: EventoGcal): number {
    for (const [n, r] of registro) if (r.calendarId === e.calendarId && r.eventId === e.id) return n
    const n = idNumericoGcal(e.calendarId, e.id)
    registro.set(n, { calendarId: e.calendarId, eventId: e.id })
    return n
  }

  async function estado(): Promise<EstadoGcal> {
    const d = await almacen.leer()
    return {
      conectado: Boolean(d.tokens && (d.tokens.refresh || d.tokens.access)),
      cuenta: d.tokens?.cuenta ?? '',
      clienteGuardado: Boolean(d.cred && clienteValido(d.cred)),
      ultimaSync: d.cache?.ts ?? null,
      offline,
      ultimoError,
    }
  }

  async function guardarCliente(clientId: string, clientSecret: string): Promise<EstadoGcal> {
    const cred = { clientId: String(clientId || '').trim(), clientSecret: String(clientSecret || '').trim() }
    if (!clienteValido(cred)) throw new Error(T.CAL_CLIENT_FALTA)
    const d = await almacen.leer()
    await almacen.guardar({ ...d, cred })
    return estado()
  }

  async function sincronizar(): Promise<void> {
    const d = await almacen.leer()
    if (!d.tokens) return
    const desde = ahora()
    desde.setHours(0, 0, 0, 0)
    desde.setDate(desde.getDate() - DIAS_ANTES)
    const hasta = new Date(desde.getTime() + DIAS_RANGO * 86_400_000)
    try {
      const eventos: EventoGcal[] = []
      for (const cal of await calendariosActivos()) {
        const items = await apiCon().listarEventos(cal, desde, hasta)
        for (const it of items) {
          const ev = deGoogle(it, cal)
          if (ev) eventos.push(ev)
        }
      }
      eventos.sort((a, b) => a.inicio.localeCompare(b.inicio))
      const actual = await almacen.leer()
      await almacen.guardar({ ...actual, cache: { ts: ahora().getTime(), eventos } })
      rearmar(eventos)
      offline = false
      ultimoError = ''
    } catch (e) {
      if (esSinRed(e)) {
        offline = true
        ultimoError = T.CAL_SIN_RED_GOOGLE
      } else {
        ultimoError = mensajeDe(e)
      }
    }
  }

  /** Sync con tope: si ya hay una en curso, espera la misma. Nunca bloquea a quien la llama si no se pide. */
  function sincronizarSiHaceFalta(forzar = false): Promise<void> {
    if (sincronizando) return sincronizando
    if (!forzar && Date.now() - ultimoIntento < INTERVALO_SYNC_MS) return Promise.resolve()
    ultimoIntento = Date.now()
    sincronizando = sincronizar().finally(() => {
      sincronizando = null
    })
    return sincronizando
  }

  /** Eventos de la caché que caen en el rango (no toca la red). */
  async function eventosRango(desde: Date, hasta: Date): Promise<Array<EventoGcal & { panelId: number }>> {
    const d = await almacen.leer()
    const eventos = d.cache?.eventos ?? []
    const salida: Array<EventoGcal & { panelId: number }> = []
    for (const e of eventos) {
      const ini = new Date(e.inicio).getTime()
      const fin = new Date(e.fin).getTime()
      if (fin > desde.getTime() && ini < hasta.getTime()) {
        salida.push({ ...e, panelId: idPanel(e) })
      }
    }
    return salida
  }

  /** Calendario principal de la cuenta (el que Google marca como primario al entrar). */
  async function principal(): Promise<string> {
    const d = await almacen.leer()
    return d.tokens?.cuenta || 'primary'
  }

  /** Calendarios que se bajan: los elegidos en Ajustes, o solo el principal. */
  async function calendariosActivos(): Promise<string[]> {
    const e = await elecciones.leer()
    const ids = e.ids.length > 0 ? e.ids : [await principal()]
    return [...new Set(ids)]
  }

  async function cuentaCal(): Promise<string> {
    const d = await almacen.leer()
    if (!d.tokens) throw new GcalError('sin_cuenta', T.GCAL_NO_CUENTA)
    const e = await elecciones.leer()
    return e.escritura || d.tokens.cuenta || 'primary'
  }

  async function guardarEnCache(evento: EventoGcal, quitar = false): Promise<void> {
    const d = await almacen.leer()
    const previos = d.cache?.eventos ?? []
    const sin = previos.filter((x) => !(x.calendarId === evento.calendarId && x.id === evento.id))
    const eventos = quitar ? sin : [...sin, evento]
    eventos.sort((a, b) => a.inicio.localeCompare(b.inicio))
    await almacen.guardar({ ...d, cache: { ts: d.cache?.ts ?? Date.now(), eventos } })
    rearmar(eventos)
  }

  async function crear(e: EntradaEvento): Promise<EventoGcal & { panelId: number }> {
    const cal = await cuentaCal()
    const body = aGoogle(e, zona())
    try {
      const r = await apiCon().crearEvento(cal, body)
      const ev = deGoogle(r, cal)
      if (!ev) throw new Error(T.NO_PUDE)
      await guardarEnCache(ev)
      pila.agregar({ descripcion: `${T.CAL_CREADO}: ${ev.titulo}`, revertir: () => quitarDeGoogle(ev.calendarId, ev.id) })
      return { ...ev, panelId: idPanel(ev) }
    } catch (err) {
      throw new Error(esSinRed(err) ? T.CAL_OFFLINE_CAMBIO : mensajeDe(err))
    }
  }

  /** Cuerpo de Google para una entrada completa (incluye lugar y descripción aunque estén vacíos). */
  function cuerpoEvento(entrada: EntradaEvento): ReturnType<typeof aGoogle> {
    const body = aGoogle(entrada, zona())
    body.location = entrada.lugar ?? ''
    body.description = entrada.descripcion ?? ''
    return body
  }

  /** Deshacer de un alta: borra el evento en Google (si ya no está, no pasa nada) y lo saca de la caché. */
  async function quitarDeGoogle(calendarId: string, eventId: string): Promise<void> {
    try {
      await apiCon().borrarEvento(calendarId, eventId)
    } catch (err) {
      if (!(err instanceof GcalError && (err.codigo === 404 || err.codigo === 410))) throw err
    }
    const d = await almacen.leer()
    const previo = (d.cache?.eventos ?? []).find((x) => x.calendarId === calendarId && x.id === eventId)
    if (previo) await guardarEnCache(previo, true)
  }

  /** Deshacer de un borrado: crea el evento de nuevo en Google (con id nuevo) y lo vuelve a la caché. */
  async function reponerEvento(previo: EventoGcal): Promise<void> {
    const r = await apiCon().crearEvento(previo.calendarId, cuerpoEvento(entradaDe(previo)))
    const ev = deGoogle(r, previo.calendarId)
    if (ev) await guardarEnCache(ev)
  }

  /** Deshacer de una edición: vuelve el evento a como estaba. Si ya no existe en Google, lo recrea. */
  async function revertirEdicion(previo: EventoGcal): Promise<void> {
    try {
      const r = await apiCon().parcharEvento(previo.calendarId, previo.id, cuerpoEvento(entradaDe(previo)))
      const ev = deGoogle(r, previo.calendarId)
      if (ev) await guardarEnCache(ev)
    } catch (err) {
      if (!(err instanceof GcalError && (err.codigo === 404 || err.codigo === 410))) throw err
      await reponerEvento(previo)
    }
  }

  function entradaDe(previo: EventoGcal): EntradaEvento {
    return {
      titulo: previo.titulo,
      inicio: new Date(previo.inicio),
      fin: new Date(previo.fin),
      lugar: previo.lugar,
      descripcion: previo.descripcion,
      todoElDia: previo.todoElDia,
      recordarMin: previo.recordarMin,
    }
  }

  /** Cambia solo lo que viene en `cambios`; lo demás sale del evento actual (un PATCH con el cuerpo completo). */
  async function actualizar(panelId: number, cambios: CambiosEvento): Promise<(EventoGcal & { panelId: number }) | null> {
    const ref = registro.get(panelId)
    if (!ref) return null
    const d = await almacen.leer()
    const actual = (d.cache?.eventos ?? []).find((x) => x.calendarId === ref.calendarId && x.id === ref.eventId)
    if (!actual) return null
    const ini = cambios.inicio ?? new Date(actual.inicio)
    const duracion = new Date(actual.fin).getTime() - new Date(actual.inicio).getTime()
    const fin = cambios.fin ?? (cambios.inicio ? new Date(ini.getTime() + Math.max(duracion, 0)) : new Date(actual.fin))
    const entrada: EntradaEvento = {
      titulo: cambios.titulo ?? actual.titulo,
      inicio: ini,
      fin,
      lugar: cambios.lugar ?? actual.lugar,
      descripcion: cambios.descripcion ?? actual.descripcion,
      todoElDia: cambios.todoElDia ?? actual.todoElDia,
      recordarMin: cambios.recordarMin !== undefined ? cambios.recordarMin : actual.recordarMin,
    }
    const body = cuerpoEvento(entrada)
    try {
      const r = await apiCon().parcharEvento(ref.calendarId, ref.eventId, body)
      const ev = deGoogle(r, ref.calendarId)
      if (!ev) return null
      await guardarEnCache(ev)
      pila.agregar({ descripcion: `${T.CAL_EDITADO}: ${ev.titulo}`, revertir: () => revertirEdicion(actual) })
      return { ...ev, panelId: idPanel(ev) }
    } catch (err) {
      throw new Error(esSinRed(err) ? T.CAL_OFFLINE_CAMBIO : mensajeDe(err))
    }
  }

  /** Borra en Google y en la caché; devuelve el evento tal como estaba (para deshacer). Sin apilar undo. */
  async function borrarSinDeshacer(panelId: number): Promise<EventoGcal | null> {
    const ref = registro.get(panelId)
    if (!ref) return null
    try {
      await apiCon().borrarEvento(ref.calendarId, ref.eventId)
    } catch (err) {
      throw new Error(esSinRed(err) ? T.CAL_OFFLINE_CAMBIO : mensajeDe(err))
    }
    const d = await almacen.leer()
    const previo = (d.cache?.eventos ?? []).find((x) => x.calendarId === ref.calendarId && x.id === ref.eventId) ?? null
    if (previo) await guardarEnCache(previo, true)
    registro.delete(panelId)
    return previo
  }

  async function borrar(panelId: number): Promise<boolean> {
    const previo = await borrarSinDeshacer(panelId)
    if (!previo) return false
    pila.agregar({ descripcion: `${T.CAL_BORRADO}: ${previo.titulo}`, revertir: () => reponerEvento(previo) })
    return true
  }

  /**
   * Ordenar el calendario. Sin `confirmado` y con IA, devuelve el costo para que la UI pregunte.
   * La IA solo se llama con confirmación y con presupuesto disponible; si falla, quedan las limpiezas locales.
   */
  async function ordenar(args: {
    conIa: boolean
    confirmado: boolean
    presupuestoPermite: () => Promise<boolean>
    llamarIa: (system: string, user: string) => Promise<string>
    costoEstimado: (tokens: { entrada: number; salida: number }) => number
    desde?: Date
    hasta?: Date
  }): Promise<{ propuestas: Propuesta[]; aviso: string; costo: number; pideConfirmar: boolean }> {
    const desde = args.desde ?? new Date(new Date().setHours(0, 0, 0, 0))
    const hasta = args.hasta ?? new Date(desde.getTime() + 7 * 86_400_000)
    const rango = await eventosRango(desde, hasta)
    const eventos: EventoGcal[] = rango.map(({ panelId: _p, ...e }) => e)
    const propuestas: Propuesta[] = proponerLocal(eventos)
    let aviso = ''
    let costo = 0
    if (args.conIa && eventos.length > 0) {
      const prompt = promptOrdenIa(eventos)
      costo = args.costoEstimado(tokensEstimados(prompt))
      if (!(await args.presupuestoPermite())) {
        aviso = T.TOPE_API
      } else if (!args.confirmado) {
        guardarVigentes(propuestas)
        return { propuestas, aviso: '', costo, pideConfirmar: true }
      } else {
        try {
          const bruto = await args.llamarIa(prompt.system, prompt.user)
          const r = parsearPropuestasIa(bruto, eventos)
          propuestas.push(...r.propuestas)
          aviso = r.error
        } catch {
          aviso = T.CAL_IA_NO_ORDENO
        }
      }
    }
    guardarVigentes(propuestas)
    return { propuestas, aviso, costo, pideConfirmar: false }
  }

  function guardarVigentes(props: Propuesta[]): void {
    propuestasVigentes.clear()
    for (const p of props) propuestasVigentes.set(p.id, p)
  }

  /** Aplica solo las propuestas pedidas por id (las que la app mostró). Devuelve cuántas se hicieron. */
  async function aplicar(ids: string[]): Promise<number> {
    let hechas = 0
    const borrados: EventoGcal[] = []
    for (const id of ids) {
      const p = propuestasVigentes.get(String(id))
      if (!p || p.accion !== 'borrar') continue
      const panelId = [...registro.entries()].find(
        ([, r]) => r.calendarId === p.calendarId && r.eventId === p.eventId,
      )?.[0]
      if (panelId == null) continue
      const previoBorrado = await borrarSinDeshacer(panelId)
      if (previoBorrado) {
        hechas++
        borrados.push(previoBorrado)
      }
      propuestasVigentes.delete(p.id)
    }
    // Un solo lote por Ordenar: «Deshacer» devuelve todo lo que se borró de una vez.
    if (borrados.length > 0) {
      const lote = [...borrados]
      pila.agregar({
        descripcion: T.CAL_ORDEN_DESCRIPCION.replace('{n}', String(lote.length)),
        revertir: async () => {
          for (const e of lote) await reponerEvento(e)
        },
      })
    }
    return hechas
  }

  /** Revierte el último lote de la Agenda (Ordenar, orden de voz o cambio del panel). */
  async function deshacerUltimo(): Promise<string | null> {
    return pila.deshacer()
  }

  return {
    estado,
    guardarCliente,
    conectar: async (): Promise<ResultadoGcal> => {
      try {
        await conectarCuenta(deps)
        await sincronizar()
        return { ok: true, mensaje: T.GCAL_CONECTADO, estado: await estado() }
      } catch (e) {
        return { ok: false, mensaje: mensajeDe(e), estado: await estado() }
      }
    },
    desconectar: async (): Promise<EstadoGcal> => {
      await desconectarCuenta(deps)
      const previa = await elecciones.leer()
      if (previa.ids.length > 0 || previa.escritura) await elecciones.guardar({ ids: [], escritura: '' })
      registro.clear()
      propuestasVigentes.clear()
      offline = false
      ultimoError = ''
      return estado()
    },
    sincronizarSiHaceFalta,
    sincronizar: async (): Promise<EstadoGcal> => {
      await sincronizarSiHaceFalta(true)
      return estado()
    },
    /** Calendarios de la cuenta para elegir (Ajustes). Sin red devuelve la lista vacía y un aviso. */
    calendarios: async (): Promise<CalendariosGcal> => {
      const d = await almacen.leer()
      const pri = d.tokens?.cuenta || 'primary'
      const e = await elecciones.leer()
      const base = { elegidos: e.ids.length > 0 ? e.ids : [pri], escritura: e.escritura || pri }
      if (!d.tokens) return { lista: [], ...base, aviso: T.GCAL_NO_CUENTA }
      try {
        const cals: CalendarioGoogle[] = await apiCon().listarCalendarios()
        const lista = cals.map((c) => ({
          id: c.id,
          nombre: c.summary,
          primario: c.primary,
          puedeEscribir: c.accessRole === 'owner' || c.accessRole === 'writer',
        }))
        return { lista, ...base, aviso: '' }
      } catch (err) {
        return { lista: [], ...base, aviso: mensajeDe(err) }
      }
    },
    /** Guarda la elección y baja de nuevo la agenda con esos calendarios. El de escritura siempre se muestra. */
    elegirCalendarios: async (ids: string[], escritura: string): Promise<EstadoGcal> => {
      const limpios = [...new Set(ids.map((x) => String(x).trim()).filter(Boolean))]
      if (limpios.length === 0) throw new Error(T.CAL_ELEGIR_UNO)
      const esc = String(escritura || '').trim() || limpios[0]!
      if (!limpios.includes(esc)) limpios.push(esc)
      await elecciones.guardar({ ids: limpios, escritura: esc })
      await sincronizarSiHaceFalta(true)
      return estado()
    },
    eventosRango,
    crear,
    actualizar,
    borrar,
    /** Ids de Google para la agenda empiezan en 1e9; los de agenda.json son chicos. */
    esPanelId: (n: number) => n >= 1_000_000_000,
    ordenar,
    aplicar,
    deshacerUltimo,
    mensajeDe,
  }
}

export type ServicioGcal = ReturnType<typeof crearServicioGcal>

/** Instancia de la app (con safeStorage y shell reales). */
export const gcal = crearServicioGcal()
