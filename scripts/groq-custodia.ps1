param([ValidateSet('Guardar','Sustituir','Eliminar','DiagnosticoCustodia','ProbeOFF','FixtureTest','PreflightServidor','ServidorReal','ServidorLAN','DefinicionesServidor','FixtureServidorTest','FixtureServidorLANTest')][string]$Accion = 'PreflightServidor')
# Ejecutar solo en consola local SIN transcript/debug/capturas/redirecciones de entrada.
# Nunca recibe valores secretos ni rutas por argv. CurrentUser, no LocalMachine.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$VerbosePreference = 'SilentlyContinue'; $DebugPreference = 'SilentlyContinue'
try { Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
using System.Collections.Generic;
public sealed class GroqPrivateStore : IDisposable {
  readonly SecurityIdentifier sid = WindowsIdentity.GetCurrent().User;
  readonly List<SafeFileHandle> pins = new List<SafeFileHandle>();
  const string DirectoryName="SamProject-GroqCustodia";
  readonly string parentDirectory;
  readonly string directory;
  public readonly string FilePath;
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
  static extern SafeFileHandle CreateFile(string p,uint a,uint s,IntPtr sec,uint mode,uint flags,IntPtr template);
  public GroqPrivateStore(string parent) : this(parent,true) {}
  GroqPrivateStore(string parent,bool create) {
    parentDirectory=Path.GetFullPath(parent);
    directory=Path.Combine(parentDirectory,DirectoryName,"secrets"); FilePath=Path.Combine(directory,"groq-api-key.dpapi");
    try {
    string full=Path.GetFullPath(parent); string root=Path.GetPathRoot(full); string current=root;
    Pin(current);
    foreach(string part in full.Substring(root.Length).Split(Path.DirectorySeparatorChar)) {
      if(part.Length==0) continue; current=Path.Combine(current,part); Pin(current);
    }
    CheckLegacy();
    foreach(string part in new[]{DirectoryName,"secrets"}) {
      string phase=part==DirectoryName ? "DIRECTORIO_DEDICADO" : "SECRETS";
      current=Path.Combine(current,part);
      bool exists=true; FileAttributes attributes=0;
      try { attributes=File.GetAttributes(current); }
      catch(FileNotFoundException) { exists=false; }
      catch(DirectoryNotFoundException) { exists=false; }
      if(exists && (attributes&FileAttributes.ReparsePoint)!=0) throw new IOException("CUSTODIA_RUTA_REPARSE");
      if(exists && (attributes&FileAttributes.Directory)==0) throw new IOException("CUSTODIA_"+phase+"_NO_DIRECTORIO");
      if(!exists) {
        if(!create) return;
        var acl=new DirectorySecurity(); acl.SetOwner(sid); acl.SetAccessRuleProtection(true,false);
        acl.AddAccessRule(new FileSystemAccessRule(sid,FileSystemRights.FullControl,InheritanceFlags.ContainerInherit|InheritanceFlags.ObjectInherit,PropagationFlags.None,AccessControlType.Allow));
        new DirectoryInfo(current).Create(acl);
      }
      Pin(current); CheckAcl(new DirectoryInfo(current).GetAccessControl(),phase);
    }
    } catch { Dispose(); throw; }
  }
  void CheckLegacy() {
    // Solo metadatos; no lectura, migracion ni fallback. No exigir ACL privada
    // al viejo contenedor: no almacena la nueva custodia ni se modifica.
    string current=parentDirectory;
    foreach(string part in new[]{"SamProject","secrets","groq-api-key.dpapi"}) {
      current=Path.Combine(current,part);
      FileAttributes attributes;
      try { attributes=File.GetAttributes(current); }
      catch(FileNotFoundException) { return; }
      catch(DirectoryNotFoundException) { return; }
      if((attributes&FileAttributes.ReparsePoint)!=0) throw new IOException("CUSTODIA_LEGACY_RUTA_REPARSE");
      if(part=="groq-api-key.dpapi") throw new IOException("CUSTODIA_LEGACY_EXISTENTE_NO_MIGRADA");
      if((attributes&FileAttributes.Directory)==0) throw new IOException("CUSTODIA_LEGACY_RUTA_INVALIDA");
      Pin(current);
    }
  }
  // Ruta fija; solo metadatos. No crea carpetas, abre contenido ni usa DPAPI.
  public static void InspectFixed() {
    using(var store=new GroqPrivateStore(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),false)) {
      if(File.Exists(store.FilePath)||Directory.Exists(store.FilePath)) store.CheckFile();
    }
  }
  void Pin(string p) {
    var h=CreateFile(p,0x20080,3,IntPtr.Zero,3,0x02200000,IntPtr.Zero);
    if(h.IsInvalid) { h.Dispose(); throw new IOException("CUSTODIA_ANCESTRO_NO_ACCESIBLE"); }
    pins.Add(h);
    if((File.GetAttributes(p)&FileAttributes.ReparsePoint)!=0) throw new IOException("CUSTODIA_RUTA_REPARSE");
  }
  void CheckAcl(FileSystemSecurity acl,string phase="ARCHIVO") {
    if(!sid.Equals(acl.GetOwner(typeof(SecurityIdentifier)))) throw new IOException("CUSTODIA_"+phase+"_PROPIETARIO_DISTINTO");
    if(!acl.AreAccessRulesProtected) throw new IOException("CUSTODIA_"+phase+"_HERENCIA_ACTIVA");
    var rules=acl.GetAccessRules(true,true,typeof(SecurityIdentifier));
    if(rules.Count!=1) throw new IOException("CUSTODIA_"+phase+"_ACL_NO_EXCLUSIVA");
    var r=(FileSystemAccessRule)rules[0];
    if(!sid.Equals(r.IdentityReference)||r.IsInherited||r.AccessControlType!=AccessControlType.Allow||r.FileSystemRights!=FileSystemRights.FullControl) throw new IOException("CUSTODIA_"+phase+"_ACL_NO_EXCLUSIVA");
  }
  void CheckFile() {
    CheckLegacy();
    if(!File.Exists(FilePath)) throw new IOException("CUSTODIA_ARCHIVO_AUSENTE");
    if((File.GetAttributes(FilePath)&(FileAttributes.ReparsePoint|FileAttributes.Directory))!=0) throw new IOException("CUSTODIA_RUTA_REPARSE");
    CheckAcl(new FileInfo(FilePath).GetAccessControl());
  }
  public void PrepareWrite(bool replace) {
    CheckLegacy();
    if(replace) CheckFile();
    else if(File.Exists(FilePath)||Directory.Exists(FilePath)) throw new IOException("CUSTODIA_ARCHIVO_YA_EXISTE");
  }
  public void Write(string encrypted,bool replace) {
    PrepareWrite(replace);
    string temp=Path.Combine(directory,".groq-"+Guid.NewGuid().ToString("N")+".tmp");
    var acl=new FileSecurity(); acl.SetOwner(sid); acl.SetAccessRuleProtection(true,false);
    acl.AddAccessRule(new FileSystemAccessRule(sid,FileSystemRights.FullControl,AccessControlType.Allow));
    try {
      using(var f=new FileStream(temp,FileMode.CreateNew,FileSystemRights.ReadData|FileSystemRights.WriteData|FileSystemRights.ReadPermissions,FileShare.None,4096,FileOptions.WriteThrough,acl)) {
        using(var writer=new StreamWriter(f,System.Text.Encoding.ASCII,1024,true)) { writer.Write(encrypted); writer.Flush(); }
        f.Flush(true);
      }
      CheckAcl(new FileInfo(temp).GetAccessControl());
      if(replace) { CheckFile(); File.Replace(temp,FilePath,null); } else File.Move(temp,FilePath);
      CheckFile();
    } finally { if(File.Exists(temp)) File.Delete(temp); }
  }
  public string ReadEncrypted() {
    CheckFile();
    using(var f=new FileStream(FilePath,FileMode.Open,FileAccess.Read,FileShare.None)) {
      if(f.Length<1||f.Length>32768) throw new IOException("STORE_DENIED");
      using(var r=new StreamReader(f,System.Text.Encoding.ASCII)) return r.ReadToEnd();
    }
  }
  public void Delete() { CheckFile(); File.Delete(FilePath); }
  public void Dispose() { foreach(var h in pins) h.Dispose(); pins.Clear(); }
}
public static class GroqDiscardStreams {
  public static void WatchParent(System.Diagnostics.Process p) {
    System.Threading.Tasks.Task.Run(() => { try { Console.OpenStandardInput().ReadByte(); } catch {} finally { try { p.StandardInput.Close(); } catch {} } });
  }
  public static void Start(System.Diagnostics.Process p) {
    if(!p.Start()) throw new IOException("HOST_START_DENIED");
  }
  public static int Wait(System.Diagnostics.Process p) {
    // Drenaje simultáneo acotado en buffers internos, sin capturar contenido ni
    // retransmitirlo. Evita ReadToEnd secuencial/deadlock y crecimiento de RAM.
    var output=p.StandardOutput.BaseStream.CopyToAsync(Stream.Null);
    var error=p.StandardError.BaseStream.CopyToAsync(Stream.Null);
    p.WaitForExit(); System.Threading.Tasks.Task.WaitAll(output,error); return p.ExitCode;
  }
}
'@ } catch { Write-Output 'CUSTODIA_COMPILACION_NO_DISPONIBLE';exit 1 }

