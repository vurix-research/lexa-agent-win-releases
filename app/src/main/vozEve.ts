/**
 * Voz natural (xAI o ElevenLabs): decide si se usa (Ajustes, clave, tope), pide el audio y anota
 * el costo estimado en uso.jsonl. Si algo falla devuelve null y hablar.ts sigue con la voz de Windows.
 */
import { app } from 'electron'
import { appendJsonl } from '../core/store.js'
import { gastoParaIa } from '../core/gasto.js'
import { cargarPrefs } from '../core/prefs.js'
import { rutasDesde } from '../core/paths.js'
import { decidirEve, pedirEve, usdEve, VOZ_EVE_ID } from '../core/vozEve.js'
import { claveDeServicio, leerClaves } from './claves.js'
import { pedirEleven } from '../core/vozEleven.js'
import { usdVoz } from '../core/tope.js'
import { IDIOMA_ACTUAL } from '../core/textos.js'

type Registro = (nivel: string, msg: string) => void

export async function audioEve(texto: string, registro?: Registro): Promise<Buffer | null> {
  const rutas = rutasDesde(app.getPath('userData'))
  const prefs = await cargarPrefs(rutas.prefs).catch(() => null)
  const servicio = prefs?.voz ?? 'compu'
  if (servicio === 'compu') return null
  const clave = claveDeServicio(await leerClaves(), servicio)
  const { gastadoMes, presupuestoUsd } = await gastoParaIa(rutas.uso)
  const usd = servicio === 'xai' ? usdEve(texto) : usdVoz('eleven', texto)
  const decision = decidirEve({ activa: true, clave, gastadoMes, presupuestoUsd, usd })
  if (decision !== 'usar') {
    if (decision === 'tope') registro?.('info', 'voz natural: tope del mes; uso la de Windows')
    return null
  }
  const audio = servicio === 'xai' ? await pedirEve(texto, clave) : await pedirEleven(texto, clave, IDIOMA_ACTUAL)
  if (!audio) {
    registro?.('warn', 'voz natural: sin respuesta; uso la de Windows')
    return null
  }
  try {
    const ts = new Date().toISOString()
    await appendJsonl(rutas.uso, {
      ts,
      fecha: ts.slice(0, 10),
      modelo: servicio === 'xai' ? `xai-tts-${VOZ_EVE_ID}` : 'eleven-tts',
      proveedor: servicio,
      tipo: 'tts',
      usd,
      llamadas: 1,
    })
  } catch {
    /* el registro de gasto no debe frenar la voz */
  }
  return audio
}
