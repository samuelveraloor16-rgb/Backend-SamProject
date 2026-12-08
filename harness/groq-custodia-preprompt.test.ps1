# Regresiones exclusivas PS5.1, solo ficticios. No admite parametros/rutas de operador.
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$sourcePath=Join-Path $PSScriptRoot '..\scripts\groq-custodia.ps1'
$source=[IO.File]::ReadAllText($sourcePath)
$tokens=$null;$errors=$null
$null=[Management.Automation.Language.Parser]::ParseInput($source,[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'SYNTAX_FAILED'}
$base=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Temp\opencode'
$root=Join-Path $base ('groq-preprompt-test-'+[Guid]::NewGuid().ToString('N'))
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
$acl=[Security.AccessControl.DirectorySecurity]::new();$acl.SetOwner($sid);$acl.SetAccessRuleProtection($true,$false)
$acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow'))
$null=[IO.DirectoryInfo]::new($root).Create($acl)
$count=0
function Assert([bool]$ok){if(-not $ok){throw 'ASSERT_FAILED'};$script:count++}
function Run([string]$body){
  $runner=Join-Path $root 'runner.ps1'
  [IO.File]::WriteAllText($runner,$body,[Text.Encoding]::UTF8)
  $psi=[Diagnostics.ProcessStartInfo]::new();$psi.FileName=Join-Path $PSHOME 'powershell.exe'
  $psi.Arguments='-NoProfile -File "'+$runner+'"';$psi.UseShellExecute=$false
  $psi.RedirectStandardOutput=$true;$psi.RedirectStandardError=$true;$psi.EnvironmentVariables.Clear()
  foreach($name in @('SystemRoot','WINDIR','COMSPEC','PATH','TEMP','TMP','LOCALAPPDATA','USERPROFILE','APPDATA')) {
    $v=[Environment]::GetEnvironmentVariable($name,'Process');if($null -ne $v){$psi.EnvironmentVariables[$name]=$v}
  }
  $p=[Diagnostics.Process]::new();$p.StartInfo=$psi
  try{$null=$p.Start();$out=$p.StandardOutput.ReadToEnd();$err=$p.StandardError.ReadToEnd();$p.WaitForExit();return @{Code=$p.ExitCode;Out=$out.Trim();ErrorEmpty=($err.Length -eq 0)}}finally{$p.Dispose();$psi.EnvironmentVariables.Clear()}
}
try {
  $copy=Join-Path $root 'custodia.ps1'
  # Solo copia de test ACL-cerrada; el script distribuido NO tiene override de ruta.
  $literal="'"+$root.Replace("'","''")+"'"
  $testSource=$source.Replace("[Environment]::GetFolderPath('LocalApplicationData')",$literal)
  $testSource=$testSource.Replace('Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)','@"'+$root+'"')
  [IO.File]::WriteAllText($copy,$testSource,[Text.Encoding]::UTF8)
  $quoted="'"+$copy.Replace("'","''")+"'"
  $mock=@'
function global:Read-Host { param($Prompt,[switch]$AsSecureString)
  [Console]::WriteLine('FIXTURE_PROMPT')
  if($AsSecureString){return ConvertTo-SecureString 'FICTICIO_PREPROMPT_SIN_CREDENCIAL' -AsPlainText -Force}
  return 'ELIMINAR'
}
'@
  # Contenedor legacy heredado, deliberadamente no apto para custodia. La
  # nueva ruta no debe repararlo ni crear secretos dentro de el.
  $legacy=Join-Path $root 'SamProject';$null=[IO.Directory]::CreateDirectory($legacy)
  $legacyBefore=[IO.Directory]::GetAccessControl($legacy).GetSecurityDescriptorSddlForm('All')
  $dedicated=Join-Path $root 'SamProject-GroqCustodia'
  $r=Run ($mock+"`n& $quoted -Accion Guardar;exit `$LASTEXITCODE")
  Assert ($r.Code -eq 0 -and $r.ErrorEmpty -and $r.Out -eq "FIXTURE_PROMPT`r`nGUARDADA_DPAPI")
  $newAcl=[IO.Directory]::GetAccessControl($dedicated)
  Assert ($newAcl.AreAccessRulesProtected -and $sid.Equals($newAcl.GetOwner([Security.Principal.SecurityIdentifier])) -and $newAcl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier]).Count -eq 1)
  Assert ([IO.Directory]::GetAccessControl($legacy).GetSecurityDescriptorSddlForm('All') -ceq $legacyBefore -and -not [IO.Directory]::Exists((Join-Path $legacy 'secrets')))
  $r=Run ($mock+"`n& $quoted -Accion Guardar;exit `$LASTEXITCODE")
  Assert ($r.Code -eq 1 -and $r.ErrorEmpty -and $r.Out -eq 'CUSTODIA_ARCHIVO_YA_EXISTE')
  $r=Run ($mock.Replace('FICTICIO_PREPROMPT_SIN_CREDENCIAL','FICTICIO_REEMPLAZO_SIN_CREDENCIAL')+"`n& $quoted -Accion Sustituir;exit `$LASTEXITCODE")
  Assert ($r.Code -eq 0 -and $r.ErrorEmpty -and $r.Out -eq "FIXTURE_PROMPT`r`nSUSTITUIDA_DPAPI")
  $compare=@'