$ServidorEnvPermitido=@('SystemRoot','WINDIR','COMSPEC','PATH','TEMP','TMP','LOCALAPPDATA','USERPROFILE','APPDATA',
  'HOST','PORT','DATABASE_URL','JWT_SECRET','JWT_EXPIRES_IN','CORS_ORIGIN','PUSH_SCHEDULER_ENABLED','EXPO_PUSH_ENABLED',
  'MVP_PRIVATE_LAN','SAM_GROQ_LAN_PIPE','SAM_GROQ_LAN_TOKEN',
  'AI_PROVIDER','AI_BASE_URL','AI_MODEL','AI_TIMEOUT_MS','AI_FREE_DAILY_QUERIES','AI_PREMIUM_DAILY_QUERIES',
  'AI_USER_DAILY_TOKENS','AI_GLOBAL_DAILY_TOKENS','AI_MAX_INPUT_TOKENS','AI_MAX_OUTPUT_TOKENS','AI_MAX_ROUNDTRIPS',
  'AI_FREE_ACCOUNT_APPROVED','AI_PRIVACY_APPROVED','AI_NOTICE_ACCEPTED','AI_RATE_LIMITS_APPROVED',
  'AI_GROQ_RPM','AI_GROQ_RPD','AI_GROQ_TPM','AI_GROQ_TPD','AI_GROQ_MAX_CONCURRENCY','AI_GROQ_ITPM','AI_GROQ_OTPM',
  'SAM_GROQ_HOST_AUTORIZADO','SAM_GROQ_REGISTRO_APROBADO','SAM_GROQ_EGRESO_APROBADO','SAM_GROQ_DATOS_REALES_APROBADOS',
  'SAM_GROQ_MEDICION_CONSERVADORA_APROBADA','SAM_GROQ_PREFLIGHT_APROBADO','SAM_GROQ_AVISO_VERSION')

