/**
 * Cuenta de Google: entrar (OAuth de escritorio + PKCE + loopback), refrescar el token y salir.
 * Puerto de flow_lexa.gcal.login / _refrescar / logout. El almacenamiento cifrado (safeStorage),
 * el fetch real y abrir el navegador se inyectan: así los tests no tocan red ni Electron.
 */
import { createHash, randomBytes } from 'node:crypto'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { T } from './textos.js'
import {
  GCAL_LOGIN_TIMEOUT_MS,
  GCAL_TIMEOUT_MS,
  GCAL_URLS,
  GcalError,
  expiraEn,
  type EventoGcal,
  formularioCodigo,
  formularioRefresco,
  urlAutorizacion,
  type RespuestaToken,
} from './gcal.js'
import { crearApiGcal, type FetchGcal } from './gcalApi.js'

export type Credenciales = { clientId: string; clientSecret: string }

export type Tokens = {
  access: string
  refresh: string
  /** Epoch ms. Ya incluye el margen de 60 s. */
  expira: number
  cuenta: string
}

/** Último pull de eventos. Se muestra cuando no hay red. */
export type CacheGcal = { ts: number; eventos: EventoGcal[] }

export type DatosGcal = {
  cred?: Credenciales | undefined
  tokens?: Tokens | undefined
  cache?: CacheGcal | undefined
}

export type AlmacenGcal = {
  leer(): Promise<DatosGcal>
  guardar(d: DatosGcal): Promise<void>
}

export type DepsCuenta = {
  almacen: AlmacenGcal
  fetch: FetchGcal
  /** Abre la URL en el navegador del sistema (shell.openExternal en la app). */
  abrir: (url: string) => void | Promise<void>
  ahora?: () => number
  loginTimeoutMs?: number
  timeoutMs?: number
  /** Base de la API y de /token; los tests las apuntan a un fake. */
  urls?: { token: string; revoke: string; api: string; auth: string } | undefined
}

const URLS_DEFECTO = GCAL_URLS

export function clienteValido(c: Partial<Credenciales>): c is Credenciales {
  const id = String(c.clientId ?? '').trim()
  const sec = String(c.clientSecret ?? '').trim()
  return id.length >= 10 && id.length <= 200 && sec.length >= 6 && sec.length <= 200
}

function pkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(64).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  return { verifier, challenge }
}

async function postForm(
  deps: DepsCuenta,
  url: string,
  params: URLSearchParams,
  timeoutMs: number,
): Promise<RespuestaToken> {
  let res
  try {
    res = await deps.fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: params.toString(),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (e) {
    const nombre = (e as { name?: string })?.name
    if (nombre === 'TimeoutError' || nombre === 'AbortError') throw new GcalError('timeout', T.CAL_SIN_RED_GOOGLE)
    throw new GcalError('offline', T.CAL_SIN_RED_GOOGLE)
  }
  let cuerpo: RespuestaToken = {}
  try {
    cuerpo = (await res.json()) as RespuestaToken
  } catch {
    cuerpo = {}
  }
  return { ...cuerpo, error: res.ok ? undefined : String(cuerpo.error ?? `http-${res.status}`) }
}

/** Espera el código que Google devuelve al loopback 127.0.0.1. Ignora pedidos sin code ni error (favicon). */
function esperarCodigo(timeoutMs: number): {
  puerto: () => number
  resultado: Promise<{ code: string | null; state: string | null; error: string | null }>
  cerrar: () => void
  listo: Promise<void>
} {
  let resolver!: (v: { code: string | null; state: string | null; error: string | null }) => void
  const resultado = new Promise<{ code: string | null; state: string | null; error: string | null }>((r) => {
    resolver = r
  })
  let fin = false
  const srv = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    const code = url.searchParams.get('code')
    const error = url.searchParams.get('error')
    const state = url.searchParams.get('state')
    if (!code && !error) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end()
      return
    }
    const ok = Boolean(code) && !error
    const html =
      '<!doctype html><meta charset=utf-8><title>Lexa</title>' +
      `<body style="font-family:sans-serif;padding:2rem"><p>${ok ? T.GCAL_CERRAR_OK : T.GCAL_CERRAR_MAL}</p></body>`
    res.writeHead(ok ? 200 : 400, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end(html)
    if (!fin) {
      fin = true
      resolver({ code, state, error })
    }
  })
  const listo = new Promise<void>((r, j) => {
    srv.once('error', j)
    srv.listen(0, '127.0.0.1', () => r())
  })
  const timer = setTimeout(() => {
    if (!fin) {
      fin = true
      resolver({ code: null, state: null, error: 'timeout' })
    }
  }, timeoutMs)
  timer.unref?.()
  return {
    puerto: () => (srv.address() as AddressInfo).port,
    resultado,
    cerrar: () => {
      clearTimeout(timer)
      srv.close()
      srv.closeAllConnections?.()
    },
    listo,
  }
}

