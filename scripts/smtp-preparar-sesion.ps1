# Preparacion local solamente. No parametros con secretos, archivos, env ni arranque Backend.
[CmdletBinding()]
param()
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$DebugPreference = 'SilentlyContinue'
$VerbosePreference = 'SilentlyContinue'
$InformationPreference = 'SilentlyContinue'

function Convertir-Temporal([Security.SecureString]$Valor) {
    $ptr = [IntPtr]::Zero
    try {
        $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Valor)
        return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
    } finally {
        if ($ptr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
    }
}

$login = $null; $clave = $null; $remitente = $null
$datos = $null; $json = $null; $proceso = $null; $inicio = $null
try {
    # El usuario debe usar una consola local de confianza, sin transcripcion/trace/grabacion.
    # No podemos certificar ausencia de monitorizacion externa desde este script.
    foreach ($base in @('HKCU:\Software\Policies\Microsoft\Windows\PowerShell', 'HKLM:\Software\Policies\Microsoft\Windows\PowerShell',
        'HKLM:\Software\WOW6432Node\Policies\Microsoft\Windows\PowerShell')) {
        foreach ($politica in @(@('Transcription', 'EnableTranscripting'), @('ScriptBlockLogging', 'EnableScriptBlockLogging'), @('ModuleLogging', 'EnableModuleLogging'))) {
            $ruta = Join-Path $base $politica[0]
            if (Test-Path -LiteralPath $ruta) {
                $estado = Get-ItemProperty -LiteralPath $ruta -Name $politica[1] -ErrorAction Stop
                if ($null -ne $estado -and $estado.($politica[1]) -eq 1) { throw 'CONSOLA_CON_REGISTRO_HABILITADO' }
            }
        }
    }
    $node = (Get-Command node.exe -CommandType Application -ErrorAction Stop).Source
    $helper = Join-Path $PSScriptRoot 'smtp-preparar-sesion.cjs'
    if (-not (Test-Path -LiteralPath $helper -PathType Leaf)) { throw 'PREPARACION_NO_DISPONIBLE' }
    $login = Read-Host 'Login SMTP Brevo (oculto)' -AsSecureString
    $clave = Read-Host 'Clave SMTP Brevo, no API key (oculta)' -AsSecureString
    $remitente = Read-Host 'FROM autorizado en Brevo (oculto)' -AsSecureString
    $datos = @{ login = (Convertir-Temporal $login); clave = (Convertir-Temporal $clave); from = (Convertir-Temporal $remitente) }
    $json = ConvertTo-Json -InputObject $datos -Compress
    if ($json.Length -gt 16384) { throw 'ENTRADA_INVALIDA' }

    $inicio = New-Object Diagnostics.ProcessStartInfo
    $inicio.FileName = $node
    $inicio.Arguments = '"' + $helper + '"'
    $inicio.WorkingDirectory = Split-Path -Parent $PSScriptRoot
    $inicio.UseShellExecute = $false
    $inicio.CreateNoWindow = $true
    $inicio.RedirectStandardInput = $true
    $inicio.RedirectStandardOutput = $true
    $inicio.RedirectStandardError = $true
    $inicio.EnvironmentVariables.Clear()
    foreach ($nombre in @('SystemRoot', 'WINDIR', 'COMSPEC', 'PATH')) {
        $valor = [Environment]::GetEnvironmentVariable($nombre, 'Process')
        if ($null -ne $valor) { $inicio.EnvironmentVariables[$nombre] = $valor }
    }
    $proceso = New-Object Diagnostics.Process
    $proceso.StartInfo = $inicio
    if (-not $proceso.Start()) { throw 'VALIDACION_NO_DISPONIBLE' }
    # JSON solo en RAM y pipe stdin privado; nunca argv, env, stdout o disco.
    $proceso.StandardInput.Write($json)
    $proceso.StandardInput.Close()
    $json = $null
    $datos.Clear(); $datos = $null
    $salida = $proceso.StandardOutput.ReadToEnd()
    $errorDescartado = $proceso.StandardError.ReadToEnd()
    $proceso.WaitForExit()
    if ($proceso.ExitCode -ne 0 -or $salida -cne 'SMTP_PREPARACION_VALIDA_OFF') { throw 'ENTRADA_O_VALIDACION_INVALIDA' }
    Write-Output 'Configuracion local valida: Brevo 587 STARTTLS obligatorio. RF03/RF21 OFF.'
    Write-Output 'Datos descartados. Backend actual NO configurado ni reiniciado; no se envio correo.'
} catch {
    # Nunca reenviar $_, argumentos, stderr o excepciones potencialmente sensibles.
    Write-Output 'No se pudo validar la preparacion. No se activo ni envio correo. Revisa los campos localmente.'
    exit 1
} finally {
    foreach ($secreto in @($login, $clave, $remitente)) { if ($null -ne $secreto) { $secreto.Dispose() } }
    if ($null -ne $datos) { $datos.Clear() }
    if ($null -ne $proceso) { $proceso.Dispose() }
    $datos = $null; $json = $null; $salida = $null; $errorDescartado = $null
    $login = $null; $clave = $null; $remitente = $null
    # Strings administrados no se pueden borrar de forma garantizada; cerrar esta consola al terminar.
}