function Test-ServidorGeneration([Collections.IDictionary]$EntornoGeneracion) {
  if($null -eq $EntornoGeneracion -or $EntornoGeneracion['SAM_GROQ_HOST_AUTORIZADO'] -cne 'true' -or
    $EntornoGeneracion['SAM_GROQ_REGISTRO_APROBADO'] -cne 'true' -or
    [string]::IsNullOrWhiteSpace($EntornoGeneracion['JWT_SECRET']) -or
    [string]::IsNullOrWhiteSpace($EntornoGeneracion['DATABASE_URL']) -or
    (-not (($EntornoGeneracion['HOST'] -ceq '127.0.0.1' -and $EntornoGeneracion['PORT'] -ceq '3000') -or
      ($EntornoGeneracion['PORT'] -ceq '3007' -and $EntornoGeneracion['MVP_PRIVATE_LAN'] -ceq ('approved-'+$EntornoGeneracion['HOST']) -and
       $EntornoGeneracion['HOST'] -cmatch '^192\.168\.\d{1,3}\.\d{1,3}$' -and $EntornoGeneracion['SAM_GROQ_LAN_PIPE'] -cmatch '^\\\\\.\\pipe\\samproject-groq-lan-[a-f0-9]{32}$' -and
       $EntornoGeneracion['SAM_GROQ_LAN_TOKEN'] -cmatch '^[a-f0-9]{96}$'))) -or
    $EntornoGeneracion['PUSH_SCHEDULER_ENABLED'] -cne 'false' -or $EntornoGeneracion['EXPO_PUSH_ENABLED'] -cne 'false') { throw 'HOST_GENERACION_NO_DISPONIBLE' }
  foreach($name in @('SAM_GROQ_DATOS_REALES_APROBADOS','SAM_GROQ_MEDICION_CONSERVADORA_APROBADA','SAM_GROQ_PREFLIGHT_APROBADO')) {
    if($EntornoGeneracion[$name] -cne 'true'){throw 'HOST_PRERREQUISITOS_NO_DISPONIBLES'}
  }
  if($EntornoGeneracion['SAM_GROQ_AVISO_VERSION'] -cne 'groq-aviso-v1.0'){throw 'HOST_AVISO_NO_VIGENTE'}
}

