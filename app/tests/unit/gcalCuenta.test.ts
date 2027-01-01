import { describe, it, expect } from 'vitest'
import { createHash } from 'node:crypto'
import http from 'node:http'
import { GcalError } from '../../src/core/gcal'
import {
  clienteValido,
  conectarCuenta,
  desconectarCuenta,
  tokenVigente,
  type AlmacenGcal,
  type DatosGcal,
  type DepsCuenta,
} from '../../src/core/gcalCuenta'
import { BASE_FAKE, CUENTA, crearFakeGoogle } from './gcalFake'

function almacenMemoria(inicial: DatosGcal = {}): AlmacenGcal & { datos: DatosGcal } {
  const s = {
    datos: structuredClone(inicial) as DatosGcal,
    async leer() {
      return structuredClone(s.datos) as DatosGcal
    },
    async guardar(d: DatosGcal) {
      s.datos = structuredClone(d) as DatosGcal
    },
  }
  return s
}

const CRED = { clientId: 'cliente-de-prueba-123.apps.googleusercontent.com', clientSecret: 'secreto-prueba' }
const URLS = { token: `${BASE_FAKE}/token`, revoke: `${BASE_FAKE}/revoke`, api: BASE_FAKE, auth: 'https://accounts.example/auth' }

/** Hace de navegador: lee la URL de consentimiento y vuelve al loopback con code y state. */
function navegadorSimulado(opts: { state?: string; error?: string; sinCode?: boolean }) {
  return async (url: string) => {
    const u = new URL(url)
    const redirect = u.searchParams.get('redirect_uri') ?? ''
    const state = opts.state ?? u.searchParams.get('state') ?? ''
    const qs = opts.error
      ? `?error=${opts.error}&state=${state}`
      : opts.sinCode
        ? `?state=${state}`
        : `?code=codigo-de-prueba&state=${state}`
    await new Promise<void>((resolve, reject) => {
      http
        .get(`${redirect}${qs}`, (res) => {
          res.resume()
          res.on('end', () => resolve())
        })
        .on('error', reject)
    })
  }
}

function depsCon(g: ReturnType<typeof crearFakeGoogle>, almacen: AlmacenGcal, abrir: DepsCuenta['abrir']): DepsCuenta {
  return {
    almacen,
    fetch: g.fetch,
    abrir,
    urls: URLS,
    timeoutMs: 2_000,
    loginTimeoutMs: 5_000,
    ahora: () => Date.parse('2026-12-14T12:00:00Z'),
  }
}

