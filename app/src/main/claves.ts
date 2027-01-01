/**
 * Claves cifradas con safeStorage (DPAPI en Windows).
 * Solo proceso main. En Linux sin safeStorage: archivo local marcado (dev).
 * Guarda: la clave del proveedor de IA elegido (+ modelo y URL opcionales), la clave de Anthropic
 * de antes (sigue leyéndose como Claude) y la de Groq (transcripción).
 */
import { app, safeStorage } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { escribirAtomico, leerJson } from '../core/store.js'
import { configIa, fusionarEnv, type ConfigIA, type EnvMap } from '../core/llm.js'

export type Claves = {
  /** Clave de Anthropic de antes (equivale a LEXA_ANTHROPIC_KEY = Claude). */
  anthropic?: string
  groq?: string
  /** Clave del proveedor de IA elegido (LEXA_IA_KEY). */
  ia?: string
  iaProveedor?: string
  iaModelo?: string
  iaUrl?: string
  /** Clave de xAI para la voz Eve (TTS). */
  xai?: string
  /** Clave de OpenAI cargada para el Oído. */
  oidoOpenai?: string
  /** Clave de ElevenLabs (Oído y voz). */
  eleven?: string
  /** Link iCal secreto (Google, Outlook o iCloud). Solo lectura. */
  icalUrl?: string
}

type ClavesArchivo = {
  v: 1
  cipher?: string
  plainDev?: Claves
}

function clavesPath(): string {
  return path.join(app.getPath('userData'), 'claves.bin')
}

export async function leerClaves(): Promise<Claves> {
  const p = clavesPath()
  try {
    if (safeStorage.isEncryptionAvailable()) {
      const raw = await fs.readFile(p)
      const texto = safeStorage.decryptString(raw)
      return JSON.parse(texto) as Claves
    }
    const data = await leerJson<ClavesArchivo>(p, { v: 1 })
    return data.plainDev || {}
  } catch {
    return {}
  }
}

/** True si el sistema cifra las claves (DPAPI). False: se guardan sin cifrar. */
export function clavesCifradas(): boolean {
  try {
    return safeStorage.isEncryptionAvailable()
  } catch {
    return false
  }
}

export async function guardarClaves(claves: Claves): Promise<void> {
  const p = clavesPath()
  const limpio: Claves = {
    anthropic: (claves.anthropic || '').trim(),
    groq: (claves.groq || '').trim(),
    ia: (claves.ia || '').trim(),
    iaProveedor: (claves.iaProveedor || '').trim(),
    iaModelo: (claves.iaModelo || '').trim(),
    iaUrl: (claves.iaUrl || '').trim(),
    icalUrl: (claves.icalUrl || '').trim(),
    xai: (claves.xai || '').trim(),
    oidoOpenai: (claves.oidoOpenai || '').trim(),
    eleven: (claves.eleven || '').trim(),
  }
  const payload = JSON.stringify(limpio)
  if (safeStorage.isEncryptionAvailable()) {
    const buf = safeStorage.encryptString(payload)
    await fs.mkdir(path.dirname(p), { recursive: true })
    await fs.writeFile(p, buf, { mode: 0o600 })
    return
  }
  // Dev Linux: sin DPAPI. Nunca loguear el valor.
  await escribirAtomico(
    p,
    `${JSON.stringify({ v: 1, plainDev: limpio } satisfies ClavesArchivo, null, 2)}\n`,
    { mode: 0o600 },
  )
}

/** Las claves guardadas vistas como variables LEXA_* (mismos nombres que el .env de Linux). */
export function envDeClaves(c: Claves): EnvMap {
  return {
    LEXA_ANTHROPIC_KEY: c.anthropic || '',
    LEXA_IA_PROVEEDOR: c.iaProveedor || '',
    LEXA_IA_KEY: c.ia || '',
    LEXA_IA_MODELO: c.iaModelo || '',
    LEXA_IA_URL: c.iaUrl || '',
  }
}

/** Proveedor activo: las variables de entorno LEXA_* pisan lo guardado (como antes con LEXA_ANTHROPIC_KEY). */
export async function configIaActual(): Promise<ConfigIA> {
  const c = await leerClaves()
  return configIa(fusionarEnv(envDeClaves(c), process.env))
}

export async function claveGroq(): Promise<string> {
  const env = (process.env.GROQ_API_KEY || '').trim()
  if (env) return env
  const c = await leerClaves()
  return (c.groq || '').trim()
}

export function mascara(clave: string): string {
  const k = (clave || '').trim()
  if (k.length < 8) return '••••'
  return `${k.slice(0, 4)}…${k.slice(-4)}`
}

/** La clave que Lexa ya tiene para ese servicio, aunque se haya cargado para otra cosa (Cerebro, Oído o Voz). */
export function claveDeServicio(c: Claves, servicio: string): string {
  const ia = c.iaProveedor === servicio ? (c.ia || '').trim() : ''
  if (servicio === 'groq') return (process.env.GROQ_API_KEY || '').trim() || (c.groq || '').trim()
  if (servicio === 'openai') return (c.oidoOpenai || '').trim() || ia
  if (servicio === 'eleven') return (c.eleven || '').trim()
  if (servicio === 'xai') return (c.xai || '').trim()
  if (servicio === 'anthropic') return ia || (c.anthropic || '').trim()
  return ia
}