function New-ServidorProcess([Collections.IDictionary]$EntornoGeneracion,[bool]$Doble) {
  Test-ServidorGeneration $EntornoGeneracion
  $psi=[Diagnostics.ProcessStartInfo]::new();$psi.FileName=(Get-Command node.exe -CommandType Application).Source
  $psi.UseShellExecute=$false;$psi.CreateNoWindow=$true;$psi.RedirectStandardOutput=$true;$psi.RedirectStandardError=$true;$psi.RedirectStandardInput=$true
  $backend=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
  $psi.WorkingDirectory=Join-Path $backend '.expo-go-sandbox-b679e217'
  $entry=Join-Path $PSScriptRoot 'groq-servidor-fijo.cjs'
  # Único doble en ruta fija SOLO invocado desde FixtureServidorTest. No override de env/argv/ruta.
  if($Doble){$entry=Join-Path $backend 'harness\groq-servidor-doble.cjs'}
  $psi.Arguments='"'+$entry+'" --iniciar-generacion-autorizada'
  $psi.EnvironmentVariables.Clear()
  foreach($name in $ServidorEnvPermitido){if($EntornoGeneracion.Contains($name)){$psi.EnvironmentVariables[$name]=[string]$EntornoGeneracion[$name]}}
  # Extension SMTP opt-in fija. No cambia la generacion ni la custodia de IA.
  $smtpExtension=Join-Path $PSScriptRoot 'smtp-runtime-store.ps1'
  if(Test-Path -LiteralPath $smtpExtension -PathType Leaf){
    . $smtpExtension
    Add-SmtpRuntimeEnvironment $psi $EntornoGeneracion
  }
  return $psi
}

