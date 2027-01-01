/** Suena el recordatorio? No molestar lo tapa; la preferencia de sonido queda guardada. Pura (sin Node). */
export function sonidoRecordatorio(prefs: { recordatorioSonido: boolean; modoSilencio: boolean }): boolean {
  return prefs.recordatorioSonido && !prefs.modoSilencio
}
