param([switch]$Renovar)
$ErrorActionPreference = 'Stop'
$raiz = Split-Path $PSScriptRoot -Parent
Set-Location $raiz
$main = Join-Path $raiz '.artifacts/operacion-mvp-dist/operacion-mvp/main.js'
$listeners = @(Get-NetTCPConnection -State Listen -LocalPort 8443 -ErrorAction SilentlyContinue)
foreach ($listener in $listeners) {
  $proceso = Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
  if ($listener.LocalAddress -ne '127.0.0.1' -or $proceso.Name -ne 'node.exe' -or
      $proceso.CommandLine -notmatch 'operacion-mvp[\\/]main\.js' -or
      ($proceso.CommandLine -notmatch [regex]::Escape($raiz) -and $proceso.CommandLine -notmatch '\s["'']?\.artifacts[\\/]operacion-mvp-dist[\\/]operacion-mvp[\\/]main\.js["'']?\s*$')) {
    throw 'LISTENER_NO_IDENTIFICADO_NO_SE_DETIENE'
  }
  Stop-Process -Id $proceso.ProcessId
  Wait-Process -Id $proceso.ProcessId -Timeout 10 -ErrorAction SilentlyContinue
}
$privado = Join-Path $raiz '.expo-go-sandbox-b679e217/private'
if ($Renovar) {
  $caddy = Join-Path $raiz '.expo-go-sandbox-b679e217/tools/caddy/v2.11.9/caddy.exe'
  if (-not (Test-Path $caddy)) { throw 'CADDY_EXISTENTE_NO_ENCONTRADO' }
  # Caddy administra emisión/renovación con su CA existente. No instala confianza.
  $antes = $null
  $salidaAntes = & node scripts/operacion-mvp-tls.cjs 2>$null
  if ($LASTEXITCODE -eq 0) { try { $antes = $salidaAntes | ConvertFrom-Json } catch { $antes = $null } }
  $p = Start-Process -FilePath $caddy -ArgumentList 'run --config scripts/Caddyfile.operacion-renovar --adapter caddyfile' -WorkingDirectory $raiz -PassThru -WindowStyle Hidden -RedirectStandardOutput (Join-Path $privado 'operacion-caddy.out.log') -RedirectStandardError (Join-Path $privado 'operacion-caddy.err.log')
  try {
    # Espera acotada: el leaf cambió o ya es válido; no se fuerza/borra material.
    $limite = (Get-Date).AddSeconds(30)
    $cambio = $false
    while ((Get-Date) -lt $limite) {
      Start-Sleep -Seconds 1
      $salida = & node scripts/operacion-mvp-tls.cjs 2>$null
      if ($LASTEXITCODE -eq 0) {
        try {
          $actual = $salida | ConvertFrom-Json
          if ($null -eq $antes -or $actual.validoHasta -ne $antes.validoHasta) { $cambio = $true; break }
        } catch { }
      }
      if ($p.HasExited) { break }
    }
    if ($p.HasExited -and -not $cambio) { throw 'RENOVADOR_NO_ACTIVO' }
  }
  finally { if (-not $p.HasExited) { Stop-Process -Id $p.Id; Wait-Process -Id $p.Id -Timeout 10 -ErrorAction SilentlyContinue } }
}
# Valida SAN/vigencia ANTES de iniciar; el servicio también lo exige.
node scripts/operacion-mvp-tls.cjs
if ($LASTEXITCODE -ne 0) { throw 'TLS_NO_VALIDO_SERVICIO_NO_INICIADO' }
$node = (Get-Command node).Source
$nuevo = Start-Process -FilePath $node -ArgumentList ('"' + $main + '"') -WorkingDirectory $raiz -PassThru -WindowStyle Hidden -RedirectStandardOutput (Join-Path $privado 'operacion-servicio.out.log') -RedirectStandardError (Join-Path $privado 'operacion-servicio.err.log')
Write-Output "ADMINISTRACION_PID=$($nuevo.Id); HTTPS localhost:8443; verificar HTTPS con CA explicita."
