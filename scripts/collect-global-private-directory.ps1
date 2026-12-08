param([Parameter(Mandatory=$true)][string]$Directory, [string]$LeafFile)
$ErrorActionPreference = 'Stop'
try {
  $sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  $chain = @()
  $p = [System.IO.Path]::GetFullPath($Directory)
  while ($true) {
    $item = Get-Item -LiteralPath $p -Force
    if (-not $item.PSIsContainer) { throw 'Directory required' }
    $acl = Get-Acl -LiteralPath $p
    $rules = @($acl.GetAccessRules($true, $true, [System.Security.Principal.SecurityIdentifier]) | ForEach-Object {
      @{sid=$_.IdentityReference.Value; type=$_.AccessControlType.ToString(); rights=[int]$_.FileSystemRights;
        inherited=$_.IsInherited; inheritance=[int]$_.InheritanceFlags; propagation=[int]$_.PropagationFlags}
    })
    $chain += @{path=$item.FullName; reparse=(($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0);
      owner=$acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Value; protected=$acl.AreAccessRulesProtected; rules=$rules}
    $parent = [System.IO.Directory]::GetParent($p)
    if ($null -eq $parent) { break }
    $p = $parent.FullName
  }
  $result = @{sid=$sid; chain=$chain}
  if ($LeafFile) {
    if ([System.IO.Path]::GetFileName($LeafFile) -ne $LeafFile) { throw 'Leaf required' }
    $item = Get-Item -LiteralPath ([IO.Path]::Combine($Directory, $LeafFile)) -Force
    if ($item.PSIsContainer) { throw 'File required' }
    $acl = Get-Acl -LiteralPath $item.FullName
    $rules = @($acl.GetAccessRules($true, $true, [System.Security.Principal.SecurityIdentifier]) | ForEach-Object {
      @{sid=$_.IdentityReference.Value; type=$_.AccessControlType.ToString(); rights=[int]$_.FileSystemRights;
        inherited=$_.IsInherited; inheritance=[int]$_.InheritanceFlags; propagation=[int]$_.PropagationFlags}
    })
    $result.file = @{path=$item.FullName; reparse=(($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0);
      owner=$acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Value; protected=$acl.AreAccessRulesProtected; rules=$rules}
  }
  $result | ConvertTo-Json -Depth 8 -Compress
} catch { [Console]::Error.WriteLine('Private directory metadata unavailable'); exit 1 }
