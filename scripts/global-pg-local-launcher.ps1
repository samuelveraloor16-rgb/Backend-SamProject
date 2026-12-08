param(
  [Parameter(Mandatory=$true)][ValidateSet('preflight','create','schema','exercise','verify')][string]$Phase,
  [Parameter(Mandatory=$true)][string]$ConfigPath
)
# FUTURO, NO ejecutado hoy. Passwords por terminal segura, nunca argv/env/archivo.
$ErrorActionPreference = 'Stop'
# B1-a parcial: no preguntar credenciales ni crear procesos con el contrato
# persistente anterior. Requiere autorización independiente B1-b y nuevo delta.
[Console]::Error.WriteLine('{"status":"STOP_AUTH_B1_PERSISTENCE_INCOMPATIBLE"}')
exit 1
$values = @{creatorPassword=''; ownerPassword=''; appPassword=''; verifierPassword=''}
$required = switch ($Phase) {
  'preflight' { @('creatorPassword') }
  'create' { @('creatorPassword') }
  'schema' { @('ownerPassword') }
  'exercise' { @('ownerPassword','appPassword','verifierPassword') }
  'verify' { @('verifierPassword') }
}
$process = $null
$failed = $false
try {
  foreach ($key in $required) {
    $secret = Read-Host "Credencial privada aprobada ($key)" -AsSecureString
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
    try { $values[$key] = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer); $secret.Dispose() }
  }
  $info = [Diagnostics.ProcessStartInfo]::new()
  $info.FileName = (Get-Command node -CommandType Application).Source
  $info.UseShellExecute = $false
  $info.RedirectStandardInput = $true
  $info.RedirectStandardOutput = $true
  $info.RedirectStandardError = $true
  $info.CreateNoWindow = $true
  # Windows PowerShell 5.1 no tiene ArgumentList; quote sin expandir metacaracteres.
  if ($ConfigPath.Contains('"') -or -not [IO.Path]::IsPathRooted($ConfigPath)) { throw 'Config no autorizada' }
  $script = Join-Path $PSScriptRoot 'global-pg-local-runner.cjs'
  $info.Arguments = '"' + $script + '" ' + $Phase + ' --config "' + $ConfigPath + '"'
  $saved = @{}
  foreach ($name in @('SystemRoot','WINDIR','TEMP','TMP','PATH','PATHEXT','COMSPEC','LOCALAPPDATA','APPDATA','USERPROFILE')) {
    if ($info.EnvironmentVariables.ContainsKey($name)) { $saved[$name] = $info.EnvironmentVariables[$name] }
  }
  $info.EnvironmentVariables.Clear()
  foreach ($name in $saved.Keys) { $info.EnvironmentVariables[$name] = $saved[$name] }
  $process = [Diagnostics.Process]::new(); $process.StartInfo = $info
  if (-not $process.Start()) { throw 'Inicio bloqueado' }
  $stdout = $process.StandardOutput.ReadToEndAsync(); $stderr = $process.StandardError.ReadToEndAsync()
  $process.StandardInput.Write(($values | ConvertTo-Json -Compress)); $process.StandardInput.Close()
  $process.WaitForExit()
  # Solo envelopes sanitizados del launcher Node; errores internos jamas se imprimen.
  $output = $stdout.Result; $errorOutput = $stderr.Result
  if ($output.Length -gt 4096 -or $errorOutput.Length -gt 4096) { throw 'Salida bloqueada' }
  if ($process.ExitCode -ne 0) { throw 'STOP_PG_LOCAL_RUNNER; conservar evidencia sin retry' }
  $parsed = $output | ConvertFrom-Json
  if ($parsed.status -ne 'PHASE_OBSERVED_RETAIN_DATABASE' -or $parsed.phase -ne $Phase -or $parsed.receiptSha256 -notmatch '^[a-f0-9]{64}$') { throw 'Salida bloqueada' }
  @{status=$parsed.status;phase=$parsed.phase;receiptSha256=$parsed.receiptSha256} | ConvertTo-Json -Compress
} catch {
  $failed = $true # No imprimir $_: puede contener diagnosticos de dependencias.
} finally {
  foreach ($key in @('creatorPassword','ownerPassword','appPassword','verifierPassword')) { $values[$key] = '' }
  if ($process) {
    # Solo el handle del CLI creado arriba, nunca nombre/PID externo ni PostgreSQL.
    try { if (-not $process.HasExited) { $process.Kill(); $process.WaitForExit() } } catch { $failed = $true } finally { $process.Dispose() }
  }
}
if ($failed) { [Console]::Error.WriteLine('{"status":"STOP_PG_LOCAL_LAUNCHER"}'); exit 1 }
