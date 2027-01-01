/** Rutas de datos en userData (sin Electron: recibe root). */
import path from 'node:path'

/** Nombre fijo de la carpeta bajo %APPDATA% / equivalente. */
export const USER_DATA_DIR = 'LexaWin'

export type RutasDatos = {
  root: string
  tareas: string
  agenda: string
  historial: string
  ordenes: string
  uso: string
  prefs: string
  claves: string
  log: string
  papelera: string
  aprendidas: string
  diccionario: string
  listas: string
  grabacionesIndex: string
  grabacionesDir: string
  notasGrabaciones: string
  charla: string
  atajos: string
  reglasEstilo: string
  recordatoriosMarcas: string
  /** Última vez que Lexa estuvo viva revisando recordatorios (para contar los perdidos al despertar). */
  recordatoriosVivo: string
}

export function rutasDesde(root: string): RutasDatos {
  return {
    root,
    tareas: path.join(root, 'tareas.json'),
    agenda: path.join(root, 'agenda.json'),
    historial: path.join(root, 'historial.jsonl'),
    ordenes: path.join(root, 'ordenes.jsonl'),
    uso: path.join(root, 'uso.jsonl'),
    prefs: path.join(root, 'prefs.json'),
    claves: path.join(root, 'claves.bin'),
    log: path.join(root, 'log.txt'),
    papelera: path.join(root, 'papelera.json'),
    aprendidas: path.join(root, 'aprendidas.json'),
    diccionario: path.join(root, 'diccionario.json'),
    listas: path.join(root, 'listas.json'),
    grabacionesIndex: path.join(root, 'grabaciones.json'),
    notasGrabaciones: path.join(root, 'notas-grabaciones.json'),
    grabacionesDir: path.join(root, 'grabaciones'),
    charla: path.join(root, 'charla.json'),
    recordatoriosMarcas: path.join(root, 'recordatorios-avisados.json'),
    recordatoriosVivo: path.join(root, 'recordatorios-vivo.json'),
    atajos: path.join(root, 'atajos.json'),
    reglasEstilo: path.join(root, 'estilos.json'),
  }
}
