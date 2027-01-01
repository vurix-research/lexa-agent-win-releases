/**
 * Voz hablada de Windows (SAPI vía PowerShell). Lógica pura, sin Electron ni procesos:
 * elegir la voz, recortar el texto, armar los argumentos y decidir si se puede hablar.
 * El proceso lo lleva src/main/hablar.ts.
 */

/** Mismos límites que Linux: recordatorios 400, resumen del día 1800 (flow_lexa/hoy.py MAX_VOZ). */
export const MAX_VOZ_RECORDATORIO = 400
export const MAX_VOZ_HOY = 1800

export type VozInstalada = { nombre: string; cultura: string }

/** Voz instalada del idioma (prefiere es-ES o en-US). null = usar la voz por defecto del sistema. */
export function elegirVoz(voces: readonly VozInstalada[], idioma: 'es' | 'en' = 'es'): string | null {
  const delIdioma = voces.filter((v) => typeof v.nombre === 'string' && new RegExp(`^${idioma}(-|$)`, 'i').test(String(v.cultura ?? '')))
  const pais = idioma === 'es' ? /^es-ES$/i : /^en-US$/i
  const elegida = delIdioma.find((v) => pais.test(v.cultura)) ?? delIdioma[0]
  return elegida && elegida.nombre.trim() ? elegida.nombre.trim() : null
}

/** Texto de una línea, recortado a `max` caracteres sin partir palabras ni pares de surrogates. */
export function truncarVoz(texto: string, max: number): string {
  const limpio = String(texto ?? '').replace(/\s+/gu, ' ').trim()
  if (limpio.length <= max) return limpio
  let corte = limpio.slice(0, max)
  const espacio = corte.lastIndexOf(' ')
  if (espacio >= 0 && espacio > max - 60) corte = corte.slice(0, espacio)
  const ultimo = corte.charCodeAt(corte.length - 1)
  if (ultimo >= 0xd800 && ultimo <= 0xdbff) corte = corte.slice(0, -1)
  return corte.trimEnd()
}

/** Ajuste "No molestar" leído del JSON de prefs (clave modo_silencio). Acepta true, 1, "1", "true", "si", "on". */
export function modoSilencioDesde(valor: unknown): boolean {
  if (valor === true || valor === 1) return true
  return ['1', 'true', 'si', 'sí', 'on', 'yes'].includes(String(valor ?? '').trim().toLowerCase())
}

export type OpcionesPuedeHablar = {
  plataforma: string
  /** Valor crudo de la pref modo_silencio. */
  modoSilencio?: unknown
  /** Pref recordatorioSonido (solo aplica a avisos automáticos). */
  sonido?: boolean
  /** true para recordatorios y resumen automático; false cuando la persona pide leer. */
  automatico: boolean
}

/**
 * Si se puede hablar ahora. Solo Windows. Un pedido explícito de la persona (leer el día)
 * no se silencia con "No molestar", igual que en Linux; lo automático sí.
 */
export function puedeHablar(opts: OpcionesPuedeHablar): boolean {
  if (opts.plataforma !== 'win32') return false
  if (!opts.automatico) return true
  if (opts.sonido === false) return false
  return !modoSilencioDesde(opts.modoSilencio)
}

/** Script fijo de PowerShell: nunca recibe texto del usuario por la línea de comandos. */
export const SCRIPT_LISTAR_VOCES = [
  "$ErrorActionPreference = 'Stop'",
  'Add-Type -AssemblyName System.Speech',
  '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer',
  '$v = @($s.GetInstalledVoices() | ForEach-Object { [pscustomobject]@{ nombre = $_.VoiceInfo.Name; cultura = $_.VoiceInfo.Culture.Name } })',
  '$s.Dispose()',
  'ConvertTo-Json -InputObject $v -Compress',
].join('\n')

/**
 * Lee por stdin un JSON en base64 (texto + voz) y habla. El texto nunca entra al script ni a la línea de comandos.
 * Si la voz no está instalada se cae a la voz por defecto.
 */
export const SCRIPT_HABLAR = [
  "$ErrorActionPreference = 'Stop'",
  'Add-Type -AssemblyName System.Speech',
  '$crudo = [Console]::In.ReadToEnd().Trim()',
  '$p = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($crudo)) | ConvertFrom-Json',
  '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer',
  'try { if ($p.voz) { $s.SelectVoice([string]$p.voz) } } catch { }',
  '$s.Speak([string]$p.texto)',
  '$s.Dispose()',
].join('\n')

/** PowerShell -EncodedCommand espera base64 de UTF-16LE. */
export function codificarScript(script: string): string {
  return Buffer.from(script, 'utf16le').toString('base64')
}

/** Argumentos de powershell.exe para hablar (el script va codificado; el texto va por stdin). */
export function argsHablar(): string[] {
  return ['-NoProfile', '-NonInteractive', '-EncodedCommand', codificarScript(SCRIPT_HABLAR)]
}

export function argsListarVoces(): string[] {
  return ['-NoProfile', '-NonInteractive', '-EncodedCommand', codificarScript(SCRIPT_LISTAR_VOCES)]
}

/** Carga para stdin: base64 de un JSON UTF-8 (solo ASCII, sin problemas de codificación). */
export function payloadVoz(texto: string, voz: string | null): string {
  return Buffer.from(JSON.stringify({ texto, voz }), 'utf8').toString('base64')
}

/** Interpreta la salida de SCRIPT_LISTAR_VOCES. Descarta lo que no tenga forma de voz. */
export function parsearVoces(salida: string): VozInstalada[] {
  const raw = String(salida ?? '').trim()
  if (!raw) return []
  let datos: unknown
  try {
    datos = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(datos)) return []
  return datos
    .filter(
      (v): v is VozInstalada =>
        typeof v === 'object' &&
        v !== null &&
        typeof (v as VozInstalada).nombre === 'string' &&
        typeof (v as VozInstalada).cultura === 'string',
    )
    .map((v) => ({ nombre: v.nombre, cultura: v.cultura }))
}
