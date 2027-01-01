/**
 * Clic por voz en Windows: busca los botones de la ventana activa con UI Automation (PowerShell,
 * sin módulos nativos) y hace clic en el centro del elegido. Pide confirmación si no es lo pedido.
 */
import { execFile } from 'node:child_process'
import { dialog } from 'electron'
import {
  elegirBoton,
  parsearCandidatos,
  parsearClic,
  requiereConfirmacion,
  type Candidato,
} from '../core/clic.js'
import { TA } from '../core/textosAsistente.js'
import { idiomaDeFrase } from '../core/idioma.js'
import type { Idioma } from '../core/textos.js'

const TOPE_CONFIRMA_MS = 20_000

const SCRIPT_BUSCAR = `
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
public static class LexaUia {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
"@
[void][LexaUia]::SetProcessDPIAware()
$h = [LexaUia]::GetForegroundWindow()
$raiz = [System.Windows.Automation.AutomationElement]::FromHandle($h)
$tipos = @('Button','Hyperlink','MenuItem','ListItem','TabItem','CheckBox','RadioButton')
$conds = @()
foreach ($t in $tipos) {
  $conds += New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::$t)
}
$cond = New-Object System.Windows.Automation.OrCondition([System.Windows.Automation.Condition[]]$conds)
$todos = $raiz.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)
$out = @()
foreach ($e in $todos) {
  if ($out.Count -ge 400) { break }
  $nombre = $e.Current.Name
  if (-not $nombre -or $e.Current.IsOffscreen) { continue }
  $r = $e.Current.BoundingRectangle
  if ($r.IsEmpty) { continue }
  $out += [pscustomobject]@{ n = $nombre; t = $e.Current.ControlType.ProgrammaticName; x = [int]($r.X + $r.Width / 2); y = [int]($r.Y + $r.Height / 2) }
}
@($out) | ConvertTo-Json -Compress
`

function ps(script: string, timeoutMs: number): Promise<string> {
  const codigo = Buffer.from(script, 'utf16le').toString('base64')
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', codigo],
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout) => (err ? reject(err) : resolve(String(stdout))),
    )
  })
}

/** Botones de la ventana activa (vacío si no hay UI Automation o no es Windows). */
export async function buscarBotonesActiva(): Promise<Candidato[]> {
  if (process.platform !== 'win32') return []
  try {
    return parsearCandidatos(await ps(SCRIPT_BUSCAR, 12_000))
  } catch {
    return []
  }
}

/** Mueve el cursor al punto y hace un clic izquierdo. Coordenadas ya validadas como números. */
export async function clicarEn(x: number, y: number): Promise<boolean> {
  if (process.platform !== 'win32') return false
  const px = Math.round(x)
  const py = Math.round(y)
  const script = `
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
public static class LexaRaton {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, UIntPtr e);
}
"@
[void][LexaRaton]::SetCursorPos(${px}, ${py})
[LexaRaton]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero)
[LexaRaton]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
`
  try {
    await ps(script, 8000)
    return true
  } catch {
    return false
  }
}

export type ClicDeps = {
  buscar: () => Promise<Candidato[]>
  clicar: (x: number, y: number) => Promise<boolean>
  /** Pregunta de sí o no. Sin respuesta a tiempo cuenta como no. */
  confirmar: (texto: string, idioma?: Idioma) => Promise<boolean>
  /** Por defecto, solo Windows. */
  enWindows?: boolean
}

export type ResultadoClic = { manejado: false } | { manejado: true; ok: boolean; mensaje: string }

/** Orden de clic: busca, elige, confirma si hace falta y hace clic. */
export async function intentarClicPorVoz(frase: string, deps: ClicDeps): Promise<ResultadoClic> {
  const objetivo = parsearClic(frase)
  if (!objetivo) return { manejado: false }
  const idioma = idiomaDeFrase(frase)
  const t = TA(idioma)
  const enWindows = deps.enWindows ?? process.platform === 'win32'
  if (!enWindows) return { manejado: true, ok: false, mensaje: t.CLIC_NO_SO }
  const candidatos = await deps.buscar()
  const elegido = elegirBoton(objetivo, candidatos)
  if (!elegido) return { manejado: true, ok: false, mensaje: t.CLIC_NO_ENCUENTRO(objetivo) }
  if (requiereConfirmacion(objetivo, elegido)) {
    const si = await deps.confirmar(t.CLIC_CONFIRMA(elegido.candidato.nombre), idioma)
    if (!si) return { manejado: true, ok: false, mensaje: t.CLIC_NO_PUDE }
  }
  const ok = await deps.clicar(elegido.candidato.x, elegido.candidato.y)
  return ok
    ? { manejado: true, ok: true, mensaje: t.CLIC_OK(elegido.candidato.nombre) }
    : { manejado: true, ok: false, mensaje: t.CLIC_NO_PUDE }
}

/** Confirmación con el cuadro de Windows; sin respuesta en 20 s cuenta como no. */
export async function confirmarClic(texto: string, idioma?: Idioma): Promise<boolean> {
  const t = TA(idioma)
  const cuadro = dialog.showMessageBox({
    type: 'question',
    message: texto,
    buttons: [t.CLIC_CONFIRMA_BTN, t.CLIC_CANCELA_BTN],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  })
  const tope = new Promise<false>((resolve) => setTimeout(() => resolve(false), TOPE_CONFIRMA_MS))
  const respuesta = await Promise.race([cuadro.then((r) => r.response === 0), tope])
  return respuesta === true
}

export function clicReales(): ClicDeps {
  return { buscar: buscarBotonesActiva, clicar: clicarEn, confirmar: confirmarClic }
}
