$ErrorActionPreference = 'Stop'
# Metadata only: no Get-Content, credential deserialization, ACL mutation or SQL.
try {
    $private = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\.expo-go-sandbox-b679e217\private'))
    $target = Join-Path $private 'credentials.json'
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $chain = @()
    $cursor = $target
    while ($true) {
        $item = Get-Item -LiteralPath $cursor -Force
        $chain += [ordered]@{
            path = $cursor
            canonicalPath = $item.FullName
            reparsePoint = [bool]($item.Attributes -band [IO.FileAttributes]::ReparsePoint)
            isDirectory = [bool]$item.PSIsContainer
        }
        $parent = [IO.Directory]::GetParent($cursor)
        if ($null -eq $parent) { break }
        $cursor = $parent.FullName
    }
    # Refuse redirections before requesting any ACL from the destination.
    if (@($chain | Where-Object { $_.reparsePoint -or $_.path -cne $_.canonicalPath }).Count -ne 0) {
        throw 'Unsafe metadata'
    }
    function Read-AclMetadata([string]$p) {
        $item = Get-Item -LiteralPath $p -Force
        $a = Get-Acl -LiteralPath $p
        [ordered]@{
            path = $p
            canonicalPath = $item.FullName
            ownerSid = $a.GetOwner([Security.Principal.SecurityIdentifier]).Value
            protected = $a.AreAccessRulesProtected
            rules = @($a.Access | ForEach-Object {
                [ordered]@{
                    sid = $_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value
                    accessType = [string]$_.AccessControlType
                    rights = [int]$_.FileSystemRights
                    isInherited = [bool]$_.IsInherited
                    inheritanceFlags = [int]$_.InheritanceFlags
                    propagationFlags = [int]$_.PropagationFlags
                }
            })
        }
    }
    [ordered]@{ currentUserSid = $sid; chain = $chain
        directory = (Read-AclMetadata $private); file = (Read-AclMetadata $target)
    } | ConvertTo-Json -Depth 8 -Compress
} catch {
    [Console]::Error.WriteLine('Credential custody metadata query failed')
    exit 1
}
