/** Voz natural de ElevenLabs (puerto de voice/bin/voz_eleven.py). Puro, sin Electron. */
export const BASE_ELEVEN = 'https://api.elevenlabs.io'
export const MODELO_ELEVEN = 'eleven_flash_v2_5'
const TASA = 24000

type Voz = { voice_id?: unknown; category?: unknown; labels?: Record<string, unknown> | null; verified_languages?: Array<{ language?: unknown }> | null }

/** La mejor voz de la cuenta para ese idioma: que lo hable, que no sea de las que se dan de baja y femenina. */
export function elegirVozEleven(voces: Voz[], idioma: 'es' | 'en'): string {
  const puntos = (v: Voz): number =>
    (v.labels?.language === idioma || (v.verified_languages ?? []).some((x) => x.language === idioma) ? 4 : 0) +
    (v.category !== 'premade' ? 2 : 0) +
    (v.labels?.gender === 'female' ? 1 : 0)
  const validas = voces.filter((v) => typeof v?.voice_id === 'string' && v.voice_id)
  let mejor: Voz | undefined
  for (const v of validas) if (!mejor || puntos(v) > puntos(mejor)) mejor = v
  return mejor ? String(mejor.voice_id) : ''
}

/** Cabecera WAV para PCM mono de 16 bits. */
export function wavDePcm(pcm: Buffer, tasa = TASA): Buffer {
  const h = Buffer.alloc(44)
  h.write('RIFF', 0)
  h.writeUInt32LE(36 + pcm.length, 4)
  h.write('WAVEfmt ', 8)
  h.writeUInt32LE(16, 16)
  h.writeUInt16LE(1, 20)
  h.writeUInt16LE(1, 22)
  h.writeUInt32LE(tasa, 24)
  h.writeUInt32LE(tasa * 2, 28)
  h.writeUInt16LE(2, 32)
  h.writeUInt16LE(16, 34)
  h.write('data', 36)
  h.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([h, pcm])
}

/** WAV con el texto leído, o null si no se pudo. No loguea el texto ni la clave. */
export async function pedirEleven(texto: string, clave: string, idioma: 'es' | 'en', fetchFn: typeof fetch = fetch): Promise<Buffer | null> {
  if (!texto.trim() || !clave.trim()) return null
  try {
    const lista = await fetchFn(`${BASE_ELEVEN}/v2/voices?page_size=100`, { headers: { 'xi-api-key': clave }, signal: AbortSignal.timeout(15_000) })
    if (!lista.ok) return null
    const voz = elegirVozEleven(((await lista.json()) as { voices?: Voz[] }).voices ?? [], idioma)
    if (!voz) return null
    const r = await fetchFn(`${BASE_ELEVEN}/v1/text-to-speech/${encodeURIComponent(voz)}?output_format=pcm_${TASA}`, {
      method: 'POST',
      headers: { 'xi-api-key': clave, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: texto, model_id: MODELO_ELEVEN, language_code: idioma }),
      signal: AbortSignal.timeout(20_000),
    })
    if (!r.ok) return null
    const pcm = Buffer.from(await r.arrayBuffer())
    return pcm.length ? wavDePcm(pcm) : null
  } catch {
    return null
  }
}
