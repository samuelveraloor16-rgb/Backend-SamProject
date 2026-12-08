param([switch]$SoloPreflight)
# Ejecutar UNICAMENTE en PowerShell externo local, sin transcript/debug/captura.
# Autorizacion del usuario 2026-12-07: solo primer ensayo Free SINTETICO.
# NO recibe secretos por argumentos, NO lee .env ni claves heredadas de OpenCode.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$node = (Get-Command node -CommandType Application -ErrorAction Stop).Source
$config = @{
  AI_PROVIDER='groq'; AI_BASE_URL='https://api.groq.com/openai/v1'; AI_MODEL='openai/gpt-oss-20b'
  AI_FREE_ACCOUNT_APPROVED='true'; AI_PRIVACY_APPROVED='true'; AI_NOTICE_ACCEPTED='true'; AI_RATE_LIMITS_APPROVED='true'
  AI_FREE_DAILY_QUERIES='10'; AI_USER_DAILY_TOKENS='20000'; AI_GLOBAL_DAILY_TOKENS='150000'
  AI_MAX_INPUT_TOKENS='2150'; AI_MAX_OUTPUT_TOKENS='500'; AI_MAX_ROUNDTRIPS='2'; AI_TIMEOUT_MS='15000'
  AI_GROQ_RPM='30'; AI_GROQ_RPD='1000'; AI_GROQ_TPM='8000'; AI_GROQ_TPD='200000'; AI_GROQ_MAX_CONCURRENCY='1'
}
# Cuenta/ZDR/modelo/limites comunicados por usuario, NO capturas vistas por agente.
# Dos llamadas (tools + final schema) <= maximo autorizado3; reserva SIEMPRE7950.
# Gates aqui solo corresponden al aviso sintético aceptado, NO aviso público.
$flags = 'scripts/asistente-groq-smoke.cjs --build-dir .artifacts/groq-tokenizer/src --autorizar-ensayo-sintetico-groq --confirmar-egreso-groq --solo-sinteticos --free-privacidad-limites-aprobados'
function New-NodeInfo([string]$arguments) {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $node; $psi.Arguments = $arguments; $psi.WorkingDirectory = $root
  $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
  $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
  $psi.EnvironmentVariables.Clear()
  # Solo variables OS necesarias; no inspeccionar ni copiar claves/AI/PG/Node flags.
  foreach ($name in @('SystemRoot','WINDIR','PATH','TEMP','TMP','USERPROFILE','LOCALAPPDATA','APPDATA')) {
    $value = [Environment]::GetEnvironmentVariable($name, 'Process')
    if ($null -ne $value) { $psi.EnvironmentVariables[$name] = $value }
  }
  return $psi
}
function Invoke-LocalChild($psi) {
  $p = New-Object System.Diagnostics.Process
  try {
    $p.StartInfo = $psi
    if (-not $p.Start()) { throw 'CHILD_NO_INICIADO' }
    $out = $p.StandardOutput.ReadToEndAsync(); $err = $p.StandardError.ReadToEndAsync()
    $p.WaitForExit()
    # No reenviar stdout/stderr ni errores arbitrarios. CLI guarda whitelist JSON.
    $null = $out.GetAwaiter().GetResult(); $null = $err.GetAwaiter().GetResult()
    return $p.ExitCode
  } finally { $p.Dispose() }
}
$secret = $null; $ptr = [IntPtr]::Zero; $psi = $null; $p = $null
try {
  if (-not $SoloPreflight -and (Test-Path -LiteralPath (Join-Path $root '.artifacts/groq-ensayo/ultimo-resultado.json'))) {
    throw 'PRIMER_ENSAYO_YA_REGISTRADO_NO_REPETIR'
  }
  $build = New-NodeInfo 'node_modules/typescript/bin/tsc --incremental false --outDir .artifacts/groq-tokenizer'
  if ((Invoke-LocalChild $build) -ne 0) { throw 'BUILD_AISLADO_FALLIDO' }
  $pre = New-NodeInfo ($flags + ' --preflight-local')
  foreach ($name in $config.Keys) { $pre.EnvironmentVariables[$name] = $config[$name] }
  $pre.EnvironmentVariables['AI_API_KEY'] = 'PREFLIGHT_LOCAL_SIN_CREDENCIAL'
  if ((Invoke-LocalChild $pre) -ne 0) { throw 'PREFLIGHT_BLOQUEADO_VER_INFORME_NO_REINTENTAR' }
  Write-Host 'PREFLIGHT_LOCAL_OK. Reserva7950; TPM8000; concurrencia1; produccionOFF.'
  if (-not $SoloPreflight) {
    Write-Host 'Solo Free sintetico autorizado. Dos llamadas maximo/15s; sin retries.'
    Write-Host 'Clave solo en prompt local no-eco. No usar transcript, debug, grabacion ni captura.'
    $psi = New-NodeInfo $flags
    foreach ($name in $config.Keys) { $psi.EnvironmentVariables[$name] = $config[$name] }
    $secret = Read-Host 'Clave Groq (solo child-env; no chat)' -AsSecureString
    if ($secret.Length -eq 0) { throw 'CLAVE_LOCAL_VACIA' }
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
    $psi.EnvironmentVariables['AI_API_KEY'] = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
    $p = New-Object System.Diagnostics.Process
    $p.StartInfo = $psi
    if (-not $p.Start()) { throw 'CHILD_NO_INICIADO' }
    # Copia ya heredada por child: borrar inmediatamente la copia del ProcessStartInfo.
    $psi.EnvironmentVariables.Remove('AI_API_KEY')
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr); $ptr = [IntPtr]::Zero
    $secret.Dispose(); $secret = $null
    $out = $p.StandardOutput.ReadToEndAsync(); $err = $p.StandardError.ReadToEndAsync()
    $p.WaitForExit()
    $null = $out.GetAwaiter().GetResult(); $null = $err.GetAwaiter().GetResult()
    if ($p.ExitCode -ne 0) { throw 'ENSAYO_NO_CONFIRMADO_VER_INFORME_NO_REINTENTAR' }
    Write-Host 'ENSAYO_CONFIRMADO. Produccion sigue OFF.'
    Write-Host 'Informe: Backend-SamProject/.artifacts/groq-ensayo/ultimo-resultado.json'
  }
} catch {
  # No imprimir excepciones/stack/entorno/cuerpos arbitrarios.
  Write-Host 'OPERACION_BLOQUEADA_O_NO_CONFIRMADA. No repetir ni borrar ledger/marcador.'
  Write-Host 'Revisar solo JSON whitelist en Backend-SamProject/.artifacts/groq-ensayo/.'
  exit 1
} finally {
  if ($null -ne $psi) { $psi.EnvironmentVariables.Remove('AI_API_KEY') }
  if ($ptr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
  if ($null -ne $secret) { $secret.Dispose() }
  if ($null -ne $p) { $p.Dispose() }
  # Scope Process padre NUNCA modificado: valores originales (incluida key) intactos.
  # BSTR se limpia; strings administradas/copias SO no tienen borrado fisico garantizado.
}
