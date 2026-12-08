# Pure functions only: no files, environment, OS process queries or subprocesses.
# Windows CRT quote/backslash rules (argv[0] has its own pathname rules):
# https://learn.microsoft.com/en-us/cpp/c-language/parsing-c-command-line-arguments
# Unlike the permissive CRT, an unclosed quote is deliberately rejected.
function Split-RestoreWindowsCommandLine {
    param($CommandLine)
    if ($CommandLine -isnot [string] -or [string]::IsNullOrWhiteSpace($CommandLine) -or
        $CommandLine -match '[\x00-\x08\x0a-\x1f\x7f]') { throw 'InvalidCommandLine' }
    if ($CommandLine[0] -eq ' ' -or $CommandLine[0] -eq "`t") { throw 'AmbiguousExecutable' }
    $result = [Collections.Generic.List[string]]::new()
    $i = 0
    while ($i -lt $CommandLine.Length) {
        $word = [Text.StringBuilder]::new()
        $quoted = $false
        $first = $result.Count -eq 0
        while ($i -lt $CommandLine.Length) {
            $c = $CommandLine[$i]
            if (-not $quoted -and ($c -eq ' ' -or $c -eq "`t")) { break }
            $slashes = 0
            if (-not $first) {
                while ($i -lt $CommandLine.Length -and $CommandLine[$i] -eq '\') { $slashes++; $i++ }
                if ($slashes -gt 0) {
                    if ($i -lt $CommandLine.Length -and $CommandLine[$i] -eq '"') {
                        [void]$word.Append(('\' * [int][Math]::Floor($slashes / 2)))
                        if ($slashes % 2 -eq 1) { [void]$word.Append('"'); $i++; continue }
                    } else { [void]$word.Append(('\' * $slashes)); continue }
                }
            }
            if ($CommandLine[$i] -eq '"') {
                if (-not $first -and $quoted -and $i + 1 -lt $CommandLine.Length -and $CommandLine[$i + 1] -eq '"') {
                    [void]$word.Append('"'); $i += 2
                } else { $quoted = -not $quoted; $i++ }
            } else { [void]$word.Append($CommandLine[$i]); $i++ }
        }
        if ($quoted) { throw 'MalformedQuoting' }
        $result.Add($word.ToString())
        while ($i -lt $CommandLine.Length -and ($CommandLine[$i] -eq ' ' -or $CommandLine[$i] -eq "`t")) { $i++ }
    }
    if ($result.Count -eq 0 -or $result[0].Length -eq 0) { throw 'MissingExecutable' }
    return ,$result.ToArray()
}

function ConvertTo-RestoreDataPath {
    param($Value)
    # Drive-absolute local paths ONLY. No UNC/device namespaces, ADS, dot segments,
    # Win32 trailing-dot/space aliases, wildcards or duplicate internal separators.
    if ($Value -isnot [string] -or $Value -notmatch '^[A-Za-z]:[\\/]') { throw 'NotLocalAbsolutePath' }
    $p = $Value.Replace('/', '\')
    if ($p.Substring(2) -match '[:<>"|?*\x00-\x1f\x7f]' -or $p.Substring(3).Contains('\\')) { throw 'AmbiguousDataPath' }
    $parts = $p.Substring(3).TrimEnd('\').Split('\')
    foreach ($part in $parts) {
        if ($part.Length -eq 0 -or $part -eq '.' -or $part -eq '..' -or $part -match '[. ]$' -or
            $part -match '^(?i:CON|PRN|AUX|NUL|COM[1-9\u00b9\u00b2\u00b3]|LPT[1-9\u00b9\u00b2\u00b3])(?:\.|$)') { throw 'AmbiguousDataPath' }
    }
    # GetFullPath is lexical only. Ancestor/no-reparse checks remain in verifyHost.
    return [IO.Path]::GetFullPath($p).TrimEnd('\').ToUpperInvariant()
}

function Get-RestoreDataArgumentMetadata {
    param($CommandLine, $ExpectedData)
    $r = [ordered]@{ ok=$false; reason='DataArgumentParserError'; expectedNormalized=$null; observedNormalized=$null }
    try {
        $r.expectedNormalized = ConvertTo-RestoreDataPath $ExpectedData
        $arguments = Split-RestoreWindowsCommandLine $CommandLine
        $values = [Collections.Generic.List[string]]::new()
        # PostgreSQL 18 postmaster.c uses getopt(..."B:bC:c:D:d:EeFf:h:ijk:lN:OPp:r:S:sTt:W:-:").
        # src/port/getopt.c accepts both attached and separate required arguments.
        # --pgdata is NOT a postgres alias: --name=value is a GUC assignment.
        # References: github.com/postgres/postgres/blob/REL_18_STABLE/src/backend/postmaster/postmaster.c
        #             github.com/postgres/postgres/blob/REL_18_STABLE/src/port/getopt.c
        $withValue = 'BCcDdfhkNprStW'
        $withoutValue = 'bEeFijlOPsT'
        for ($i = 1; $i -lt $arguments.Count; $i++) {
            $token = $arguments[$i]
            if ($token -ceq '--') {
                if ($i -ne $arguments.Count - 1) { throw 'UnexpectedPositionalArgument' }
                break
            }
            if ($token.StartsWith('--')) {
                $eq = $token.IndexOf('=')
                $name = if ($eq -ge 0) { $token.Substring(2, $eq - 2) } else { $token.Substring(2) }
                $key = $name.Replace('-', '_').ToLowerInvariant()
                if ($key -eq 'pgdata') { throw 'UnsupportedPgdataAlias' }
                if ($key -eq 'data_directory') { throw 'ConflictingDataSelector' }
                if ($eq -lt 3 -or $eq -eq $token.Length - 1 -or $name -notmatch '^[A-Za-z_][A-Za-z0-9_.-]*$') { throw 'UnsupportedOptionSyntax' }
                continue
            }
            if (-not $token.StartsWith('-') -or $token.Length -lt 2) { throw 'UnexpectedPositionalArgument' }
            for ($j = 1; $j -lt $token.Length; $j++) {
                $option = [string]$token[$j]
                if ($withValue.Contains($option)) {
                    if ($j + 1 -lt $token.Length) { $value = $token.Substring($j + 1) }
                    else {
                        $i++
                        if ($i -ge $arguments.Count -or $arguments[$i].Length -eq 0 -or $arguments[$i].StartsWith('-')) { throw 'MissingOptionValue' }
                        $value = $arguments[$i]
                    }
                    if ($option -ceq 'D') {
                        $values.Add($value)
                        if ($values.Count -gt 1) { throw 'DuplicateDataArgument' }
                    }
                    if ($option -ceq 'c') {
                        $eq = $value.IndexOf('=')
                        if ($eq -lt 1) { throw 'UnsupportedOptionSyntax' }
                        $name = $value.Substring(0, $eq).Trim().Replace('-', '_').ToLowerInvariant()
                        if ($name -eq 'data_directory' -or $name -eq 'pgdata') { throw 'ConflictingDataSelector' }
                    }
                    break
                } elseif (-not $withoutValue.Contains($option)) { throw 'UnsupportedOptionSyntax' }
            }
        }
        if ($values.Count -ne 1) { throw 'MissingDataArgument' }
        $r.observedNormalized = ConvertTo-RestoreDataPath $values[0]
        $r.ok = [string]::Equals($r.expectedNormalized, $r.observedNormalized, [StringComparison]::Ordinal)
        $r.reason = if ($r.ok) { 'ExactCanonicalDataMatch' } else { 'DifferentDataDirectory' }
    } catch {
        # Only known constant reason codes; never command line, argv, env or raw errors.
        $known = @('InvalidCommandLine','AmbiguousExecutable','MalformedQuoting','MissingExecutable',
            'NotLocalAbsolutePath','AmbiguousDataPath','UnexpectedPositionalArgument','UnsupportedPgdataAlias',
            'ConflictingDataSelector','UnsupportedOptionSyntax','MissingOptionValue','DuplicateDataArgument','MissingDataArgument')
        if ($known -ccontains $_.Exception.Message) { $r.reason = $_.Exception.Message }
        $r.ok = $false
    }
    return [pscustomobject]$r
}
