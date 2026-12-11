param([ValidateSet('Seal','Open','Check')][string]$Action='Check')
$ErrorActionPreference='Stop'
try {
  $root=Join-Path (Split-Path $PSScriptRoot -Parent) '.artifacts\qa-invitaciones-protegida'
  $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
  if(!(Test-Path -LiteralPath $root)) {
    if($Action -ne 'Seal'){throw 'DENIED'}
    $a=New-Object Security.AccessControl.DirectorySecurity
    $a.SetOwner($sid);$a.SetAccessRuleProtection($true,$false)
    $r=New-Object Security.AccessControl.FileSystemAccessRule($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow');$a.AddAccessRule($r)
    [IO.Directory]::CreateDirectory($root,$a)|Out-Null
  }
  $p=$root
  while($p){if((Get-Item -LiteralPath $p).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'DENIED'};$p=Split-Path $p -Parent}
  $acl=Get-Acl -LiteralPath $root
  if(!$acl.AreAccessRulesProtected -or $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $sid.Value){throw 'DENIED'}
  foreach($f in @(Get-Item -LiteralPath $root)+@(Get-ChildItem -LiteralPath $root -Force)){
    if($f.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'DENIED'}
    $a=Get-Acl -LiteralPath $f.FullName
    if($a.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $sid.Value){throw 'DENIED'}
    foreach($r in $a.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){if($r.IdentityReference.Value -ne $sid.Value -or $r.AccessControlType -ne 'Allow'){throw 'DENIED'}}
  }
  if($Action -eq 'Check'){[Console]::Out.Write('PASS');exit 0}
  Add-Type -AssemblyName System.Security
  $file=Join-Path $root 'receptor.dpapi';$entropy=[Text.Encoding]::UTF8.GetBytes('SamProject-QA-Invitaciones-v1')
  if($Action -eq 'Seal'){
    if(Test-Path -LiteralPath $file){throw 'DENIED'}
    $b=[Text.Encoding]::UTF8.GetBytes([Console]::In.ReadToEnd())
    try {
      $c=[Security.Cryptography.ProtectedData]::Protect($b,$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser)
      [IO.File]::WriteAllBytes($file,$c)
      $again=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($file),$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser)
      if([Convert]::ToBase64String($again)-cne[Convert]::ToBase64String($b)){throw 'DENIED'}
      [Console]::Out.Write('SEALED_AND_ROUNDTRIP_VERIFIED')
    }finally{[Array]::Clear($b,0,$b.Length)}
  }else{
    $b=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($file),$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser)
    try{[Console]::Out.Write([Text.Encoding]::UTF8.GetString($b))}finally{[Array]::Clear($b,0,$b.Length)}
  }
}catch{[Console]::Error.Write('QA_INVITACIONES_CUSTODIA_DENEGADA');exit 1}
