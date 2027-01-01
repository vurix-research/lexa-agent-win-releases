/** Helpers de tiempo/etiquetas puros (sin fs) para el renderer. */
import { T } from '../../core/textos'

const f = (plantilla: string, valores: Record<string, string | number>): string =>
  Object.entries(valores).reduce((acc, [k, v]) => acc.replace(`{${k}}`, String(v)), plantilla)

export function enCuanto(
  inicioIso: string | Date,
  ahora: Date = new Date(),
  finIso?: string | Date | null,
): string {
  if (!inicioIso) return ''
  const start = inicioIso instanceof Date ? inicioIso : new Date(inicioIso)
  if (!Number.isFinite(start.getTime())) return ''
  if (finIso) {
    const fin = finIso instanceof Date ? finIso : new Date(finIso)
    if (Number.isFinite(fin.getTime()) && fin.getTime() <= ahora.getTime()) return T.TIEMPO_PASO
    if (start.getTime() <= ahora.getTime() && Number.isFinite(fin.getTime()) && fin > ahora) {
      return T.TIEMPO_AHORA
    }
  } else if (start.getTime() < ahora.getTime()) {
    return T.TIEMPO_PASO
  }
  const delta = (start.getTime() - ahora.getTime()) / 1000
  if (delta < 0) return T.TIEMPO_PASO
  const mins = Math.round(delta / 60)
  if (mins <= 0) return T.TIEMPO_EN_UN_MOMENTO
  if (mins === 1) return T.TIEMPO_EN_1_MIN
  if (mins < 60) return f(T.TIEMPO_EN_MIN, { n: mins })
  const horas = Math.floor(mins / 60)
  const rest = mins % 60
  if (rest === 0) return horas === 1 ? T.TIEMPO_EN_1_H : f(T.TIEMPO_EN_H, { n: horas })
  if (horas < 24) return f(T.TIEMPO_EN_H_MIN, { h: horas, m: rest })
  const dias = Math.floor(horas / 24)
  return dias === 1 ? T.TIEMPO_MANIANA : f(T.TIEMPO_EN_DIAS, { n: dias })
}

export function etiquetaVencimiento(vencimiento: string | null | undefined, hoyDateStr: string): string {
  if (!vencimiento) return ''
  const dia = vencimiento.slice(0, 10)
  if (dia === hoyDateStr) return T.TIEMPO_HOY
  const manana = new Date(hoyDateStr + 'T12:00:00')
  manana.setDate(manana.getDate() + 1)
  if (dia === manana.toISOString().slice(0, 10)) return T.TIEMPO_MANIANA
  if (dia < hoyDateStr) {
    const a = new Date(hoyDateStr + 'T12:00:00')
    const b = new Date(dia + 'T12:00:00')
    const dias = Math.round((a.getTime() - b.getTime()) / 86400000)
    if (dias === 1) return T.TIEMPO_VENCIDA
    return f(T.TIEMPO_VENCIDA_HACE, { n: dias })
  }
  return dia
}
