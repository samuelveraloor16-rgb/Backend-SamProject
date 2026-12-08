# Maintenance-only helpers. DATA parser must already be loaded. No server execution,
# credentials, argv output, ACL access/change, SQL, grants or service operations.
function ConvertTo-RestoreExecutablePath {
    param($Value)
    if ($Value -isnot [string] -or $Value -match '[\\/]$') { throw 'ExecutablePathAmbiguous' }
    return ConvertTo-RestoreDataPath $Value
}

function ConvertTo-RestoreProcessPolicy {
    param($Policy)
    $keys = @('SchemaVersion','ExecutablePath','LaunchReference','Sha256','Sha256ApprovalReference','OwnerSid','OwnerReference')
    if ($Policy -isnot [Collections.IDictionary] -or $Policy.Count -ne $keys.Count) { throw 'ExpectedProcessPolicyInvalid' }
    foreach ($key in $keys) { if (@($Policy.Keys) -cnotcontains $key) { throw 'ExpectedProcessPolicyInvalid' } }
    if ($Policy.SchemaVersion -isnot [int] -or $Policy.SchemaVersion -ne 1) { throw 'ExpectedProcessPolicyInvalid' }
    $canonical = ConvertTo-RestoreExecutablePath $Policy.ExecutablePath
    # Source-pinned installation; private pg_restore tools are a different distribution.
    if ($canonical -cne 'C:\POSTGRESQL\BIN\POSTGRES.EXE') { throw 'ExpectedInstallationNotAuthorized' }
    if ($Policy.OwnerSid -isnot [string] -or $Policy.OwnerSid -cnotmatch '^S-1-5-21-\d+-\d+-\d+-\d+$') { throw 'ExpectedOwnerSidMissing' }
    foreach ($key in @('LaunchReference','OwnerReference')) {
        if ($Policy[$key] -isnot [string] -or [string]::IsNullOrWhiteSpace($Policy[$key])) { throw 'ExpectedProcessPolicyInvalid' }
    }
    if ($Policy.Sha256 -isnot [string] -or $Policy.Sha256 -notmatch '^[a-fA-F0-9]{64}$' -or
        $Policy.Sha256ApprovalReference -isnot [string] -or [string]::IsNullOrWhiteSpace($Policy.Sha256ApprovalReference)) {
        throw 'ExpectedExecutableHashNotApproved'
    }
    return [pscustomobject]@{ executable=$canonical; sha256=$Policy.Sha256.ToUpperInvariant(); ownerSid=$Policy.OwnerSid;
        digestReference=$Policy.Sha256ApprovalReference; launchReference=$Policy.LaunchReference; ownerReference=$Policy.OwnerReference }
}

