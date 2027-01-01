/** Versión del aviso de primer arranque (LEGAL / claves / privacidad). */
export const AVISO_VERSION = 1

export type FilaPrivacidad = {
  feature: string
  provider: string
  what: string
  when: string
}

/** Tabla corta alineada con PRIVACY.md (solo lectura en UI). */
export const PRIVACY_TABLA: readonly FilaPrivacidad[] = [
  {
    feature: 'Dictado',
    provider: 'Groq (Whisper)',
    what: 'Audio del micrófono',
    when: 'Al dictar',
  },
  {
    feature: 'Órdenes (F12)',
    provider: 'Anthropic (Haiku)',
    what: 'Texto de lo que dijiste',
    when: 'Solo si las reglas locales no entienden',
  },
  {
    feature: 'Clima',
    provider: 'Open-Meteo',
    what: 'Nombre de ciudad',
    when: 'Al pedir el clima',
  },
] as const

export function avisoPendiente(aceptado: number | undefined): boolean {
  return (aceptado ?? 0) < AVISO_VERSION
}