/** Entrar con Google: abre el navegador, recibe el código en loopback y guarda los tokens cifrados. */
export async function conectarCuenta(deps: DepsCuenta): Promise<Tokens> {
  const ahora = deps.ahora ?? Date.now
  const datos = await deps.almacen.leer()
  const cred = datos.cred
  if (!cred || !clienteValido(cred)) throw new GcalError('cliente', T.CAL_CLIENT_FALTA)

  const { verifier, challenge } = pkce()
  const state = randomBytes(16).toString('base64url')
  const cb = esperarCodigo(deps.loginTimeoutMs ?? GCAL_LOGIN_TIMEOUT_MS)
  try {
    await cb.listo
    const redirect = `http://127.0.0.1:${cb.puerto()}`
    const urlAuth = urlAutorizacion({ clientId: cred.clientId, redirect, state, challenge })
    await deps.abrir(urlAuth)
    const r = await cb.resultado
    if (r.error === 'timeout') throw new GcalError('login', T.GCAL_TIMEOUT)
    if (r.error) throw new GcalError('login', T.GCAL_CANCELO)
    if (!r.code) throw new GcalError('login', T.GCAL_SIN_CODIGO)
    if (r.state !== state) throw new GcalError('login', T.GCAL_OAUTH_ESTADO)

    const base = deps.urls ?? URLS_DEFECTO
    const tok = await postForm(
      deps,
      base.token,
      formularioCodigo({
        clientId: cred.clientId,
        clientSecret: cred.clientSecret,
        code: r.code,
        verifier,
        redirect,
      }),
      deps.timeoutMs ?? GCAL_TIMEOUT_MS,
    )
    if (!tok.access_token || !tok.refresh_token) throw new GcalError('login', T.CAL_LOGIN_MAL)

    const api = crearApiGcal({
      fetch: deps.fetch,
      token: async () => tok.access_token as string,
      base: base.api,
      timeoutMs: deps.timeoutMs ?? GCAL_TIMEOUT_MS,
    })
    const cals = await api.listarCalendarios()
    const principal = cals.find((c) => c.primary)?.id ?? cals[0]?.id ?? ''

    const tokens: Tokens = {
      access: tok.access_token,
      refresh: tok.refresh_token,
      expira: expiraEn(tok.expires_in, ahora()),
      cuenta: principal,
    }
    await deps.almacen.guardar({ ...datos, tokens })
    return tokens
  } finally {
    cb.cerrar()
  }
}

/** Access token vigente. Refresca con el refresh token; si Google lo rechaza, borra la sesión. */
export async function tokenVigente(deps: DepsCuenta, forzar = false): Promise<string> {
  const ahora = deps.ahora ?? Date.now
  const datos = await deps.almacen.leer()
  const t = datos.tokens
  if (!t || (!t.access && !t.refresh)) throw new GcalError('sin_cuenta', T.GCAL_NO_CUENTA)
  if (!forzar && t.access && t.expira > ahora()) return t.access
  if (!t.refresh) throw new GcalError('sin_cuenta', T.GCAL_NO_CUENTA)
  const cred = datos.cred
  if (!cred || !clienteValido(cred)) throw new GcalError('cliente', T.CAL_CLIENT_FALTA)

  const base = deps.urls ?? URLS_DEFECTO
  const r = await postForm(
    deps,
    base.token,
    formularioRefresco({ clientId: cred.clientId, clientSecret: cred.clientSecret, refreshToken: t.refresh }),
    deps.timeoutMs ?? GCAL_TIMEOUT_MS,
  )
  if (!r.access_token) {
    if (r.error === 'invalid_grant' || r.error === 'unauthorized_client' || r.error?.startsWith('http-4')) {
      await deps.almacen.guardar({ ...datos, tokens: undefined })
      throw new GcalError('revocado', T.GCAL_REVOCADO)
    }
    throw new GcalError('api', T.GCAL_REVOCADO)
  }
  const nuevo: Tokens = {
    access: r.access_token,
    refresh: r.refresh_token || t.refresh,
    expira: expiraEn(r.expires_in, ahora()),
    cuenta: t.cuenta,
  }
  await deps.almacen.guardar({ ...datos, tokens: nuevo })
  return nuevo.access
}

/** Salir: revoca en Google si hay red (sin fallar si no la hay) y borra los tokens. Conserva el ID de cliente. */
export async function desconectarCuenta(deps: DepsCuenta): Promise<void> {
  const datos = await deps.almacen.leer()
  const t = datos.tokens
  if (t && (t.refresh || t.access)) {
    const base = deps.urls ?? URLS_DEFECTO
    try {
      await postForm(deps, base.revoke, new URLSearchParams({ token: t.refresh || t.access }), 5_000)
    } catch {
      // Sin red: igual se borra la copia local.
    }
  }
  await deps.almacen.guardar({ cred: datos.cred })
}
