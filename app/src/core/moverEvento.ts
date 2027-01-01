/**
 * Mover un evento local (Linux gcal.mover -> patch con solo inicio): el fin se corre con el inicio
 * y se conserva la duración. Sin IO, lo usa el panel. Los eventos de link iCal no se mueven (solo lectura).
 */

const UNA_HORA_MS = 60 * 60 * 1000

export function fechasMovidas(
  ev: { inicio: string; fin?: string | null },
  nuevoInicio: string,
): { inicio: string; fin: string } {
  const ini = new Date(ev.inicio).getTime()
  const fin = ev.fin ? new Date(ev.fin).getTime() : Number.NaN
  const nuevo = new Date(nuevoInicio).getTime()
  const dur = Number.isFinite(ini) && Number.isFinite(fin) && fin > ini ? fin - ini : UNA_HORA_MS
  return { inicio: new Date(nuevo).toISOString(), fin: new Date(nuevo + dur).toISOString() }
}

/** Lo que escribe la persona: ISO con hora (2026-10-25T10:00:00) o una frase, que resuelve el parser. */
export function esIsoConHora(texto: string): boolean {
  const t = texto.trim()
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(t) && Number.isFinite(new Date(t).getTime())
}
