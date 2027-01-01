# CI Windows: instalar NSIS en silencio, smoke del exe, desinstalar, verificar limpio.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $root

$setup = Get-ChildItem -Path (Join-Path $root 'release') -Filter 'LexaWin-Setup.exe' |
  Sort-Object LastWriteTime -Descending |
  Select-Object -First 1
if (-not $setup) { throw 'No se encontró LexaWin-Setup.exe en release/' }
Write-Host "Setup: $($setup.FullName)"

$logDir = Join-Path $root 'test-results'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$ciLog = Join-Path $logDir 'ci-install-smoke.log'
function Log([string]$m) {
  $line = "$(Get-Date -Format o)  $m"
  Add-Content -Path $ciLog -Value $line
  Write-Host $m
}

Log '=== install /S ==='
$p = Start-Process -FilePath $setup.FullName -ArgumentList '/S' -Wait -PassThru
if ($p.ExitCode -ne 0) { throw "Instalador falló con código $($p.ExitCode)" }

# Per-user NSIS: %LOCALAPPDATA%\Programs\<productName>\
$candidates = @(
  (Join-Path $env:LOCALAPPDATA 'Programs\Lexa Win\LexaWin.exe'),
  (Join-Path $env:LOCALAPPDATA 'Programs\LexaWin\LexaWin.exe'),
  (Join-Path $env:LOCALAPPDATA 'Programs\Lexa Win\Lexa Win.exe')
)
$exe = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $exe) {
  Log 'Buscando LexaWin.exe bajo LocalAppData\Programs...'
  $found = Get-ChildItem -Path (Join-Path $env:LOCALAPPDATA 'Programs') -Recurse -Filter 'LexaWin.exe' -ErrorAction SilentlyContinue |
    Select-Object -First 1
  if ($found) { $exe = $found.FullName }
}
if (-not $exe) { throw 'Exe instalado no encontrado' }
Log "Exe: $exe"

Log '=== smoke ==='
$env:LEXA_SMOKE = '1'
$smoke = Start-Process -FilePath $exe -ArgumentList '--smoke' -Wait -PassThru
# Algunos runners reportan null ExitCode; aceptar 0 o null tras proceso terminado
if ($null -ne $smoke.ExitCode -and $smoke.ExitCode -ne 0) {
  throw "Smoke falló con código $($smoke.ExitCode)"
}
Log 'Smoke OK'

$userLog = Join-Path $env:APPDATA 'LexaWin\log.txt'
if (Test-Path $userLog) {
  Copy-Item $userLog (Join-Path $logDir 'LexaWin-log.txt') -Force
  Log "Copiado log de usuario → test-results/LexaWin-log.txt"
} else {
  Log 'AVISO: no había %APPDATA%\LexaWin\log.txt tras smoke'
}

# Uninstaller: mismo directorio que el exe
$uninst = Join-Path (Split-Path $exe -Parent) 'Uninstall Lexa Win.exe'
if (-not (Test-Path $uninst)) {
  $alt = Get-ChildItem -Path (Split-Path $exe -Parent) -Filter 'Uninstall*.exe' -ErrorAction SilentlyContinue |
    Select-Object -First 1
  if ($alt) { $uninst = $alt.FullName }
}
if (-not (Test-Path $uninst)) { throw "Desinstalador no encontrado junto a $exe" }

Log "=== uninstall /S --delete-app-data ==="
$u = Start-Process -FilePath $uninst -ArgumentList '/S','--delete-app-data' -Wait -PassThru
if ($null -ne $u.ExitCode -and $u.ExitCode -ne 0) {
  throw "Desinstalador falló con código $($u.ExitCode)"
}

Start-Sleep -Seconds 2
if (Test-Path $exe) { throw "Exe sigue existiendo tras desinstalar: $exe" }
$installDir = Split-Path $exe -Parent
if ((Test-Path $installDir) -and (Get-ChildItem $installDir -Force -ErrorAction SilentlyContinue | Measure-Object).Count -gt 0) {
  Log "AVISO: carpeta de instalación no vacía: $installDir"
} else {
  Log 'Carpeta de instalación limpia (o eliminada)'
}
$dataDir = Join-Path $env:APPDATA 'LexaWin'
if (Test-Path $dataDir) {
  throw "Quedó %APPDATA%\LexaWin tras --delete-app-data"
}
Log 'Datos de usuario borrados'
Log '=== OK ==='
exit 0