function Invoke-ServidorConCustodia($Store,[Collections.IDictionary]$EntornoGeneracion,[bool]$Doble=$false) {
  # Validar generación ANTES de tocar DPAPI. No reconstruir ni redefinir JWT.
  $psi=New-ServidorProcess $EntornoGeneracion $Doble
  # Pure config/tokenizer preflight antes de descifrar, usando rutas fijas.
  $validation=New-ServidorProcess $EntornoGeneracion $Doble
  $validation.Arguments=$validation.Arguments.Replace('--iniciar-generacion-autorizada','--validar-generacion-sin-clave')
  $validationChild=[Diagnostics.Process]::new();$validationChild.StartInfo=$validation
  try{[GroqDiscardStreams]::Start($validationChild);$validation.EnvironmentVariables.Clear();if([GroqDiscardStreams]::Wait($validationChild) -ne 0){throw 'HOST_CONFIG_DENIED'}}
  catch{$psi.EnvironmentVariables.Clear();throw}
  finally{$validation.EnvironmentVariables.Clear();$validationChild.Dispose()}
  $secret=$null;$ptr=[IntPtr]::Zero;$child=$null
  try {
    $secret=ConvertTo-SecureString -String $Store.ReadEncrypted()
    $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
    $psi.EnvironmentVariables['AI_API_KEY']=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
    $child=[Diagnostics.Process]::new();$child.StartInfo=$psi
    [GroqDiscardStreams]::Start($child)
    if($EntornoGeneracion['PORT'] -ceq '3007'){[GroqDiscardStreams]::WatchParent($child)}
    # Quitar también copias de JWT/DB del ProcessStartInfo tras CreateProcess.
    $psi.EnvironmentVariables.Clear()
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr);$ptr=[IntPtr]::Zero;$secret.Dispose();$secret=$null
    if([GroqDiscardStreams]::Wait($child) -ne 0){throw 'HOST_NO_ACREDITADO'}
  } finally {
    $psi.EnvironmentVariables.Clear()
    if($ptr -ne [IntPtr]::Zero){[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)}
    if($null -ne $secret){$secret.Dispose()}
    if($null -ne $child){try{$child.StandardInput.Close()}catch{};$child.Dispose()}
  }
}

function Iniciar-GroqServidorReal([Collections.IDictionary]$EntornoGeneracion) {
  # Punto de integración futuro desde $vars del launcher móvil, mismo objeto/generación.
  Test-ServidorGeneration $EntornoGeneracion
  $storeReal=$null
  try {
    $storeReal=[GroqPrivateStore]::new([Environment]::GetFolderPath('LocalApplicationData'))
    Invoke-ServidorConCustodia $storeReal $EntornoGeneracion
  } finally {if($null -ne $storeReal){$storeReal.Dispose()}}
}

function Write-Protected($Store,[Security.SecureString]$Secret,[bool]$Replace) {
  if ($Secret.Length -lt 1 -or $Secret.Length -gt 4096) { throw 'SECRET_INVALID' }
  $cipher = ConvertFrom-SecureString -SecureString $Secret
  try { $Store.Write($cipher,$Replace) } finally { $cipher=$null }
}
function Invoke-Probe($Store) {
  $secret=$null; $ptr=[IntPtr]::Zero; $psi=$null; $child=$null
  try {
    $secret=ConvertTo-SecureString -String $Store.ReadEncrypted()
    $psi=[Diagnostics.ProcessStartInfo]::new()
    $psi.FileName=(Get-Command node.exe -CommandType Application).Source
    $psi.UseShellExecute=$false; $psi.CreateNoWindow=$true
    $psi.RedirectStandardOutput=$true; $psi.RedirectStandardError=$true
    $psi.Arguments='"'+(Join-Path $PSScriptRoot 'groq-privado-off.cjs')+'"'
    $psi.EnvironmentVariables.Clear()
    foreach($name in @('SystemRoot','WINDIR','TEMP','TMP','LOCALAPPDATA','USERPROFILE','APPDATA')) {
      $v=[Environment]::GetEnvironmentVariable($name,'Process'); if($null -ne $v){$psi.EnvironmentVariables[$name]=$v}
    }
    $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
    $psi.EnvironmentVariables['AI_API_KEY']=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
    $child=[Diagnostics.Process]::new();$child.StartInfo=$psi
    if(-not $child.Start()){throw 'PROBE_FAILED'}
    $psi.EnvironmentVariables.Remove('AI_API_KEY')
    # Nunca retransmitir streams arbitrarios del hijo, aun en fallo.
    $out=$child.StandardOutput.ReadToEnd();$null=$child.StandardError.ReadToEnd();$child.WaitForExit()
    if($child.ExitCode -ne 0 -or $out.Trim() -cne 'GROQ_PRIVATE_OFF'){throw 'PROBE_FAILED'}
    Write-Output 'PROBE_OFF_OK_SIN_ENDPOINT_NI_EGRESO'
  } finally {
    if($null -ne $psi){$psi.EnvironmentVariables.Remove('AI_API_KEY')}
    if($ptr -ne [IntPtr]::Zero){[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)}
    if($null -ne $secret){$secret.Dispose()};if($null -ne $child){$child.Dispose()}
  }
}

