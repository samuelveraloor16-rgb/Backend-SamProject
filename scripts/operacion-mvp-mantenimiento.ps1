param([switch]$ForzarRenovacion)
$ErrorActionPreference = 'Stop'
$raiz = Split-Path $PSScriptRoot -Parent
Set-Location $raiz
$privado = Join-Path $raiz '.expo-go-sandbox-b679e217/private'
New-Item -ItemType Directory -Path $privado -Force | Out-Null
$log = Join-Path $privado 'operacion-tls-mantenimiento.log'
$leafDir = Join-Path $raiz '.expo-go-sandbox-b679e217/private/caddy/v2.11.9/data/certificates/local/localhost'
$crt = Join-Path $leafDir 'localhost.crt'
$key = Join-Path $leafDir 'localhost.key'
$json = Join-Path $leafDir 'localhost.json'
$servicio = Join-Path $PSScriptRoot 'operacion-mvp-servicio.ps1'

function Registrar([string]$mensaje) {
  $linea = '{0}Z {1}' -f (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss'), $mensaje
  Add-Content -Path $log -Value $linea -Encoding UTF8
}

function LeerCertificado {
  $salida = & node scripts/operacion-mvp-tls.cjs 2>$null
  if ($LASTEXITCODE -ne 0) { return $null }
  try { return ($salida | ConvertFrom-Json) } catch { return $null }
}

function RestanteHoras($info) {
  if ($null -eq $info -or -not $info.validoHasta) { return $null }
  try {
    $texto = ([string]$info.validoHasta) -replace '\s+', ' '
    $hasta = [DateTimeOffset]::ParseExact(
      $texto,
      'MMM d HH:mm:ss yyyy GMT',
      [Globalization.CultureInfo]::GetCultureInfo('en-US'),
      [Globalization.DateTimeStyles]::AssumeUniversal
    ).UtcDateTime
    return ($hasta - (Get-Date).ToUniversalTime()).TotalHours
  } catch { return $null }
}

function EjecutarServicio([bool]$renovar) {
  $marca = (Get-Date).ToUniversalTime().ToString('yyyyMMddTHHmmssfffZ')
  $salida = Join-Path $privado ("operacion-mantenimiento-servicio-" + $marca + ".out.log")
  $error = Join-Path $privado ("operacion-mantenimiento-servicio-" + $marca + ".err.log")
  $argumentos = '-NoProfile -ExecutionPolicy Bypass -File "' + $servicio + '"'
  if ($renovar) { $argumentos += ' -Renovar' }
  $p = Start-Process -FilePath 'powershell.exe' -ArgumentList $argumentos -WorkingDirectory $raiz -WindowStyle Hidden -PassThru -RedirectStandardOutput $salida -RedirectStandardError $error
  $limite = (Get-Date).AddSeconds(60)
  while (-not $p.HasExited -and (Get-Date) -lt $limite) { Start-Sleep -Seconds 1 }
  if (-not $p.HasExited) {
    try { Stop-Process -Id $p.Id -Force } catch { }
    Registrar ("SERVICIO_HIJO_TIMEOUT pid=" + $p.Id)
    return 124
  }
  $p.Refresh()
  if ($null -eq $p.ExitCode) { return 0 }
  return $p.ExitCode
}

function EsperarServicio([int]$segundos = 15) {
  $limite = (Get-Date).AddSeconds($segundos)
  while ((Get-Date) -lt $limite) {
    $listener = Get-NetTCPConnection -State Listen -LocalPort 8443 -ErrorAction SilentlyContinue
    if ($null -ne $listener) { return $true }
    Start-Sleep -Seconds 1
  }
  return $false
}

$info = LeerCertificado
$restante = RestanteHoras $info
if (-not $ForzarRenovacion -and $null -ne $restante -and $restante -gt 4) {
  Registrar ("SIN_CAMBIO restanteHoras={0:N2} validoHasta={1}" -f $restante, $info.validoHasta)
  Write-Output ("SIN_CAMBIO restanteHoras={0:N2}" -f $restante)
  exit 0
}

$sello = (Get-Date).ToUniversalTime().ToString('yyyyMMddTHHmmssZ')
$backup = Join-Path $privado ("operacion-tls-backup-" + $sello)
$tieneBackup = $false
try {
  New-Item -ItemType Directory -Path $backup -Force | Out-Null
  if (Test-Path $crt) { Copy-Item $crt (Join-Path $backup 'localhost.crt') -Force }
  if (Test-Path $key) { Copy-Item $key (Join-Path $backup 'localhost.key') -Force }
  if (Test-Path $json) { Copy-Item $json (Join-Path $backup 'localhost.json') -Force }
  $tieneBackup = (Test-Path (Join-Path $backup 'localhost.crt')) -and (Test-Path (Join-Path $backup 'localhost.key'))
  if ($tieneBackup) { Registrar ("BACKUP_OK " + $backup) } else { Registrar 'BACKUP_INCOMPLETO' }
} catch {
  Registrar ("BACKUP_FALLO " + $_.Exception.Message)
}

$horasTexto = if ($null -eq $restante) { 'NA' } else { '{0:N2}' -f $restante }
Registrar ("RENOVACION_INICIO restanteHoras={0} forzada={1}" -f $horasTexto, [bool]$ForzarRenovacion)

$renovacionOk = $false
try {
  $codigo = EjecutarServicio $true
  if ($codigo -ne 0) { throw ("SERVICIO_RENOVACION_FALLO exit=" + $codigo) }
  if (-not (EsperarServicio 15)) { throw 'SERVICIO_NO_ESCUCHA_TRAS_RENOVACION' }
  $renovacionOk = $true
} catch {
  Registrar ("RENOVACION_FALLO " + $_.Exception.Message)
}

if ($renovacionOk) {
  $despues = LeerCertificado
  if ($null -eq $despues) {
    Registrar 'RENOVACION_TLS_NO_VALIDO'
    $renovacionOk = $false
  } else {
    Registrar ("RENOVACION_OK validoHasta={0}" -f $despues.validoHasta)
    if ($null -ne $info -and $despues.validoHasta -eq $info.validoHasta) {
      Registrar 'RENOVACION_SIN_CAMBIO_DE_LEAF'
    }
    Write-Output ("RENOVACION_OK validoHasta=" + $despues.validoHasta)
    exit 0
  }
}

Registrar 'RENOVACION_FALLIDA_INTENTANDO_RESTAURAR'
if ($tieneBackup) {
  try {
    Copy-Item (Join-Path $backup 'localhost.crt') $crt -Force
    Copy-Item (Join-Path $backup 'localhost.key') $key -Force
    if (Test-Path (Join-Path $backup 'localhost.json')) { Copy-Item (Join-Path $backup 'localhost.json') $json -Force }
    Registrar 'LEAF_ANTERIOR_RESTAURADO'
  } catch {
    Registrar ("RESTAURACION_FALLO " + $_.Exception.Message)
  }
} else {
  Registrar 'SIN_BACKUP_PARA_RESTAURAR'
}

try {
  $codigo = EjecutarServicio $false
  if ($codigo -ne 0) { throw ("SERVICIO_RESTAURACION_FALLO exit=" + $codigo) }
  if (-not (EsperarServicio 15)) { throw 'SERVICIO_NO_ESCUCHA_TRAS_RESTAURACION' }
  $final = LeerCertificado
  if ($null -eq $final) { throw 'SERVICIO_SIN_TLS_VALIDO' }
  Registrar ("SERVICIO_RESTABLECIDO validoHasta={0}" -f $final.validoHasta)
  Write-Output ("SERVICIO_RESTABLECIDO validoHasta=" + $final.validoHasta)
  exit 1
} catch {
  Registrar ("SERVICIO_NO_RESTABLECIDO " + $_.Exception.Message)
  Write-Output 'SERVICIO_NO_RESTABLECIDO'
  exit 2
}
