'use strict';
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { verifyHost } = require('./restore-backup-isolated.cjs');
const ROOT = path.resolve(__dirname, '..');
const DATA = path.join(ROOT, '.expo-go-sandbox-b679e217', 'postgres-data');
const EXE = 'C:\\POSTGRESQL\\BIN\\POSTGRES.EXE';
const SID = 'S-1-5-21-1-2-3-1001'; // Synthetic fixture, not a real owner lookup.
const START = '2026-12-01T00:00:00.0000000Z';
const MODIFIED = '2026-11-01T00:00:00.0000000Z';
function chain() {
  return [EXE, 'C:\\POSTGRESQL\\BIN', 'C:\\POSTGRESQL', 'C:\\'].map((p, i) => ({
    path: p, canonical: p, directory: i !== 0, reparse: false,
  }));
}
function fixture() {
  const process = { ProcessId: 1234, Name: 'postgres.exe', ExecutablePath: 'C:\\PostgreSQL\\bin\\postgres.exe', CreationDate: START };
  return { pid: 1234, policy: { SchemaVersion: 1, ExecutablePath: 'C:\\PostgreSQL\\bin\\postgres.exe',
    LaunchReference: 'fixture-independent-startup-procedure', Sha256: 'A'.repeat(64),
    Sha256ApprovalReference: 'fixture-independent-approved-distribution-manifest', OwnerSid: SID, OwnerReference: 'fixture-approved-custodian' },
    process, after: { ...process }, owner: { ReturnValue: 0, Sid: SID }, ownerAfter: { ReturnValue: 0, Sid: SID },
    file: { canonical: EXE, sha256: 'A'.repeat(64), bytes: 64 },
    chain: chain(), chainAfter: chain(), itemBytes: 64, created: MODIFIED, modified: MODIFIED,
  };
}
const cases = [];
function add(label, mutate = () => {}, reason = 'ExecutableDigestAndOwnerAccredited') {
  const f = fixture(); mutate(f); cases.push({ label, ...f, reason });
}
add('approved executable digest and exact process owner PASS');
add('Windows separators and case equivalent', f => {
  f.process.ExecutablePath = 'c:/postgresql/BIN/postgres.exe'; f.after.ExecutablePath = 'C:/POSTGRESQL/bin/POSTGRES.EXE';
});
add('wrong executable same basename', f => { f.process.ExecutablePath = 'C:/Other/postgres.exe'; }, 'ProcessExecutablePathMismatch');
add('private tools distribution is not server expectation', f => { f.process.ExecutablePath = 'C:/Private/tools/pgsql/bin/postgres.exe'; }, 'ProcessExecutablePathMismatch');
add('similar installation prefix', f => { f.process.ExecutablePath = 'C:/PostgreSQL-other/bin/postgres.exe'; }, 'ProcessExecutablePathMismatch');
add('relative executable', f => { f.process.ExecutablePath = 'postgres.exe'; }, 'NotLocalAbsolutePath');
add('executable trailing slash ambiguous', f => { f.process.ExecutablePath += '/'; }, 'ExecutablePathAmbiguous');
add('executable dotdot alias rejected', f => { f.process.ExecutablePath = 'C:/Other/../PostgreSQL/bin/postgres.exe'; }, 'AmbiguousDataPath');
add('missing executable', f => { delete f.process.ExecutablePath; }, 'ExecutablePathAmbiguous');
add('reparse executable/symlink', f => { f.chain[0].reparse = true; }, 'ExecutableChainInvalid');
add('reparse ancestor/junction', f => { f.chain[1].reparse = true; }, 'ExecutableChainInvalid');
add('canonical redirect', f => { f.chain[0].canonical = 'C:\\OTHER\\POSTGRES.EXE'; }, 'ExecutableChainInvalid');
add('missing chain metadata', f => { f.chain.pop(); }, 'ExecutableChainInvalid');
add('null file metadata', f => { f.file = null; }, 'ExecutableChainInvalid');
add('wrong file digest', f => { f.file.sha256 = 'B'.repeat(64); }, 'ExecutableIdentityMismatch');
add('missing file digest', f => { delete f.file.sha256; }, 'ExecutableIdentityMismatch');
add('wrong file canonical path', f => { f.file.canonical = 'C:\\OTHER\\POSTGRES.EXE'; }, 'ExecutableIdentityMismatch');
add('file length contradicts locked stream', f => { f.file.bytes = 65; }, 'ExecutableIdentityMismatch');
add('missing read lease', f => { f.noLease = true; }, 'ExecutableIdentityMismatch');
add('writable lease is not read-only', f => { f.writableLease = true; }, 'ExecutableIdentityMismatch');
add('binary read denied', f => { f.openDenied = true; }, 'ExecutableMetadataUnavailable');
add('chain replaced by reparse during check', f => { f.chainAfter[1].reparse = true; }, 'ExecutableChainInvalid');
add('file last-write changed', f => { f.modifiedAfter = '2026-11-02T00:00:00Z'; }, 'ExecutableChangedDuringIdentityRead');
add('file size changed', f => { f.itemBytes = 65; }, 'ExecutableChangedDuringIdentityRead');
add('other process owner SID', f => { f.owner.Sid = 'S-1-5-21-1-2-3-9999'; }, 'ProcessOwnerSidMismatch');
add('same username different SID must fail', f => { f.owner.Sid = 'S-1-5-21-9-8-7-1001'; f.owner.User = 'same-user'; }, 'ProcessOwnerSidMismatch');
add('username is never a SID fallback', f => { f.owner = { ReturnValue: 0, User: 'same-user' }; }, 'OwnerSidNotAccredited');
add('GetOwnerSid access denied result', f => { f.owner.ReturnValue = 2; }, 'OwnerSidNotAccredited');
add('GetOwnerSid method exception', f => { f.ownerDenied = true; }, 'OwnerSidNotAccredited');
add('GetOwnerSid null', f => { f.owner = null; }, 'OwnerSidNotAccredited');
add('owner result missing status', f => { delete f.owner.ReturnValue; }, 'OwnerSidNotAccredited');
add('owner return value string is ambiguous', f => { f.owner.ReturnValue = '0'; }, 'OwnerSidNotAccredited');
add('contradictory/multiple owner results', f => { f.owner = [f.owner, f.ownerAfter]; }, 'OwnerSidNotAccredited');
add('owner changed after process requery', f => { f.ownerAfter.Sid = 'S-1-5-21-1-2-3-9999'; }, 'ProcessOwnerSidMismatch');
add('owner after inaccessible', f => { f.ownerAfter.ReturnValue = 2; }, 'OwnerSidNotAccredited');
add('initial PID mismatch', f => { f.process.ProcessId = 9999; }, 'ProcessSnapshotInvalid');
add('PID must be number, not string', f => { f.process.ProcessId = '1234'; }, 'ProcessSnapshotInvalid');
add('missing creation timestamp', f => { f.process.CreationDate = null; }, 'ProcessSnapshotInvalid');
add('invalid creation timestamp', f => { f.process.CreationDate = 'invalid-fixture-date'; }, 'ProcessSnapshotInvalid');
add('ambiguous creation timezone', f => { f.process.CreationDate = '2026-12-01T00:00:00'; }, 'ProcessSnapshotInvalid');
add('wrong process name', f => { f.process.Name = 'wrapper.exe'; }, 'ProcessSnapshotInvalid');
add('PID reused creation changed', f => { f.after.CreationDate = '2026-12-02T00:00:00Z'; }, 'ProcessChangedDuringIdentityRead');
add('executable changed after CIM requery', f => { f.after.ExecutablePath = 'C:/Other/postgres.exe'; }, 'ProcessChangedDuringIdentityRead');
add('after PID contradicts requested PID', f => { f.after.ProcessId = 9999; }, 'ProcessSnapshotInvalid');
add('process disappeared', f => { f.after = null; }, 'ProcessSnapshotInvalid');
add('ambiguous multiple process results', f => { f.after = [f.after, f.process]; }, 'ProcessSnapshotInvalid');
add('CIM requery denied', f => { f.cimDenied = true; }, 'ProcessIdentityNotAccredited');
add('missing independent baseline blocks before file/owner queries', f => { f.policy.Sha256 = null; }, 'ExpectedExecutableHashNotApproved');
add('missing baseline approval reference', f => { f.policy.Sha256ApprovalReference = null; }, 'ExpectedExecutableHashNotApproved');
add('wrong expected installation cannot self-approve', f => { f.policy.ExecutablePath = 'C:/Other/postgres.exe'; f.process.ExecutablePath = f.policy.ExecutablePath; }, 'ExpectedInstallationNotAuthorized');
add('missing expected owner', f => { f.policy.OwnerSid = null; }, 'ExpectedOwnerSidMissing');
add('username as expected owner rejected', f => { f.policy.OwnerSid = 'same-user'; }, 'ExpectedOwnerSidMissing');
add('ambiguous policy extra field', f => { f.policy.observedHashFallback = true; }, 'ExpectedProcessPolicyInvalid');
add('policy load denied', f => { f.policyDenied = true; }, 'ProcessIdentityNotAccredited');

