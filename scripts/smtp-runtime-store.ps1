# Biblioteca exclusiva SMTP. No abre ni modifica custodia IA. PowerShell Windows 5.1.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
if (-not ('SamSmtpStore' -as [type])) {
Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Collections.Generic;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
public sealed class SamSmtpStore : IDisposable {
 readonly SecurityIdentifier sid=WindowsIdentity.GetCurrent().User;
 readonly List<SafeFileHandle> pins=new List<SafeFileHandle>();
 readonly string directory;
 public readonly string FilePath;
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]
 static extern SafeFileHandle CreateFile(string name,uint access,uint share,IntPtr sa,uint mode,uint flags,IntPtr template);
 static readonly string installer="S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464";
 bool Trusted(SecurityIdentifier id) { return id.Equals(sid)||id.Value=="S-1-5-18"||id.Value=="S-1-5-32-544"||id.Value==installer; }
 public SamSmtpStore(bool create) : this(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),create) {}
 // Sin ruta parametrizable en el comando de usuario ni en el broker.
 SamSmtpStore(string parent,bool create) {
  directory=Path.Combine(parent,"SamProject-SmtpRF03","secrets");FilePath=Path.Combine(directory,"brevo-rf03.dpapi");
  try {
   string full=Path.GetFullPath(parent),root=Path.GetPathRoot(full),current=root;Pin(current,false);
   foreach(string part in full.Substring(root.Length).Split(Path.DirectorySeparatorChar)) { if(part.Length==0)continue;current=Path.Combine(current,part);Pin(current,false); }
   foreach(string part in new[]{"SamProject-SmtpRF03","secrets"}) {
    current=Path.Combine(current,part);
    try { if((File.GetAttributes(current)&FileAttributes.ReparsePoint)!=0)throw new IOException("SMTP_REPARSE_DENIED"); }
    catch(FileNotFoundException) {} catch(DirectoryNotFoundException) {}
    if(!Directory.Exists(current)) {
     if(File.Exists(current))throw new IOException("SMTP_STORE_DENIED");
     if(!create)return;
     var acl=new DirectorySecurity();acl.SetOwner(sid);acl.SetAccessRuleProtection(true,false);
     acl.AddAccessRule(new FileSystemAccessRule(sid,FileSystemRights.FullControl,InheritanceFlags.ContainerInherit|InheritanceFlags.ObjectInherit,PropagationFlags.None,AccessControlType.Allow));
     new DirectoryInfo(current).Create(acl);
    }
    Pin(current,true);
   }
  }catch {Dispose();throw;}
 }
 void Pin(string p,bool exclusive) {
  var handle=CreateFile(p,0x20080,3,IntPtr.Zero,3,0x02200000,IntPtr.Zero);
  if(handle.IsInvalid){handle.Dispose();throw new IOException("SMTP_BOUNDARY_DENIED");}
  pins.Add(handle);
  if((File.GetAttributes(p)&FileAttributes.ReparsePoint)!=0)throw new IOException("SMTP_REPARSE_DENIED");
  var acl=new DirectoryInfo(p).GetAccessControl();
  if(exclusive){Exclusive(acl);return;}
  if(!Trusted((SecurityIdentifier)acl.GetOwner(typeof(SecurityIdentifier))))throw new IOException("SMTP_ANCESTOR_OWNER_DENIED");
  var dangerous=FileSystemRights.Delete|FileSystemRights.DeleteSubdirectoriesAndFiles|FileSystemRights.ChangePermissions|FileSystemRights.TakeOwnership;
  foreach(FileSystemAccessRule r in acl.GetAccessRules(true,true,typeof(SecurityIdentifier)))
   if(r.AccessControlType==AccessControlType.Allow&&(r.PropagationFlags&PropagationFlags.InheritOnly)==0&&!Trusted((SecurityIdentifier)r.IdentityReference)&&(r.FileSystemRights&dangerous)!=0)throw new IOException("SMTP_ANCESTOR_ACCESS_DENIED");
 }
 void Exclusive(FileSystemSecurity a) {
  if(!sid.Equals(a.GetOwner(typeof(SecurityIdentifier)))||!a.AreAccessRulesProtected)throw new IOException("SMTP_PRIVATE_ACL_DENIED");
  var rules=a.GetAccessRules(true,true,typeof(SecurityIdentifier));if(rules.Count!=1)throw new IOException("SMTP_PRIVATE_ACL_DENIED");
  var r=(FileSystemAccessRule)rules[0];
  if(!sid.Equals(r.IdentityReference)||r.IsInherited||r.AccessControlType!=AccessControlType.Allow||r.FileSystemRights!=FileSystemRights.FullControl)throw new IOException("SMTP_PRIVATE_ACL_DENIED");
 }
 void CheckFile() {
  if((File.GetAttributes(FilePath)&(FileAttributes.Directory|FileAttributes.ReparsePoint))!=0)throw new IOException("SMTP_FILE_DENIED");
  Exclusive(new FileInfo(FilePath).GetAccessControl());
 }
 public bool Exists {get { if(!File.Exists(FilePath)){if(Directory.Exists(FilePath))throw new IOException("SMTP_FILE_DENIED");return false;}CheckFile();return true;}}
 public static void CheckCode(string file) {
  using(var s=new SamSmtpStore(false)) {
   string p=Path.GetDirectoryName(Path.GetFullPath(file));
   while(!String.IsNullOrEmpty(p)){s.Pin(p,false);p=Path.GetDirectoryName(p);}
   if((File.GetAttributes(file)&(FileAttributes.Directory|FileAttributes.ReparsePoint))!=0)throw new IOException("SMTP_CODE_DENIED");
   var a=new FileInfo(file).GetAccessControl();if(!s.Trusted((SecurityIdentifier)a.GetOwner(typeof(SecurityIdentifier))))throw new IOException("SMTP_CODE_DENIED");
   var mask=FileSystemRights.WriteData|FileSystemRights.AppendData|FileSystemRights.Delete|FileSystemRights.ChangePermissions|FileSystemRights.TakeOwnership;
   foreach(FileSystemAccessRule r in a.GetAccessRules(true,true,typeof(SecurityIdentifier)))
    if(r.AccessControlType==AccessControlType.Allow&&!s.Trusted((SecurityIdentifier)r.IdentityReference)&&(r.FileSystemRights&mask)!=0)throw new IOException("SMTP_CODE_DENIED");
  }
 }
 public byte[] Read() {
  CheckFile();using(var f=new FileStream(FilePath,FileMode.Open,FileAccess.Read,FileShare.Read)) {
   if(f.Length<1||f.Length>65536)throw new IOException("SMTP_FILE_DENIED");var b=new byte[(int)f.Length];int n=0;
   while(n<b.Length){int r=f.Read(b,n,b.Length-n);if(r==0)throw new IOException("SMTP_FILE_DENIED");n+=r;}return b;
  }
 }
 public void Write(byte[] cipher) {
  if(cipher==null||cipher.Length<1||cipher.Length>65536)throw new IOException("SMTP_FILE_DENIED");
  bool replace=Exists;string tmp=Path.Combine(directory,"smtp-"+Guid.NewGuid().ToString("N")+".tmp");
  var a=new FileSecurity();a.SetOwner(sid);a.SetAccessRuleProtection(true,false);a.AddAccessRule(new FileSystemAccessRule(sid,FileSystemRights.FullControl,AccessControlType.Allow));
  try {
   using(var f=new FileStream(tmp,FileMode.CreateNew,FileSystemRights.ReadData|FileSystemRights.WriteData|FileSystemRights.ReadPermissions,FileShare.None,4096,FileOptions.WriteThrough,a)){f.Write(cipher,0,cipher.Length);f.Flush(true);}
   Exclusive(new FileInfo(tmp).GetAccessControl());if(replace){CheckFile();File.Replace(tmp,FilePath,null);}else File.Move(tmp,FilePath);CheckFile();
  }finally{if(File.Exists(tmp))File.Delete(tmp);}
 }
 public void Dispose(){foreach(var h in pins)h.Dispose();pins.Clear();}
}
'@
}