$store=$null;$secret=$null;$fixture=$null;$fase='PRECHECK'
try {
  if($Accion -eq 'DefinicionesServidor') { return }
  if($Accion -eq 'DiagnosticoCustodia') {
    [GroqPrivateStore]::InspectFixed()
    Write-Output 'CUSTODIA_METADATOS_OK_SIN_CREAR_LEER_NI_DPAPI'
    return
  }
  if($Accion -eq 'PreflightServidor') {
    # Solo código/rutas fijas. No construir Store, leer archivo real, JWT ni DB.
    $psi=[Diagnostics.ProcessStartInfo]::new();$psi.FileName=(Get-Command node.exe -CommandType Application).Source
    $psi.Arguments='"'+(Join-Path $PSScriptRoot 'groq-servidor-fijo.cjs')+'"';$psi.UseShellExecute=$false;$psi.CreateNoWindow=$true
    $psi.RedirectStandardOutput=$true;$psi.RedirectStandardError=$true;$psi.EnvironmentVariables.Clear()
    foreach($name in @('SystemRoot','WINDIR','TEMP','TMP')){$v=[Environment]::GetEnvironmentVariable($name,'Process');if($null -ne $v){$psi.EnvironmentVariables[$name]=$v}}
    $preflightChild=[Diagnostics.Process]::new();$preflightChild.StartInfo=$psi
    try{[GroqDiscardStreams]::Start($preflightChild);if([GroqDiscardStreams]::Wait($preflightChild) -ne 0){throw 'HOST_PREFLIGHT_DENEGADO'}}finally{$psi.EnvironmentVariables.Clear();$preflightChild.Dispose()}
    Write-Output 'GROQ_HOST_PREFLIGHT_OFF_SIN_NEST_DPAPI_SQL'
    return
  }
  if($Accion -eq 'ServidorReal' -or $Accion -eq 'ServidorLAN') {
    $generation=@{}
    foreach($name in $ServidorEnvPermitido){$v=[Environment]::GetEnvironmentVariable($name,'Process');if($null -ne $v){$generation[$name]=$v}}
    try{Iniciar-GroqServidorReal $generation}finally{$generation.Clear()}
    return
  }
  if($Accion -eq 'FixtureTest' -or $Accion -eq 'FixtureServidorTest' -or $Accion -eq 'FixtureServidorLANTest') {
    $fase='FIXTURE'
    # No ruta del secreto real; fixture privado de propietario actual, nunca env override.
    $base=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Temp\opencode'
    if(-not (Test-Path -LiteralPath $base -PathType Container)){throw 'FIXTURE_ROOT_MISSING'}
    $fixture=Join-Path $base ('groq-dpapi-fixture-'+[Guid]::NewGuid().ToString('N'))
    $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
    $acl=[Security.AccessControl.DirectorySecurity]::new();$acl.SetOwner($sid);$acl.SetAccessRuleProtection($true,$false)
    $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow'))
    $null=[IO.DirectoryInfo]::new($fixture).Create($acl)
    $store=[GroqPrivateStore]::new($fixture)
    $secret=ConvertTo-SecureString 'FICTICIO_NO_CREDENCIAL_UNO' -AsPlainText -Force
    Write-Protected $store $secret $false
    if($Accion -eq 'FixtureServidorTest' -or $Accion -eq 'FixtureServidorLANTest') {
      $generation=@{HOST='127.0.0.1';PORT='3000';JWT_SECRET='FICTICIO_JWT_GENERACION_NO_CREDENCIAL';
        DATABASE_URL='postgresql://fixture:fixture@127.0.0.1:55432/samproject_expo';PUSH_SCHEDULER_ENABLED='false';EXPO_PUSH_ENABLED='false';
        SAM_GROQ_HOST_AUTORIZADO='true';SAM_GROQ_REGISTRO_APROBADO='true';NODE_OPTIONS='NO_HEREDAR';HTTPS_PROXY='NO_HEREDAR';AI_API_KEY='NO_HEREDAR';
        SAM_GROQ_EGRESO_APROBADO='false';SAM_GROQ_DATOS_REALES_APROBADOS='true';SAM_GROQ_MEDICION_CONSERVADORA_APROBADA='true';SAM_GROQ_PREFLIGHT_APROBADO='true';
        SAM_GROQ_AVISO_VERSION='groq-aviso-v1.0';AI_PROVIDER='groq';AI_BASE_URL='https://api.groq.com/openai/v1';AI_MODEL='openai/gpt-oss-20b';
        AI_FREE_ACCOUNT_APPROVED='true';AI_PRIVACY_APPROVED='true';AI_NOTICE_ACCEPTED='true';AI_RATE_LIMITS_APPROVED='true';
        AI_GROQ_RPM='30';AI_GROQ_RPD='1000';AI_GROQ_TPM='8000';AI_GROQ_TPD='200000';AI_GROQ_MAX_CONCURRENCY='1'}
      foreach($name in @('SystemRoot','WINDIR','TEMP','TMP')){$v=[Environment]::GetEnvironmentVariable($name,'Process');if($null -ne $v){$generation[$name]=$v}}
      if($Accion -eq 'FixtureServidorLANTest') {
        $generation['HOST']='192.168.11.110';$generation['PORT']='3007';$generation['MVP_PRIVATE_LAN']='approved-192.168.11.110'
        foreach($name in @('SAM_GROQ_LAN_PIPE','SAM_GROQ_LAN_TOKEN')){$generation[$name]=[Environment]::GetEnvironmentVariable($name,'Process')}
        Invoke-ServidorConCustodia $store $generation $true
        $generation.Clear();$store.Delete();return
      }
      Invoke-ServidorConCustodia $store $generation $true
      # Entrypoint REAL admite preflight sin importar Nest. No lanzar host real.
      $denied=$false;$missing=@{};foreach($k in $generation.Keys){$missing[$k]=$generation[$k]};$missing.Remove('JWT_SECRET')
      try{Invoke-ServidorConCustodia $store $missing $true}catch{$denied=$true};if(-not $denied){throw 'TEST_FAILED'}
      $generation['SAM_GROQ_HOST_AUTORIZADO']='false';$denied=$false
      try{Invoke-ServidorConCustodia $store $generation $true}catch{$denied=$true};if(-not $denied){throw 'TEST_FAILED'}
      $generation.Clear();$missing.Clear();$store.Delete()
      Write-Output 'FIXTURE_HOST_DPAPI_GENERACION_ALLOWLIST_DRAIN_OK'
      return
    }
    $denied=$false;try{Write-Protected $store $secret $false}catch{$denied=$true};if(-not $denied){throw 'TEST_FAILED'}
    $secret.Dispose();$secret=ConvertTo-SecureString 'FICTICIO_NO_CREDENCIAL_DOS' -AsPlainText -Force
    Write-Protected $store $secret $true
    $read=ConvertTo-SecureString -String $store.ReadEncrypted();$ptr=[IntPtr]::Zero
    try{$ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($read);if([Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) -cne 'FICTICIO_NO_CREDENCIAL_DOS'){throw 'TEST_FAILED'}}
    finally{if($ptr -ne [IntPtr]::Zero){[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)};$read.Dispose()}
    Invoke-Probe $store
    $store.Delete();$denied=$false;try{$null=$store.ReadEncrypted()}catch{$denied=$true};if(-not $denied){throw 'TEST_FAILED'}
    # ACL extra no permitida => no lectura aunque el usuario siga pudiendo leerlo.
    Write-Protected $store $secret $false
    $fileAcl=[IO.File]::GetAccessControl($store.FilePath)
    $fileAcl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-1-0'),'Read','Allow'))
    [IO.File]::SetAccessControl($store.FilePath,$fileAcl)
    $denied=$false;try{$null=$store.ReadEncrypted()}catch{$denied=$true};if(-not $denied){throw 'TEST_FAILED'}
    $fileAcl.RemoveAccessRuleAll([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-1-0'),'Read','Allow'))
    [IO.File]::SetAccessControl($store.FilePath,$fileAcl);$store.Delete()
    $secrets=[IO.Path]::GetDirectoryName($store.FilePath);$target=$secrets+'-fixture-original'
    $store.Dispose();$store=$null
    [IO.Directory]::Move($secrets,$target)
    $null=New-Item -ItemType Junction -Path $secrets -Target $target
    $denied=$false;try{$probe=[GroqPrivateStore]::new($fixture);$probe.Dispose()}catch{$denied=$true}
    if(-not $denied){throw 'TEST_FAILED'}
    [IO.Directory]::Delete($secrets,$false)
    Write-Output 'FIXTURE_DPAPI_ACL_8_CHECKS_OK'
  } else {
    $store=[GroqPrivateStore]::new([Environment]::GetFolderPath('LocalApplicationData'))
    switch($Accion) {
      'Guardar' { $store.PrepareWrite($false);$fase='ENTRADA_SEGURA';$secret=Read-Host 'Clave Groq (sin eco)' -AsSecureString;$fase='ESCRITURA_DPAPI';Write-Protected $store $secret $false;Write-Output 'GUARDADA_DPAPI' }
      'Sustituir' { $store.PrepareWrite($true);$fase='ENTRADA_SEGURA';$secret=Read-Host 'Nueva clave Groq (sin eco)' -AsSecureString;$fase='ESCRITURA_DPAPI';Write-Protected $store $secret $true;Write-Output 'SUSTITUIDA_DPAPI' }
      'Eliminar' { $fase='CONFIRMACION';if((Read-Host 'Escriba ELIMINAR para borrar solo groq-api-key.dpapi') -cne 'ELIMINAR'){throw 'NOT_CONFIRMED'};$fase='ELIMINACION';$store.Delete();Write-Output 'ELIMINADA' }
      'ProbeOFF' { $fase='LECTURA_DPAPI_PROBE_OFF';Invoke-Probe $store }
    }
  }
} catch {
  # Nunca imprimir ErrorRecord, stack, mensaje arbitrario, SID ni rutas del perfil.
  $code='CUSTODIA_'+$fase+'_FALLO_LOCAL';$e=$_.Exception
  for($i=0;$i -lt 8 -and $null -ne $e;$i++) {
    if($e.Message -cmatch '^CUSTODIA_(?:(?:SAMPROJECT|DIRECTORIO_DEDICADO|SECRETS|ARCHIVO)_(?:PROPIETARIO_DISTINTO|HERENCIA_ACTIVA|ACL_NO_EXCLUSIVA|NO_DIRECTORIO)|ARCHIVO_(?:AUSENTE|YA_EXISTE)|ANCESTRO_NO_ACCESIBLE|RUTA_REPARSE|LEGACY_(?:EXISTENTE_NO_MIGRADA|RUTA_REPARSE|RUTA_INVALIDA))$'){$code=$e.Message;break}
    if($e.Message -cin @('SECRET_INVALID','NOT_CONFIRMED','FIXTURE_ROOT_MISSING','TEST_FAILED','HOST_CONFIG_DENIED','HOST_GENERACION_NO_DISPONIBLE','HOST_PRERREQUISITOS_NO_DISPONIBLES','HOST_AVISO_NO_VIGENTE','HOST_PREFLIGHT_DENEGADO','HOST_NO_ACREDITADO','PROBE_FAILED')){$code='CUSTODIA_'+$e.Message;break}
    $e=$e.InnerException
  }
  Write-Output $code;exit 1
}
finally {
  if($null -ne $secret){$secret.Dispose()};if($null -ne $store){$store.Dispose()}
  if($null -ne $fixture -and $fixture.StartsWith($base+'\groq-dpapi-fixture-')){[IO.Directory]::Delete($fixture,$true)}
}