describe('gcalCuenta: entrar, refrescar y salir', () => {
  it('valida el ID y el secreto de cliente antes de intentar', () => {
    expect(clienteValido(CRED)).toBe(true)
    expect(clienteValido({ clientId: 'corto', clientSecret: 'x' })).toBe(false)
    expect(clienteValido({})).toBe(false)
  })

  it('entra por loopback con PKCE, guarda tokens cifrables y usa el calendario principal', async () => {
    const g = crearFakeGoogle()
    const almacen = almacenMemoria({ cred: CRED })
    let urlAbierta = ''
    const abrirYVolver = navegadorSimulado({})
    const tokens = await conectarCuenta(
      depsCon(g, almacen, async (url) => {
        urlAbierta = url
        await abrirYVolver(url)
      }),
    )
    expect(urlAbierta.startsWith('https://accounts.google.com/')).toBe(true)
    expect(tokens.cuenta).toBe(CUENTA)
    expect(almacen.datos.tokens?.refresh).toBe('ref-1')

    // PKCE: el verificador que llegó a /token debe dar el challenge que se mandó a Google.
    const challenge = new URL(urlAbierta).searchParams.get('code_challenge')
    const verifier = g.ultimoForm?.get('code_verifier') ?? ''
    expect(createHash('sha256').update(verifier).digest('base64url')).toBe(challenge)
    expect(g.ultimoForm?.get('client_secret')).toBe(CRED.clientSecret)
  })

  it('rechaza una respuesta con state distinto (protección CSRF)', async () => {
    const g = crearFakeGoogle()
    const almacen = almacenMemoria({ cred: CRED })
    const err = await conectarCuenta(depsCon(g, almacen, navegadorSimulado({ state: 'otro' }))).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(GcalError)
    expect(err).toMatchObject({ clave: 'login' })
    expect(almacen.datos.tokens).toBeUndefined()
  })

  it('informa cuando el usuario cancela en Google y cuando no llega código', async () => {
    const g = crearFakeGoogle()
    const a1 = almacenMemoria({ cred: CRED })
    await expect(conectarCuenta(depsCon(g, a1, navegadorSimulado({ error: 'access_denied' })))).rejects.toBeInstanceOf(GcalError)
    const a2 = almacenMemoria({ cred: CRED })
    // Sin code ni error el loopback no cierra el turno: vence el tiempo de espera (corto en el test).
    const corta = { ...depsCon(g, a2, navegadorSimulado({ sinCode: true })), loginTimeoutMs: 300 }
    await expect(conectarCuenta(corta)).rejects.toMatchObject({ clave: 'login' })
  })

  it('sin ID de cliente no abre nada', async () => {
    const g = crearFakeGoogle()
    let abrio = false
    await expect(
      conectarCuenta(
        depsCon(g, almacenMemoria({}), () => {
          abrio = true
        }),
      ),
    ).rejects.toMatchObject({ clave: 'cliente' })
    expect(abrio).toBe(false)
  })

  it('refresca un token vencido con el refresh token', async () => {
    const g = crearFakeGoogle()
    const almacen = almacenMemoria({
      cred: CRED,
      tokens: { access: 'viejo', refresh: 'ref-1', expira: Date.parse('2026-12-14T11:00:00Z'), cuenta: CUENTA },
    })
    const access = await tokenVigente(depsCon(g, almacen, async () => {}))
    expect(access).toMatch(/^acc-/)
    expect(almacen.datos.tokens?.access).toBe(access)
    expect(almacen.datos.tokens?.refresh).toBe('ref-1')
  })

  it('un token vigente no pide red', async () => {
    const g = crearFakeGoogle()
    const almacen = almacenMemoria({
      cred: CRED,
      tokens: { access: 'vigente', refresh: 'r', expira: Date.parse('2026-12-14T13:00:00Z'), cuenta: CUENTA },
    })
    expect(await tokenVigente(depsCon(g, almacen, async () => {}))).toBe('vigente')
    expect(g.llamadas).toHaveLength(0)
  })

  it('si Google revoca el refresh, borra la sesión y avisa que hay que volver a conectar', async () => {
    const g = crearFakeGoogle()
    g.tokenModo.valor = 'invalid_grant'
    const almacen = almacenMemoria({
      cred: CRED,
      tokens: { access: '', refresh: 'roto', expira: 0, cuenta: CUENTA },
    })
    await expect(tokenVigente(depsCon(g, almacen, async () => {}))).rejects.toMatchObject({ clave: 'revocado' })
    expect(almacen.datos.tokens).toBeUndefined()
    expect(almacen.datos.cred).toEqual(CRED)
  })

  it('sin red al refrescar devuelve offline sin borrar la sesión', async () => {
    const g = crearFakeGoogle()
    g.caerRed.activo = true
    const almacen = almacenMemoria({
      cred: CRED,
      tokens: { access: '', refresh: 'ref-1', expira: 0, cuenta: CUENTA },
    })
    await expect(tokenVigente(depsCon(g, almacen, async () => {}))).rejects.toMatchObject({ clave: 'offline' })
    expect(almacen.datos.tokens?.refresh).toBe('ref-1')
  })

  it('salir revoca si hay red, borra los tokens y conserva el ID de cliente', async () => {
    const g = crearFakeGoogle()
    const almacen = almacenMemoria({
      cred: CRED,
      tokens: { access: 'a', refresh: 'ref-1', expira: 0, cuenta: CUENTA },
      cache: { ts: 1, eventos: [] },
    })
    await desconectarCuenta(depsCon(g, almacen, async () => {}))
    expect(g.llamadas.some((l) => l.url.endsWith('/revoke'))).toBe(true)
    expect(almacen.datos).toEqual({ cred: CRED })
  })

  it('salir sin red igual borra la copia local', async () => {
    const g = crearFakeGoogle()
    g.caerRed.activo = true
    const almacen = almacenMemoria({
      cred: CRED,
      tokens: { access: 'a', refresh: 'ref-1', expira: 0, cuenta: CUENTA },
    })
    await desconectarCuenta(depsCon(g, almacen, async () => {}))
    expect(almacen.datos.tokens).toBeUndefined()
  })
})