function Assert-SmtpConsole {
    foreach ($base in @('HKCU:\Software\Policies\Microsoft\Windows\PowerShell','HKLM:\Software\Policies\Microsoft\Windows\PowerShell','HKLM:\Software\WOW6432Node\Policies\Microsoft\Windows\PowerShell')) {
        foreach ($p in @(@('Transcription','EnableTranscripting'),@('ScriptBlockLogging','EnableScriptBlockLogging'),@('ModuleLogging','EnableModuleLogging'))) {
            $ruta=Join-Path $base $p[0]
            if(Test-Path -LiteralPath $ruta){$a=Get-ItemProperty -LiteralPath $ruta -Name $p[1] -ErrorAction Stop;if($a.($p[1]) -eq 1){throw 'SMTP_CONSOLE_DENIED'}}
        }
    }
}
function Convert-SmtpTemporary([Security.SecureString]$Value) {
    $ptr=[IntPtr]::Zero
    try{$ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($Value);return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)}
    finally{if($ptr -ne [IntPtr]::Zero){[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)}}
}
function Assert-SmtpMetro([string]$Base) {
    $u=[Uri]$Base
    if($u.Scheme -cne 'exp' -or $u.Port -ne 8081 -or $u.AbsolutePath -cne '/--/reset' -or $u.Query -or $u.Fragment -or $u.UserInfo){throw 'SMTP_METRO_DENIED'}
    # Solo manifest en un IPv4 LAN propio del PC, nunca origen elegido por una peticion HTTP anonima.
    $ip=[Net.IPAddress]::Parse($u.Host)
    if($ip.AddressFamily -ne [Net.Sockets.AddressFamily]::InterNetwork -or $u.Host -notmatch '^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)'){throw 'SMTP_METRO_DENIED'}
    $assigned=@(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop|Where-Object {$_.IPAddress -ceq $u.Host -and $_.AddressState -eq 'Preferred'})
    if($assigned.Count -ne 1){throw 'SMTP_METRO_DENIED'}
    $net=Get-NetConnectionProfile -InterfaceIndex $assigned[0].InterfaceIndex -ErrorAction Stop
    if($net.NetworkCategory -ne 'Private'){throw 'SMTP_METRO_DENIED'}
    $listener=@(Get-NetTCPConnection -State Listen -LocalPort 8081 -ErrorAction Stop|Where-Object {$_.LocalAddress -in @($u.Host,'0.0.0.0','::')})
    if($listener.Count -ne 1){throw 'SMTP_METRO_DENIED'}
    $p=Get-CimInstance Win32_Process -Filter ('ProcessId='+$listener[0].OwningProcess) -ErrorAction Stop
    $o=Invoke-CimMethod -InputObject $p -MethodName GetOwnerSid -ErrorAction Stop
    if($p.Name -ine 'node.exe' -or -not $p.CommandLine -or $p.CommandLine -notmatch 'Frontend-SamProject' -or
       $o.Sid -ne [Security.Principal.WindowsIdentity]::GetCurrent().User.Value){throw 'SMTP_METRO_OWNER_DENIED'}
}
function Resolve-SmtpInstalledScripts([string]$LibraryDirectory) {
    $directory=[IO.Path]::GetFullPath($LibraryDirectory)
    $tree=Split-Path $directory -Parent
    $publication=Split-Path $tree -Parent
    if((Split-Path $directory -Leaf) -cne 'scripts'){throw 'SMTP_LIBRARY_LOCATION_DENIED'}
    if((Split-Path $tree -Leaf) -ceq 'tree' -and (Split-Path $publication -Leaf) -ceq 'publicacion-20261211'){
        $artifacts=Split-Path $publication -Parent
        if((Split-Path $artifacts -Leaf) -cne '.artifacts'){throw 'SMTP_LIBRARY_LOCATION_DENIED'}
        return Join-Path (Split-Path $artifacts -Parent) 'scripts'
    }
    # Biblioteca ya instalada: no inferir otra raiz ni usar cwd/env/argv como fallback.
    return $directory
}
function Invoke-SmtpHelper([string]$Action,[string]$InputJson,[switch]$InstalledCode) {
    $psi=[Diagnostics.ProcessStartInfo]::new();$child=$null
    try {
        $psi.FileName=(Get-Command node.exe -CommandType Application).Source
        $helperDirectory=$PSScriptRoot
        if($InstalledCode){$helperDirectory=Resolve-SmtpInstalledScripts $PSScriptRoot}
        $psi.Arguments='"'+(Join-Path $helperDirectory 'smtp-runtime.cjs')+'" '+$Action
        $psi.UseShellExecute=$false;$psi.CreateNoWindow=$true;$psi.RedirectStandardInput=$true;$psi.RedirectStandardOutput=$true;$psi.RedirectStandardError=$true
        $psi.EnvironmentVariables.Clear()
        foreach($k in @('SystemRoot','WINDIR','COMSPEC','PATH')){$v=[Environment]::GetEnvironmentVariable($k,'Process');if($null -ne $v){$psi.EnvironmentVariables[$k]=$v}}
        $child=[Diagnostics.Process]::new();$child.StartInfo=$psi
        if(-not $child.Start()){throw 'SMTP_HELPER_DENIED'}
        $child.StandardInput.Write($InputJson);$child.StandardInput.Close()
        $output=$child.StandardOutput.ReadToEnd();$discard=$child.StandardError.ReadToEnd();$child.WaitForExit()
        if($child.ExitCode -ne 0 -or $output -cne 'SMTP_OK'){throw 'SMTP_HELPER_DENIED'}
    }finally{$InputJson=$null;$output=$null;$discard=$null;$psi.EnvironmentVariables.Clear();if($null -ne $child){$child.Dispose()}}
}
function Read-SmtpRuntimeVariables {
    $store=$null;$cipher=$null;$plain=$null;$json=$null;$data=$null
    try {
        $store=[SamSmtpStore]::new($false)
        if(-not $store.Exists){return $null}
        $installedDirectory=Resolve-SmtpInstalledScripts $PSScriptRoot
        foreach($f in @('smtp-runtime.cjs','smtp-runtime-store.ps1','smtp-runtime-config.cjs','groq-custodia.ps1')){[SamSmtpStore]::CheckCode((Join-Path $installedDirectory $f))}
        Invoke-SmtpHelper 'integridad' '{}' -InstalledCode
        $cipher=$store.Read()
        $plain=[Security.Cryptography.ProtectedData]::Unprotect($cipher,[Text.Encoding]::UTF8.GetBytes('samproject-smtp-rf03-v1'),[Security.Cryptography.DataProtectionScope]::CurrentUser)
        $json=[Text.Encoding]::UTF8.GetString($plain)
        Invoke-SmtpHelper 'validar' $json -InstalledCode
        $data=ConvertFrom-Json -InputObject $json
        return @{SMTP_CONFIG_SOURCE='SHARED';SMTP_HOST='smtp-relay.brevo.com';SMTP_PORT='587';SMTP_SECURE='false';
            SMTP_USER=[string]$data.login;SMTP_PASS=[string]$data.clave;SMTP_FROM=[string]$data.from;FRONTEND_URL=[string]$data.frontend;
            RF03_CORREO_ENABLED='true';RF21_CORREO_ENABLED='false';RF21_CORREO_SCHEDULER_ENABLED='false'}
    }finally{if($plain){[Array]::Clear($plain,0,$plain.Length)};if($cipher){[Array]::Clear($cipher,0,$cipher.Length)};$json=$null;$data=$null;if($store){$store.Dispose()}}
}
function Add-SmtpRuntimeEnvironment($ProcessInfo,[Collections.IDictionary]$Generation) {
    # Sin tocar claves IA: exige el egreso ya OFF; no redefine JWT ni DB.
    $vars=$null
    try {
        $ProcessInfo.EnvironmentVariables['RF03_CORREO_ENABLED']='false'
        $ProcessInfo.EnvironmentVariables['RF21_CORREO_ENABLED']='false'
        $ProcessInfo.EnvironmentVariables['RF21_CORREO_SCHEDULER_ENABLED']='false'
        $vars=Read-SmtpRuntimeVariables
        if($null -ne $vars){
            if($Generation['SAM_GROQ_EGRESO_APROBADO'] -cne 'false'){throw 'SMTP_REQUIERE_GROQ_OFF'}
            foreach($k in $vars.Keys){$ProcessInfo.EnvironmentVariables[$k]=[string]$vars[$k]}
        }
    }finally{if($null -ne $vars){$vars.Clear()}}
}