const script = String.raw`
$ErrorActionPreference='Stop'
try {
  [Console]::InputEncoding=[Text.UTF8Encoding]::new($false); [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
  . (Join-Path (Get-Location).Path 'scripts\restore-data-argument.ps1')
  . (Join-Path (Get-Location).Path 'scripts\restore-process-identity.ps1')
  $fixtures=[Console]::In.ReadToEnd() | ConvertFrom-Json
  $tokens=$null; $errors=$null
  $ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path (Get-Location).Path 'scripts\restore-backup-metadata.ps1'),[ref]$tokens,[ref]$errors)
  if($errors.Count) { throw 'Collector parse failed' }
  $assignment=@($ast.FindAll({param($a) $a -is [Management.Automation.Language.AssignmentStatementAst] -and $a.Left.Extent.Text -ceq '$processIdentity'},$true))
  if($assignment.Count -ne 1) { throw 'Missing real collector call' }
  $call=$assignment[0].Right.PipelineElements[0]
  if($call.GetCommandName() -cne 'Get-RestoreProcessIdentity') { throw 'Wrong collector helper' }
  $invokeCollector=[scriptblock]::Create($call.Extent.Text)
  function Fixture-Date($value) {
    if($null -eq $value) { return $null }
    try { return [DateTime]::Parse($value,[Globalization.CultureInfo]::InvariantCulture,[Globalization.DateTimeStyles]::RoundtripKind) }
    catch { return $value }
  }
  function Fixture-Process($value) {
    if($null -eq $value) { return $null }
    $value.CreationDate=Fixture-Date $value.CreationDate
    return $value
  }
  # Read-only doubles only; no production OS/file collector is called.
  function Read-RestoreProcessPolicy {
    if($f.policyDenied) { throw 'FIXTURE_PRIVATE_ERROR' }
    $p=@{}; foreach($entry in $f.policy.PSObject.Properties) { $p[$entry.Name]=$entry.Value }; return $p
  }
  function Open-RestoreExecutableIdentity($File) {
    $script:opens++
    if($f.openDenied) { throw 'ExecutableMetadataUnavailable' }
    if($null -eq $f.file) { return $null }
    $script:lease=[IO.MemoryStream]::new([byte[]]::new(64),[bool]$f.writableLease)
    return [pscustomobject]@{lease=$(if($f.noLease){$null}else{$script:lease}); canonical=$f.file.canonical;
      sha256=$f.file.sha256; bytes=$f.file.bytes; chain=$f.chain;
      modifiedTicks=(Fixture-Date $f.modified).Ticks.ToString(); createdTicks=(Fixture-Date $f.created).Ticks.ToString()}
  }
  function Invoke-CimMethod($InputObject,$MethodName,$ErrorAction) {
    if($MethodName -cne 'GetOwnerSid') { throw 'Unexpected method' }
    $script:owners++
    if($f.ownerDenied) { throw [UnauthorizedAccessException]::new('FIXTURE_PRIVATE_ERROR') }
    if($script:owners -eq 1) { return $f.owner }; return $f.ownerAfter
  }
  function Get-CimInstance($ClassName,$Filter,$Property,$ErrorAction) {
    $script:queries++
    if($f.cimDenied) { throw [UnauthorizedAccessException]::new('FIXTURE_PRIVATE_ERROR') }
    if($ClassName -cne 'Win32_Process' -or $Filter -cne "ProcessId=$($f.pid)") { throw 'Wrong query' }
    if(@($Property) -contains 'CommandLine') { throw 'Unexpected argv query' }
    if($f.after -is [array]) { return @($f.after | ForEach-Object { Fixture-Process $_ }) }
    return Fixture-Process $f.after
  }
  function Get-RestoreExecutableChain($File) { return ,$f.chainAfter }
  function Get-Item($LiteralPath,[switch]$Force,$ErrorAction) {
    return [pscustomobject]@{ Length=$f.itemBytes; CreationTimeUtc=(Fixture-Date $f.created);
      LastWriteTimeUtc=(Fixture-Date $(if($f.modifiedAfter){$f.modifiedAfter}else{$f.modified})) }
  }
  $results=@(foreach($f in $fixtures) {
    $script:owners=0; $script:opens=0; $script:queries=0; $script:lease=$null
    $proc=Fixture-Process $f.process; $master=$f.pid
    $identity=& $invokeCollector
    # Production disposes returned leases. A deliberately missing fixture lease belongs to the test.
    $closed=($null -eq $script:lease -or -not $script:lease.CanRead)
    if($null -ne $script:lease) { $script:lease.Dispose() }
    [pscustomobject]@{ identity=$identity; ownerCalls=$script:owners; fileCalls=$script:opens; cimCalls=$script:queries; leaseClosed=$closed }
  })
  $pending=Import-PowerShellDataFile -LiteralPath (Join-Path (Get-Location).Path 'scripts\restore-process-policy.psd1')
  try { ConvertTo-RestoreProcessPolicy $pending | Out-Null; $pendingReason='UNEXPECTED_APPROVAL' }
  catch { $pendingReason=$_.Exception.Message }
  [ordered]@{results=$results; pendingReason=$pendingReason} | ConvertTo-Json -Depth 14 -Compress
} catch { [Console]::Error.WriteLine('Fixture identity test failed; raw error suppressed'); exit 1 }
`;
let output;
beforeAll(() => {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    cwd: ROOT, input: JSON.stringify(cases), encoding: 'utf8', windowsHide: true, timeout: 30000, maxBuffer: 2 * 1024 * 1024,
  });
  expect(r.error).toBeUndefined(); expect(r.signal).toBeNull(); expect(r.status).toBe(0);
  output = JSON.parse(r.stdout.replace(/^\uFEFF/, ''));
}, 40000);
test.each(cases.map((f, i) => [f.label, f, i]))('%s (real collector call, identity and owner logic)', (_label, f, i) => {
  const r = output.results[i];
  expect(r.identity.reason).toBe(f.reason);
  expect(r.identity.ok).toBe(f.reason === 'ExecutableDigestAndOwnerAccredited');
  if (!f.noLease) expect(r.leaseClosed).toBe(true);
  expect(JSON.stringify(r.identity)).not.toMatch(/FIXTURE_PRIVATE_ERROR|CommandLine|"User"/);
});
test('unapproved checked-in baseline is blocked, without automatic enrollment', () => {
  expect(output.pendingReason).toBe('ExpectedExecutableHashNotApproved');
  const r = output.results[cases.findIndex(f => f.label.startsWith('missing independent baseline'))];
  expect(r.fileCalls).toBe(0); expect(r.ownerCalls).toBe(0); expect(r.cimCalls).toBe(0);
});
function hostFixture() {
  const identity = JSON.parse(JSON.stringify(output.results[0].identity));
  const chain = [];
  for (let p = DATA;; p = path.dirname(p)) { chain.push({ path: p, canonical: p, directory: true, reparse: false }); if (path.dirname(p) === p) break; }
  return { chain, pid: 1234, pidData: DATA, pidPort: '55432', pidStatus: 'ready', processName: 'postgres.exe',
    executable: 'C:/PostgreSQL/bin/postgres.exe', dataArgumentMatches: true, dataArgument: { ok: true }, processIdentity: identity,
    listeners: [{ address: '127.0.0.1', port: 55432, pid: 1234 }], sameProcessListeners: [{ address: '127.0.0.1', port: 55432, pid: 1234 }] };
}
test('real verifyHost consumes approved helper fixture and logs identity', () => {
  const log = jest.fn(); const m = hostFixture();
  expect(() => verifyHost(m, log)).not.toThrow(); expect(log).toHaveBeenCalledWith('host.processIdentity', m.processIdentity);
});
test.each(['missing', 'not accredited', 'PID', 'path', 'ambiguous path', 'created', 'owner', 'digest', 'canonical'])('real verifyHost rejects contradictory identity: %s', field => {
  const m = hostFixture();
  if (field === 'missing') delete m.processIdentity;
  if (field === 'not accredited') m.processIdentity.ok = false;
  if (field === 'PID') m.processIdentity.before.pid = 9999;
  if (field === 'path') m.executable = 'C:/Other/postgres.exe';
  if (field === 'ambiguous path') m.executable = 'C:/Other/../PostgreSQL/bin/postgres.exe';
  if (field === 'created') m.processIdentity.after.createdUtc = 'changed';
  if (field === 'owner') m.processIdentity.ownerAfter.sid = 'S-1-5-21-9-8-7-1001';
  if (field === 'digest') m.processIdentity.file.sha256 = 'B'.repeat(64);
  if (field === 'canonical') m.processIdentity.file.canonical = 'C:\\OTHER\\POSTGRES.EXE';
  const log = jest.fn(); expect(() => verifyHost(m, log)).toThrow('Guard failed');
  expect(log.mock.calls.at(-1)[1]).toMatchObject({ guard: 'host.executableAndOwner', expected: true, observed: false });
});
