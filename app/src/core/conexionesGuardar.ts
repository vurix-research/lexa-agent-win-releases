/** Qué se guarda al conectar o desconectar un servicio. Puro: las claves y las preferencias entran y salen. */
import {
  mensajeProbar,
  nombreServicio,
  probarServicio,
  revisarClave,
  SERVICIOS,
  type EstadoProbar,
  type Rol,
} from './conexiones.js'
import type { Prefs } from './prefs.js'
import type { ClavesIaGuardadas, EntradaIa } from './proveedores.js'
import { T } from './textos.js'
import type { ConectarPedido } from '../shared/ipc.js'

export type ClavesConexion = ClavesIaGuardadas & { groq?: string; xai?: string; oidoOpenai?: string; eleven?: string }

type Deps<C extends ClavesConexion> = {
  guardarIa: (actual: ClavesIaGuardadas, entrada: EntradaIa) => { ok: true; claves: ClavesIaGuardadas } | { ok: false; error: string }
  claveDe: (c: C, servicio: string) => string
  probar?: typeof probarServicio
}

export async function conectar<C extends ClavesConexion>(
  claves: C,
  prefs: Prefs,
  p: ConectarPedido,
  deps: Deps<C>,
): Promise<{ ok: boolean; mensaje: string; claves?: C; prefs?: Prefs }> {
  const rol = p.rol
  const servicio = String(p.servicio || '')
  if (!SERVICIOS[rol]?.includes(servicio)) return { ok: false, mensaje: T.CON_NO_PARECE }
  if (rol === 'voz' && servicio === 'compu') {
    return { ok: true, mensaje: T.CON_LISTO.replace('{nombre}', T.CON_COMPU), prefs: { ...prefs, voz: 'compu', vozEve: false } }
  }
  const local = servicio === 'ollama' || servicio === 'compatible'
  const nueva = String(p.clave || '').trim()
  const clave = nueva || deps.claveDe(claves, servicio)
  if (nueva && !local) {
    const mal = revisarClave(servicio, nueva)
    if (mal) return { ok: false, mensaje: mal }
  }
  if (!clave && !local) return { ok: false, mensaje: T.CON_NADA_COPIADO }
  const estado: EstadoProbar = await (deps.probar ?? probarServicio)(servicio, clave, p.url ? { url: p.url } : {})
  const mensaje = mensajeProbar(estado, rol, servicio)
  // Sin saldo la clave sirve igual: se guarda y se avisa. Cualquier otra falla no guarda nada.
  if (estado !== 'ok' && estado !== 'saldo') return { ok: false, mensaje }

  if (rol === 'cerebro') {
    const r = deps.guardarIa(claves, { proveedor: servicio, clave, modelo: p.modelo || '', url: p.url || '' })
    if (!r.ok) return { ok: false, mensaje: r.error }
    return { ok: true, mensaje, claves: { ...claves, ...r.claves } }
  }
  const campo = servicio === 'openai' ? 'oidoOpenai' : (servicio as 'groq' | 'xai' | 'eleven')
  const salida: C = nueva ? { ...claves, [campo]: nueva } : claves
  const p2: Prefs =
    rol === 'oido'
      ? { ...prefs, oido: servicio as Prefs['oido'] }
      : { ...prefs, voz: servicio as Prefs['voz'], vozEve: servicio === 'xai' }
  return { ok: true, mensaje: estado === 'ok' ? T.CON_LISTO.replace('{nombre}', nombreServicio(rol, servicio)) : mensaje, claves: salida, prefs: p2 }
}

/** Saca la clave del servicio en uso. La de ElevenLabs se conserva si la usa el otro bloque. */
export function desconectar<C extends ClavesConexion>(claves: C, prefs: Prefs, rol: Rol): { claves: C; prefs: Prefs } {
  const c: C = { ...claves }
  const p: Prefs = { ...prefs }
  if (rol === 'cerebro') {
    c.ia = ''
    c.anthropic = ''
    c.iaProveedor = ''
    c.iaModelo = ''
    c.iaUrl = ''
  } else if (rol === 'oido') {
    if (p.oido === 'groq') c.groq = ''
    else if (p.oido === 'openai') c.oidoOpenai = ''
    else if (p.voz !== 'eleven') c.eleven = ''
    p.oido = 'groq'
  } else {
    if (p.voz === 'xai') c.xai = ''
    else if (p.voz === 'eleven' && p.oido !== 'eleven') c.eleven = ''
    p.voz = 'compu'
    p.vozEve = false
  }
  return { claves: c, prefs: p }
}