$s=[GroqPrivateStore]::new(ROOT);$v=$null;$ptr=[IntPtr]::Zero
try {
  $v=ConvertTo-SecureString -String $s.ReadEncrypted()
  $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($v)
  if([Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) -cne 'FICTICIO_REEMPLAZO_SIN_CREDENCIAL'){throw 'COMPARE_FAILED'}
  # Sinteticos: propietario, herencia y reglas; nunca modifica ACL real.
  $m=$s.GetType().GetMethod('CheckAcl',[Reflection.BindingFlags]'NonPublic,Instance')
  foreach($kind in @('OWNER','INHERIT','RULES')) {
    $a=[Security.AccessControl.DirectorySecurity]::new();$a.SetOwner([Security.Principal.WindowsIdentity]::GetCurrent().User)
    $a.SetAccessRuleProtection($true,$false)
    $a.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.WindowsIdentity]::GetCurrent().User,'FullControl','Allow'))
    $expect='ACL_NO_EXCLUSIVA'
    if($kind -eq 'OWNER'){$a.SetOwner([Security.Principal.SecurityIdentifier]::new('S-1-5-32-544'));$expect='PROPIETARIO_DISTINTO'}
    if($kind -eq 'INHERIT'){$a.SetAccessRuleProtection($false,$false);$expect='HERENCIA_ACTIVA'}
    if($kind -eq 'RULES'){$a.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-1-0'),'Read','Allow'))}
    $denied=$false
    try{$null=$m.Invoke($s,@($a,'SAMPROJECT'))}catch{$denied=($_.Exception.InnerException.Message -eq ('CUSTODIA_SAMPROJECT_'+$expect))}
    if(-not $denied){throw 'ACL_NEGATIVE_FAILED'}
  }
  [Console]::WriteLine('FIXTURE_COMPARE_ACL_OK')
} finally {if($ptr -ne [IntPtr]::Zero){[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)};if($null -ne $v){$v.Dispose()};$s.Dispose()}
'@
  $r=Run (". $quoted -Accion DefinicionesServidor`n"+$compare.Replace('ROOT',$literal))
  Assert ($r.Code -eq 0 -and $r.ErrorEmpty -and $r.Out -eq 'FIXTURE_COMPARE_ACL_OK')
  $r=Run ($mock+"`n& $quoted -Accion Eliminar;exit `$LASTEXITCODE")
  Assert ($r.Code -eq 0 -and $r.ErrorEmpty -and $r.Out -eq "FIXTURE_PROMPT`r`nELIMINADA")
  $r=Run ($mock+"`n& $quoted -Accion Sustituir;exit `$LASTEXITCODE")
  Assert ($r.Code -eq 1 -and $r.ErrorEmpty -and $r.Out -eq 'CUSTODIA_ARCHIVO_AUSENTE')
  # El nuevo contenedor sigue exigiendo ACL cerrada, sin excepciones.
  $dir=$dedicated;$a=[IO.Directory]::GetAccessControl($dir);$a.SetAccessRuleProtection($false,$true);[IO.Directory]::SetAccessControl($dir,$a)
  $r=Run ($mock+"`n& $quoted -Accion Guardar;exit `$LASTEXITCODE")
  Assert ($r.Code -eq 1 -and $r.ErrorEmpty -and $r.Out -eq 'CUSTODIA_DIRECTORIO_DEDICADO_HERENCIA_ACTIVA')
  $r=Run ("& $quoted -Accion DiagnosticoCustodia;exit `$LASTEXITCODE")
  Assert ($r.Code -eq 1 -and $r.ErrorEmpty -and $r.Out -eq 'CUSTODIA_DIRECTORIO_DEDICADO_HERENCIA_ACTIVA')
  # Restaurar solo fixture para cleanup, nunca directorios del operador.
  $a.SetAccessRuleProtection($true,$false);[IO.Directory]::SetAccessControl($dir,$a)
  [IO.Directory]::Delete($dir,$true)
  $r=Run ("& $quoted -Accion DiagnosticoCustodia;exit `$LASTEXITCODE")
  Assert ($r.Code -eq 0 -and $r.ErrorEmpty -and $r.Out -eq 'CUSTODIA_METADATOS_OK_SIN_CREAR_LEER_NI_DPAPI' -and -not [IO.Directory]::Exists($dir))
  # Ancestro junction, sin archivo ni secreto: constructor debe negar antes de crear.
  $target=Join-Path $root 'target';$null=[IO.DirectoryInfo]::new($target).Create($acl)
  $null=New-Item -ItemType Junction -Path $dir -Target $target
  $r=Run ($mock+"`n& $quoted -Accion Guardar;exit `$LASTEXITCODE")
  Assert ($r.Code -eq 1 -and $r.ErrorEmpty -and $r.Out -eq 'CUSTODIA_RUTA_REPARSE' -and -not [IO.Directory]::Exists((Join-Path $target 'secrets')))
  [IO.Directory]::Delete($dir,$false)
  # Legacy existente: fallo explicito antes de crear nueva custodia o prompt.
  $legacySecrets=Join-Path $legacy 'secrets';$null=[IO.Directory]::CreateDirectory($legacySecrets)
  $legacyFile=Join-Path $legacySecrets 'groq-api-key.dpapi'
  [IO.File]::WriteAllText($legacyFile,'FICTICIO_LEGACY_NO_CREDENCIAL')
  $r=Run ($mock+"`n& $quoted -Accion Guardar;exit `$LASTEXITCODE")
  Assert ($r.Code -eq 1 -and $r.ErrorEmpty -and $r.Out -eq 'CUSTODIA_LEGACY_EXISTENTE_NO_MIGRADA' -and -not [IO.Directory]::Exists($dedicated) -and [IO.File]::Exists($legacyFile))
  $r=Run ("& $quoted -Accion DiagnosticoCustodia;exit `$LASTEXITCODE")
  Assert ($r.Code -eq 1 -and $r.ErrorEmpty -and $r.Out -eq 'CUSTODIA_LEGACY_EXISTENTE_NO_MIGRADA')
  [IO.Directory]::Delete($legacySecrets,$true)
  $null=New-Item -ItemType Junction -Path $legacySecrets -Target $target
  $r=Run ($mock+"`n& $quoted -Accion Guardar;exit `$LASTEXITCODE")
  Assert ($r.Code -eq 1 -and $r.ErrorEmpty -and $r.Out -eq 'CUSTODIA_LEGACY_RUTA_REPARSE' -and -not [IO.Directory]::Exists($dedicated))
  [IO.Directory]::Delete($legacySecrets,$false)
  Assert ([IO.Directory]::GetAccessControl($legacy).GetSecurityDescriptorSddlForm('All') -ceq $legacyBefore)
  Write-Output ('PREPROMPT_PS51_'+$count+'_CHECKS_OK')
} finally {
  # Raiz creada por este test, SID actual, nunca ruta de produccion.
  if([IO.Directory]::Exists($root)){[IO.Directory]::Delete($root,$true)}
}
