/** Transcribe con el Oído elegido: mira la clave y el tope antes, y anota el costo después. */
import { app } from 'electron'
import { rutasDesde } from '../core/paths.js'
import { cargarPrefs } from '../core/prefs.js'
import { presupuestoMes } from '../core/gasto.js'
import { registrarGroq, segundosDeTexto } from '../core/gastoGroq.js'
import { transcribirCon } from '../core/oido.js'
import { nombreServicio } from '../core/conexiones.js'
import { cabeEnTope, usdOido } from '../core/tope.js'
import { appendJsonl } from '../core/store.js'
import { T } from '../core/textos.js'
import { claveDeServicio, leerClaves } from './claves.js'

export type ResultadoOido = { ok: true; texto: string } | { ok: false; error: string; sinClave?: boolean }

/** Errores de red o del servicio se lanzan; la falta de clave y el tope vuelven como resultado. */
export async function oir(bytes: Buffer, mime: string, prefijo = 'dictado'): Promise<ResultadoOido> {
  const r = rutasDesde(app.getPath('userData'))
  const { oido } = await cargarPrefs(r.prefs)
  const apiKey = claveDeServicio(await leerClaves(), oido)
  if (!apiKey) {
    const error = oido === 'groq' ? T.ERR_FALTA_GROQ : T.ERR_FALTA_OIDO.replace('{nombre}', nombreServicio('oido', oido))
    return { ok: false, error, sinClave: true }
  }
  if (!(await cabeEnTope(r.uso, presupuestoMes()))) return { ok: false, error: T.TOPE_API_TRANS }
  const texto = await transcribirCon(oido, {
    apiKey,
    audio: bytes,
    filename: `${prefijo}.${mime.includes('ogg') ? 'ogg' : 'webm'}`,
    mime,
  })
  try {
    const segundos = segundosDeTexto(texto)
    if (oido === 'groq') await registrarGroq(r.uso, segundos)
    else {
      const ts = new Date().toISOString()
      await appendJsonl(r.uso, { ts, fecha: ts.slice(0, 10), proveedor: oido, tipo: 'oido', segundos, usd: usdOido(oido, segundos), llamadas: 0 })
    }
  } catch {
    /* el registro de gasto no debe romper el dictado */
  }
  return { ok: true, texto }
}