function Get-RestoreExecutableChain {
    param([string]$File)
    $chain = @()
    for ($cursor = $File; ; $cursor = [IO.Directory]::GetParent($cursor).FullName) {
        $item = Get-Item -LiteralPath $cursor -Force -ErrorAction Stop
        $chain += [pscustomobject]@{
            path=[IO.Path]::GetFullPath($cursor).Replace('/','\').ToUpperInvariant()
            canonical=[IO.Path]::GetFullPath($item.FullName).Replace('/','\').ToUpperInvariant()
            directory=[bool]$item.PSIsContainer; reparse=[bool]($item.Attributes -band [IO.FileAttributes]::ReparsePoint)
        }
        if ($null -eq [IO.Directory]::GetParent($cursor)) { break }
    }
    return ,$chain
}

function Assert-RestoreExecutableChain {
    param($Chain, [string]$File)
    $expected = @()
    for ($cursor = $File; ; $cursor = [IO.Directory]::GetParent($cursor).FullName) {
        $expected += [IO.Path]::GetFullPath($cursor).Replace('/','\').ToUpperInvariant()
        if ($null -eq [IO.Directory]::GetParent($cursor)) { break }
    }
    if ($null -eq $Chain -or @($Chain).Count -ne $expected.Count) { throw 'ExecutableChainInvalid' }
    for ($i=0; $i -lt $expected.Count; $i++) {
        $item = $Chain[$i]
        if ($item.path -cne $expected[$i] -or $item.canonical -cne $expected[$i] -or
            $item.directory -isnot [bool] -or $item.directory -ne ($i -ne 0) -or
            $item.reparse -isnot [bool] -or $item.reparse) { throw 'ExecutableChainInvalid' }
    }
}

function Read-RestoreProcessPolicy {
    # Fixed nonsecret, restricted PowerShell data file; duplicate keys/code rejected by importer.
    $file = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'restore-process-policy.psd1'))
    $before = Get-RestoreExecutableChain $file
    Assert-RestoreExecutableChain $before $file
    $policy = Import-PowerShellDataFile -LiteralPath $file -ErrorAction Stop
    $after = Get-RestoreExecutableChain $file
    Assert-RestoreExecutableChain $after $file
    return $policy
}

function ConvertTo-RestoreProcessSnapshot {
    param($Process, [int]$ExpectedPid)
    if ($null -eq $Process -or @($Process).Count -ne 1 -or
        ($Process.ProcessId -isnot [int] -and $Process.ProcessId -isnot [uint32]) -or
        $Process.ProcessId -ne $ExpectedPid -or $ExpectedPid -le 0 -or
        $Process.Name -cne 'postgres.exe' -or $Process.CreationDate -isnot [DateTime] -or
        $Process.CreationDate -eq [DateTime]::MinValue -or $Process.CreationDate.Kind -eq [DateTimeKind]::Unspecified) { throw 'ProcessSnapshotInvalid' }
    return [pscustomobject]@{ pid=$Process.ProcessId; name=$Process.Name;
        executable=(ConvertTo-RestoreExecutablePath $Process.ExecutablePath);
        createdUtc=$Process.CreationDate.ToUniversalTime().ToString('o',[Globalization.CultureInfo]::InvariantCulture) }
}

function Get-RestoreProcessOwnerMetadata {
    param($Process)
    try {
        $owner = Invoke-CimMethod -InputObject $Process -MethodName GetOwnerSid -ErrorAction Stop
        if ($null -eq $owner -or @($owner).Count -ne 1 -or
            ($owner.ReturnValue -isnot [uint32] -and $owner.ReturnValue -isnot [int]) -or $owner.ReturnValue -ne 0 -or
            $owner.Sid -isnot [string] -or $owner.Sid -cnotmatch '^S-1-\d+(?:-\d+)+$') {
            return [pscustomobject]@{ accredited=$false; sid=$null; reason='OwnerSidNotAccredited' }
        }
        return [pscustomobject]@{ accredited=$true; sid=$owner.Sid; reason='OwnerSidRead' }
    } catch {
        # No username, file owner, privilege elevation or alternate method fallback.
        return [pscustomobject]@{ accredited=$false; sid=$null; reason='OwnerSidNotAccredited' }
    }
}

function Open-RestoreExecutableIdentity {
    param([string]$File)
    $stream = $null
    try {
        $chain = Get-RestoreExecutableChain $File
        Assert-RestoreExecutableChain $chain $File
        # Deny write/delete sharing while hashing and bracketing the process/owner snapshots.
        $stream = [IO.File]::Open($File,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
        $algorithm = [Security.Cryptography.SHA256]::Create()
        try { $digest = [BitConverter]::ToString($algorithm.ComputeHash($stream)).Replace('-','') }
        finally { $algorithm.Dispose() }
        $item = Get-Item -LiteralPath $File -Force -ErrorAction Stop
        return [pscustomobject]@{ lease=$stream; canonical=(ConvertTo-RestoreExecutablePath $item.FullName);
            sha256=$digest; bytes=$stream.Length; modifiedTicks=$item.LastWriteTimeUtc.Ticks.ToString();
            createdTicks=$item.CreationTimeUtc.Ticks.ToString(); chain=$chain }
    } catch {
        if ($null -ne $stream) { $stream.Dispose() }
        throw 'ExecutableMetadataUnavailable'
    }
}

function Get-RestoreProcessIdentity {
    param($Process, [int]$ExpectedPid)
    $result = [ordered]@{ ok=$false; reason='ProcessIdentityNotAccredited'; expected=$null;
        before=$null; after=$null; ownerBefore=$null; ownerAfter=$null; file=$null }
    $file = $null
    try {
        # No observed process/file may enroll its own expected path, SID or digest.
        $policy = ConvertTo-RestoreProcessPolicy (Read-RestoreProcessPolicy)
        $result.expected = $policy
        $before = ConvertTo-RestoreProcessSnapshot $Process $ExpectedPid
        $result.before = $before
        if ($before.executable -cne $policy.executable) { throw 'ProcessExecutablePathMismatch' }
        $file = Open-RestoreExecutableIdentity $policy.executable
        Assert-RestoreExecutableChain $file.chain $policy.executable
        if ($file.lease -isnot [IO.Stream] -or -not $file.lease.CanRead -or -not $file.lease.CanSeek -or $file.lease.CanWrite -or
            $file.lease.Length -ne $file.bytes -or $file.canonical -cne $policy.executable -or $file.sha256 -isnot [string] -or
            $file.sha256 -cne $policy.sha256 -or ($file.bytes -isnot [long] -and $file.bytes -isnot [int]) -or
            $file.bytes -le 0 -or $file.modifiedTicks -isnot [string] -or $file.createdTicks -isnot [string] -or
            $file.modifiedTicks -notmatch '^\d+$' -or $file.createdTicks -notmatch '^\d+$') { throw 'ExecutableIdentityMismatch' }
        $result.file = [pscustomobject]@{ canonical=$file.canonical; sha256=$file.sha256; bytes=$file.bytes;
            modifiedTicks=$file.modifiedTicks; createdTicks=$file.createdTicks }
        $owner = Get-RestoreProcessOwnerMetadata $Process
        $result.ownerBefore = $owner
        if (-not $owner.accredited) { throw 'OwnerSidNotAccredited' }
        if ($owner.sid -cne $policy.ownerSid) { throw 'ProcessOwnerSidMismatch' }
        # Fresh CIM snapshot, not a historic PID. Detect PID reuse or changed executable.
        $again = @(Get-CimInstance Win32_Process -Filter "ProcessId=$ExpectedPid" -Property ProcessId,Name,ExecutablePath,CreationDate -ErrorAction Stop)
        if ($again.Count -ne 1) { throw 'ProcessSnapshotInvalid' }
        $after = ConvertTo-RestoreProcessSnapshot $again[0] $ExpectedPid
        $result.after = $after
        foreach ($key in @('pid','name','executable','createdUtc')) {
            if ($before.$key -cne $after.$key) { throw 'ProcessChangedDuringIdentityRead' }
        }
        $ownerAfter = Get-RestoreProcessOwnerMetadata $again[0]
        $result.ownerAfter = $ownerAfter
        if (-not $ownerAfter.accredited) { throw 'OwnerSidNotAccredited' }
        if ($ownerAfter.sid -cne $policy.ownerSid) { throw 'ProcessOwnerSidMismatch' }
        $chainAfter = Get-RestoreExecutableChain $policy.executable
        Assert-RestoreExecutableChain $chainAfter $policy.executable
        $itemAfter = Get-Item -LiteralPath $policy.executable -Force -ErrorAction Stop
        if ($itemAfter.Length -ne $file.bytes -or $itemAfter.LastWriteTimeUtc.Ticks.ToString() -cne $file.modifiedTicks -or
            $itemAfter.CreationTimeUtc.Ticks.ToString() -cne $file.createdTicks) { throw 'ExecutableChangedDuringIdentityRead' }
        $result.ok=$true; $result.reason='ExecutableDigestAndOwnerAccredited'
    } catch {
        $known=@('ExpectedProcessPolicyInvalid','ExpectedInstallationNotAuthorized','ExpectedOwnerSidMissing',
            'ExpectedExecutableHashNotApproved','ExecutableChainInvalid','ProcessSnapshotInvalid','ProcessExecutablePathMismatch',
            'ExecutableMetadataUnavailable','ExecutableIdentityMismatch','OwnerSidNotAccredited','ProcessOwnerSidMismatch',
            'ProcessChangedDuringIdentityRead','ExecutableChangedDuringIdentityRead','NotLocalAbsolutePath','AmbiguousDataPath','ExecutablePathAmbiguous')
        if ($known -ccontains $_.Exception.Message) { $result.reason=$_.Exception.Message }
        $result.ok=$false
    } finally {
        if ($null -ne $file -and $null -ne $file.lease) { $file.lease.Dispose() }
    }
    return [pscustomobject]$result
}
