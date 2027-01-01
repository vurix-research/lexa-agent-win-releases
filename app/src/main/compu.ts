/** La parte de Windows de las órdenes sin IA: carpetas del usuario, batería, avisos y zip. */
import { app, Notification, shell } from 'electron'
import { execFile } from 'node:child_process'
import { configurarCompu } from '../core/ordenes/compu.js'

function powershell(comando: string, env: Record<string, string> = {}): Promise<string | null> {
  if (process.platform !== 'win32') return Promise.resolve(null)
  return new Promise((ok) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', comando],
      { timeout: 120_000, windowsHide: true, env: { ...process.env, ...env } },
      (err, salida) => ok(err ? null : String(salida)),
    )
  })
}

export function conectarCompu(): void {
  configurarCompu({
    carpetas: () => ({
      casa: app.getPath('home'),
      escritorio: app.getPath('desktop'),
      documentos: app.getPath('documents'),
      descargas: app.getPath('downloads'),
      imagenes: app.getPath('pictures'),
      videos: app.getPath('videos'),
      musica: app.getPath('music'),
    }),
    abrir: async (ruta) => (await shell.openPath(ruta)) === '',
    bateria: async () => {
      const s = await powershell('Get-CimInstance Win32_Battery | ForEach-Object { "$($_.EstimatedChargeRemaining) $($_.BatteryStatus)" }')
      const m = s?.match(/(\d+)\s+(\d+)/)
      // BatteryStatus 1 = descargando; el resto es enchufada.
      return m ? { n: Number(m[1]), enchufada: m[2] !== '1' } : null
    },
    avisarEn: (ms, texto) => {
      setTimeout(() => new Notification({ title: 'Lexa', body: texto }).show(), ms)
    },
    // Las rutas van por variables de entorno: nunca forman parte del comando. Sin -Force: no pisa.
    comprimir: async (origen, destino) =>
      (await powershell(
        "$ErrorActionPreference='Stop'; Compress-Archive -LiteralPath $env:LEXA_ORIGEN -DestinationPath $env:LEXA_DESTINO",
        { LEXA_ORIGEN: origen, LEXA_DESTINO: destino },
      )) !== null,
  })
}
