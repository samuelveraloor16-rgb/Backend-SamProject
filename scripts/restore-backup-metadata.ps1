param([ValidateSet('Receipt','Host')][string]$Phase = 'Receipt')
$ErrorActionPreference = 'Stop'
# Fixed metadata targets only. No credentials, ACL setters, service control or SQL.
try {
    $root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\.expo-go-sandbox-b679e217'))
    $receipts = 'C:\Users\samue\SamProject-private\G2_9\recibos'
    function Chain([string]$p) {
        $items = @()
        while ($true) {
            $i = Get-Item -LiteralPath $p -Force
            $items += [ordered]@{ path=$p; canonical=$i.FullName; directory=[bool]$i.PSIsContainer; reparse=[bool]($i.Attributes -band [IO.FileAttributes]::ReparsePoint) }
            $parent = [IO.Directory]::GetParent($p)
            if ($null -eq $parent) { break }
            $p = $parent.FullName
        }
        return $items
    }
    if ($Phase -eq 'Receipt') {
        $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
        $a = Get-Acl -LiteralPath $receipts
        [ordered]@{
            sid=$sid; chain=@(Chain $receipts); owner=$a.GetOwner([Security.Principal.SecurityIdentifier]).Value
            protected=$a.AreAccessRulesProtected; freeBytes=([IO.DriveInfo]::new('C:\')).AvailableFreeSpace
            rules=@($a.Access | ForEach-Object { [ordered]@{
                sid=$_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value
                type=[string]$_.AccessControlType; rights=[int]$_.FileSystemRights; inherited=[bool]$_.IsInherited
                inheritance=[int]$_.InheritanceFlags; propagation=[int]$_.PropagationFlags
            } })
        } | ConvertTo-Json -Depth 9 -Compress
    } else {
        $data = Join-Path $root 'postgres-data'
        $pidLines = [IO.File]::ReadAllLines((Join-Path $data 'postmaster.pid'))
        $master = [int]$pidLines[0]
        $listeners = @(Get-NetTCPConnection -State Listen -LocalPort 55432)
        $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$master"
        $samePid = @(Get-NetTCPConnection -State Listen -OwningProcess $master)
        . (Join-Path $PSScriptRoot 'restore-data-argument.ps1')
        . (Join-Path $PSScriptRoot 'restore-process-identity.ps1')
        $dataArgument = Get-RestoreDataArgumentMetadata -CommandLine $proc.CommandLine -ExpectedData $data
        $processIdentity = Get-RestoreProcessIdentity -Process $proc -ExpectedPid $master
        $pidLinesAfter = [IO.File]::ReadAllLines((Join-Path $data 'postmaster.pid'))
        foreach ($index in @(0,1,2,3,7)) {
            if ($pidLinesAfter.Length -le $index -or $pidLines.Length -le $index -or $pidLines[$index] -cne $pidLinesAfter[$index]) {
                $processIdentity.ok=$false; $processIdentity.reason='PostmasterIdentityChangedDuringRead'
            }
        }
        [ordered]@{
            chain=@(Chain $data); pid=$master; pidData=$pidLines[1]; pidPort=$pidLines[3]; pidStatus=$pidLines[7]
            executable=$proc.ExecutablePath; processName=$proc.Name
            processIdentity=$processIdentity
            dataArgumentMatches=$dataArgument.ok; dataArgument=$dataArgument
            listeners=@($listeners | ForEach-Object { [ordered]@{ address=$_.LocalAddress; port=$_.LocalPort; pid=$_.OwningProcess } })
            sameProcessListeners=@($samePid | ForEach-Object { [ordered]@{ address=$_.LocalAddress; port=$_.LocalPort; pid=$_.OwningProcess } })
        } | ConvertTo-Json -Depth 9 -Compress
    }
} catch {
    # Do not return exception messages or raw command lines.
    [Console]::Error.WriteLine('Restore metadata query failed; no fallback permitted')
    exit 1
}
