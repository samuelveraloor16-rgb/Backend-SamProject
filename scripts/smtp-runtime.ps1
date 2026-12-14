[CmdletBinding()]
param([ValidateSet('Preflight','Instalar','Configurar','Conectar','Aplicar')][string]$Accion='Preflight')
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop';$VerbosePreference='SilentlyContinue';$DebugPreference='SilentlyContinue'
$store=$null;$secrets=@();$data=$null;$json=$null;$plain=$null;$cipher=$null;$vars=$null
try {
    . (Join-Path $PSScriptRoot 'smtp-runtime-store.ps1')
    Assert-SmtpConsole
    # No crear custodia ni desplegar si el supervisor real esta ausente/obsoleto.
    Invoke-SmtpHelper 'preflight' '{}'
    $store=[SamSmtpStore]::new($false)
    if($Accion -eq 'Preflight'){Write-Output 'PREFLIGHT_OWNER_RUNTIME_GROQ_OFF_OK';return}
    if($Accion -eq 'Instalar'){
        $node=(Get-Command node.exe -CommandType Application).Source
        & $node (Join-Path $PSScriptRoot 'smtp-runtime-instalar.cjs')
        if($LASTEXITCODE -ne 0){throw 'SMTP_INSTALL_DENIED'}
        Write-Output 'CODIGO_SMTP_INSTALADO_SIN_REINICIO';return
    }
    Invoke-SmtpHelper 'estado' '{}'
    if($Accion -eq 'Configurar'){
        if($store.Exists){
            $confirm=Read-Host 'Ya existe SMTP. Escriba SUSTITUIR para reemplazarlo (oculto)' -AsSecureString;$secrets+=,$confirm
            if((Convert-SmtpTemporary $confirm) -cne 'SUSTITUIR'){throw 'SMTP_REPLACE_DENIED'}
        }
        $base=Read-Host 'Base reset del manifest Expo Go actual exp://HOST:8081/--/reset (oculta)' -AsSecureString;$secrets+=,$base
        $frontend=Convert-SmtpTemporary $base
        Assert-SmtpMetro $frontend
        Invoke-SmtpHelper 'manifest' (ConvertTo-Json -Compress -InputObject @{frontend=$frontend})
        $login=Read-Host 'Login SMTP Brevo (oculto)' -AsSecureString;$secrets+=,$login
        $clave=Read-Host 'Clave SMTP Brevo, no API key ni password Gmail (oculta)' -AsSecureString;$secrets+=,$clave
        $from=Read-Host 'FROM verificado en Brevo (oculto)' -AsSecureString;$secrets+=,$from
        $data=@{login=(Convert-SmtpTemporary $login);clave=(Convert-SmtpTemporary $clave);from=(Convert-SmtpTemporary $from);frontend=$frontend}
        $json=ConvertTo-Json -Compress -InputObject $data
        Invoke-SmtpHelper 'validar' $json
        # Autorizacion actual: conectar TLS/AUTH sin enviar mensaje.
        Invoke-SmtpHelper 'conectar' $json
        $plain=[Text.Encoding]::UTF8.GetBytes($json)
        $cipher=[Security.Cryptography.ProtectedData]::Protect($plain,[Text.Encoding]::UTF8.GetBytes('samproject-smtp-rf03-v1'),[Security.Cryptography.DataProtectionScope]::CurrentUser)
        $store.Dispose();$store=[SamSmtpStore]::new($true);$store.Write($cipher)
        Write-Output 'SMTP_GUARDADO_DPAPI_CURRENTUSER_TLS_AUTH_OK_SIN_ENVIO';return
    }
    $vars=Read-SmtpRuntimeVariables
    if($null -eq $vars){throw 'SMTP_NOT_CONFIGURED'}
    Assert-SmtpMetro $vars['FRONTEND_URL']
    Invoke-SmtpHelper 'manifest' (ConvertTo-Json -Compress -InputObject @{frontend=$vars['FRONTEND_URL']})
    $data=@{login=$vars['SMTP_USER'];clave=$vars['SMTP_PASS'];from=$vars['SMTP_FROM'];frontend=$vars['FRONTEND_URL']}
    $json=ConvertTo-Json -Compress -InputObject $data
    if($Accion -eq 'Conectar'){Invoke-SmtpHelper 'conectar' $json;Write-Output 'TLS_AUTH_OK_SIN_ENVIO';return}
    # Aplicar NO arranca supervisor, PG ni otro backend: solo restart-worker existente.
    Invoke-SmtpHelper 'reiniciar' '{}'
    Write-Output 'WORKER_REINICIADO_MISMA_GENERACION_RF03_ON_RF21_OFF_GROQ_OFF_SIN_ENVIO'
} catch {
    Write-Output 'SMTP_DETENIDO: requisito de seguridad/runtime/manifest/configuracion no acreditado. No hay exito ni entrega acreditados. No reintentar arrancando otro Backend.'
    exit 1
} finally {
    if($store){$store.Dispose()};foreach($s in $secrets){if($s){$s.Dispose()}}
    if($plain){[Array]::Clear($plain,0,$plain.Length)};if($cipher){[Array]::Clear($cipher,0,$cipher.Length)}
    if($null -ne $data -and $data -is [Collections.IDictionary]){$data.Clear()};if($null -ne $vars){$vars.Clear()}
    $json=$null;$data=$null;$vars=$null;$frontend=$null;$plain=$null;$cipher=$null
}
