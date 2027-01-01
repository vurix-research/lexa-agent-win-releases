/**
 * Ganchos SOLO para la prueba E2E de Windows.
 * Inertes salvo que el proceso tenga LEXA_E2E_HOOKS=1 (nunca lo setea la app ni el instalador).
 *
 * Variables que habilita (solo con LEXA_E2E_HOOKS=1):
 *  - LEXA_E2E_GROQ_BASE: base de la API de Groq para transcribir (ej. http://127.0.0.1:PUERTO/openai/v1).
 *  - LEXA_E2E_ICAL_LOCAL=1: deja bajar calendarios iCal desde http://127.0.0.1 o localhost.
 */
export function e2eActivo(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.LEXA_E2E_HOOKS === '1'
}

/** Devuelve la base de prueba si el gancho está activo y la variable viene con valor; si no, el default. */
export function baseE2E(nombre: string, defecto: string, env: NodeJS.ProcessEnv = process.env): string {
  if (!e2eActivo(env)) return defecto
  const v = (env[nombre] || '').trim()
  return v || defecto
}

/** Calendario local por HTTP solo en prueba E2E (la app exige https en uso normal). */
export function icalLocalE2E(env: NodeJS.ProcessEnv = process.env): boolean {
  return e2eActivo(env) && env.LEXA_E2E_ICAL_LOCAL === '1'
}
