'use strict';
// Fixtures ONLY. No real argv/env/process metadata, credentials, PG or harness run().
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { verifyHost } = require('./restore-backup-isolated.cjs');
const EXPECTED = 'C:\\Fixture Root\\Sandbox\\postgres-data';
const NORMAL = EXPECTED.toUpperCase();
const ROOT = path.resolve(__dirname, '..');
const DATA = path.join(ROOT, '.expo-go-sandbox-b679e217', 'postgres-data');
const exe = '"C:\\Fixture Tools\\postgres.exe"';
const forward = EXPECTED.replaceAll('\\', '/');
const quoted = `"${EXPECTED}"`;
const cases = [];
function fixture(label, command, reason = 'ExactCanonicalDataMatch', expected = EXPECTED) {
  cases.push({ label, command, expected, reason });
}
fixture('separate quoted with spaces', `${exe} -D ${quoted}`);
fixture('attached quoted', `${exe} -D${quoted}`);
fixture('quoted option token', `${exe} "-D" ${quoted}`);
fixture('separate slash and Windows case', `${exe} -D "${forward.toLowerCase()}"`);
fixture('attached slash', `${exe} -D"${forward}" -h 127.0.0.1 -p55432`);
fixture('attached without spaces', 'postgres.exe -DC:/Fixture/data', 'ExactCanonicalDataMatch', 'C:\\Fixture\\data');
fixture('separate without spaces', 'postgres.exe -D C:\\Fixture\\data', 'ExactCanonicalDataMatch', 'C:\\Fixture\\data');
fixture('Windows Unicode local path', 'postgres.exe -D "C:/Fixture \u00c1rbol/data"', 'ExactCanonicalDataMatch', 'C:\\Fixture \u00c1rbol\\data');
fixture('quoted fragments CRT', `${exe} -D"C:\\Fixture Root"\\Sandbox\\postgres-data`);
fixture('quoted trailing backslash doubled CRT', `${exe} -D "${EXPECTED}\\\\"`);
fixture('unquoted trailing slash', `${exe} -D"${forward}/"`);
fixture('tab delimiters', `${exe}\t-D\t${quoted}\t-p\t55432`);
fixture('other options do not expose fake selector', `${exe} -c "application_name=-Dfake" -hlocalhost -p55432 -D${quoted}`);
fixture('short getopt bundle', `${exe} -FD${quoted}`);
fixture('end options after D', `${exe} -D${quoted} --`);
fixture('missing', `${exe} -p55432`, 'MissingDataArgument');
fixture('incomplete', `${exe} -D`, 'MissingOptionValue');
fixture('empty', `${exe} -D ""`, 'MissingOptionValue');
fixture('option confused as value', `${exe} -D -p55432`, 'MissingOptionValue');
fixture('empty option token', `${exe} -D${quoted} -`, 'UnexpectedPositionalArgument');
fixture('same duplicate', `${exe} -D${quoted} -D${quoted}`, 'DuplicateDataArgument');
fixture('different duplicate', `${exe} -D${quoted} -DC:/Other`, 'DuplicateDataArgument');
fixture('bundled duplicate', `${exe} -D${quoted} -FD${quoted}`, 'DuplicateDataArgument');
fixture('D inside another option value not selector', `${exe} -c "name=-D${forward}"`, 'MissingDataArgument');
fixture('D inside executable not selector', `"C:\\Fixture -D Tools\\postgres.exe" -p55432`, 'MissingDataArgument');
fixture('lowercase d is debug, not DATA', `${exe} -d${quoted}`, 'MissingDataArgument');
fixture('selector after end options', `${exe} -- -D${quoted}`, 'UnexpectedPositionalArgument');
fixture('swallowed value ambiguous', `${exe} -h -D${quoted}`, 'MissingOptionValue');
fixture('unquoted space splits data', `${exe} -D ${EXPECTED}`, 'UnexpectedPositionalArgument');
fixture('other directory', `${exe} -DC:/Other`, 'DifferentDataDirectory');
fixture('similar prefix suffix', `${exe} -D"${EXPECTED}-other"`, 'DifferentDataDirectory');
fixture('parent only', `${exe} -D"C:/Fixture Root/Sandbox"`, 'DifferentDataDirectory');
fixture('child only', `${exe} -D"${EXPECTED}/child"`, 'DifferentDataDirectory');
fixture('contains expected only in config', `${exe} -DC:/Other -c "application_name=${forward}"`, 'DifferentDataDirectory');
fixture('relative', `${exe} -D postgres-data`, 'NotLocalAbsolutePath');
fixture('drive relative', `${exe} -DC:postgres-data`, 'NotLocalAbsolutePath');
fixture('root relative', `${exe} -D\\postgres-data`, 'NotLocalAbsolutePath');
fixture('UNC', `${exe} -D\\\\server\\share\\data`, 'NotLocalAbsolutePath');
fixture('device namespace', `${exe} -D\\\\?\\C:\\Fixture\\data`, 'NotLocalAbsolutePath');
fixture('device dot namespace', `${exe} -D\\\\.\\C:\\Fixture\\data`, 'NotLocalAbsolutePath');
fixture('dotdot into same expected', `${exe} -D"C:/Fixture Root/Sandbox/other/../postgres-data"`, 'AmbiguousDataPath');
fixture('dot into same expected', `${exe} -D"C:/Fixture Root/Sandbox/./postgres-data"`, 'AmbiguousDataPath');
fixture('dotdot escape', `${exe} -D"${forward}/../../Other"`, 'AmbiguousDataPath');
fixture('trailing dot alias', `${exe} -D"${EXPECTED}."`, 'AmbiguousDataPath');
fixture('trailing space alias', `${exe} -D"${EXPECTED} "`, 'AmbiguousDataPath');
fixture('double separator', `${exe} -D"C:/Fixture Root//Sandbox/postgres-data"`, 'AmbiguousDataPath');
fixture('ADS', `${exe} -D"${EXPECTED}:stream"`, 'AmbiguousDataPath');
fixture('wildcard', `${exe} -D"${EXPECTED}*"`, 'AmbiguousDataPath');
fixture('reserved path segment', `${exe} -DC:/Fixture/NUL/data`, 'AmbiguousDataPath');
fixture('reserved superscript device alias', `${exe} -DC:/Fixture/COM\u00b9/data`, 'AmbiguousDataPath');
fixture('unclosed quote', `${exe} -D "${EXPECTED}`, 'MalformedQuoting');
fixture('escaped closing quote is not close', `${exe} -D "${EXPECTED}\\"`, 'MalformedQuoting');
fixture('backslash escapes opening quote, not a valid quoted path', `${exe} -DC:\\"Fixture Root"\\Sandbox\\postgres-data`, 'MalformedQuoting');
fixture('literal quote from odd backslash', `${exe} -D "C:\\Fixture\\a\\\"b"`, 'AmbiguousDataPath');
fixture('double quotes inside quoted path literal', `${exe} -D "C:\\Fixture\\a""b"`, 'AmbiguousDataPath');
fixture('single quotes not Windows quotes', `${exe} -D '${forward}'`, 'UnexpectedPositionalArgument');
fixture('line break', `${exe} -D${quoted}\n`, 'InvalidCommandLine');
fixture('NUL', `${exe} -D${quoted}\0`, 'InvalidCommandLine');
fixture('empty command line', '', 'InvalidCommandLine');
fixture('null command line', null, 'InvalidCommandLine');
fixture('nonstring command line', { fixture: true }, 'InvalidCommandLine');
fixture('empty executable', `"" -D${quoted}`, 'MissingExecutable');
fixture('leading space', ` ${exe} -D${quoted}`, 'AmbiguousExecutable');
fixture('pgdata equals not supported by postgres', `${exe} --pgdata="${EXPECTED}"`, 'UnsupportedPgdataAlias');
fixture('pgdata separate not supported by postgres', `${exe} --pgdata ${quoted}`, 'UnsupportedPgdataAlias');
fixture('contradictory pgdata alias', `${exe} -D${quoted} --pgdata=C:/Other`, 'UnsupportedPgdataAlias');
fixture('same pgdata alias still rejected', `${exe} -D${quoted} --pgdata=${quoted}`, 'UnsupportedPgdataAlias');
fixture('contradictory GUC selector', `${exe} -D${quoted} --data-directory=C:/Other`, 'ConflictingDataSelector');
fixture('same GUC selector still ambiguous', `${exe} -D${quoted} -c "data_directory=${forward}"`, 'ConflictingDataSelector');
fixture('GUC selector attached c', `${exe} -D${quoted} -cDATA-DIRECTORY=C:/Other`, 'ConflictingDataSelector');
fixture('GUC selector underscore', `${exe} -D${quoted} --data_directory=C:/Other`, 'ConflictingDataSelector');
fixture('long incomplete option', `${exe} -D${quoted} --work-mem`, 'UnsupportedOptionSyntax');
fixture('unknown short option', `${exe} -D${quoted} -X`, 'UnsupportedOptionSyntax');
fixture('malformed expected path', `${exe} -D${quoted}`, 'NotLocalAbsolutePath', null);
fixture('collector harness fixture', `${exe} -D"${DATA.replaceAll('\\', '/')}"`, 'ExactCanonicalDataMatch', DATA);

// Microsoft CRT examples, with a synthetic argv[0] prepended. Real parser, not a replica.
const parsing = [
  ['postgres.exe "a b c" d e', ['postgres.exe', 'a b c', 'd', 'e']],
  [String.raw`postgres.exe "ab\"c" "\\" d`, ['postgres.exe', 'ab"c', '\\', 'd']],
  [String.raw`postgres.exe a\\\b d"e f"g h`, ['postgres.exe', String.raw`a\\\b`, 'de fg', 'h']],
  [String.raw`postgres.exe a\\\"b c d`, ['postgres.exe', String.raw`a\"b`, 'c', 'd']],
  [String.raw`postgres.exe a\\\\"b c" d e`, ['postgres.exe', String.raw`a\\b c`, 'd', 'e']],
  ['"C:\\Fixture Tools\\postgres.exe" "" tail', ['C:\\Fixture Tools\\postgres.exe', '', 'tail']],
];
const script = String.raw`
$ErrorActionPreference='Stop'
try {
  [Console]::InputEncoding=[Text.UTF8Encoding]::new($false)
  [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
  . (Join-Path (Get-Location).Path 'scripts\restore-data-argument.ps1')
  $fixtures = [Console]::In.ReadToEnd() | ConvertFrom-Json
  $tokens=$null; $parseErrors=$null
  $collectorAst=[Management.Automation.Language.Parser]::ParseFile((Join-Path (Get-Location).Path 'scripts\restore-backup-metadata.ps1'),[ref]$tokens,[ref]$parseErrors)
  if ($parseErrors.Count -ne 0) { throw 'Collector syntax failed' }
  $assignments=@($collectorAst.FindAll({param($a) $a -is [Management.Automation.Language.AssignmentStatementAst] -and $a.Left.Extent.Text -ceq '$dataArgument'},$true))
  if ($assignments.Count -ne 1) { throw 'Missing real collector assignment' }
  $call=$assignments[0].Right.PipelineElements[0]
  if ($call.GetCommandName() -cne 'Get-RestoreDataArgumentMetadata') { throw 'Wrong collector helper' }
  $invokeCollectorCall=[scriptblock]::Create($call.Extent.Text)
  $tables=@($collectorAst.FindAll({param($a) $a -is [Management.Automation.Language.HashtableAst]},$true))
  $flagExpressions=@(foreach($table in $tables) { foreach($pair in $table.KeyValuePairs) {
    if($pair.Item1.Extent.Text -ceq 'dataArgumentMatches') { $pair.Item2.Extent.Text }
  } })
  if($flagExpressions.Count -ne 1 -or $flagExpressions[0] -cne '$dataArgument.ok') { throw 'Wrong collector DATA flag' }
  $invokeCollectorFlag=[scriptblock]::Create($flagExpressions[0])
  $flags=[Collections.Generic.List[object]]::new()
  $results=@(foreach($f in $fixtures.metadata) {
    $proc=[pscustomobject]@{CommandLine=$f.command}; $data=$f.expected
    $dataArgument=& $invokeCollectorCall
    $flags.Add((& $invokeCollectorFlag))
    $dataArgument
  })
  $parsed=@(foreach($f in $fixtures.parsing) { ,(Split-RestoreWindowsCommandLine $f) })
  # A forced unknown parser error must be sanitized by the REAL metadata helper.
  function Split-RestoreWindowsCommandLine { throw 'FIXTURE_PRIVATE_DO_NOT_ECHO' }
  $errorResult=Get-RestoreDataArgumentMetadata -CommandLine 'postgres.exe -D C:/Fixture/data' -ExpectedData 'C:/Fixture/data'
  [ordered]@{results=$results; flags=$flags.ToArray(); parsed=$parsed; errorResult=$errorResult; collectorCallExercised=$true} | ConvertTo-Json -Depth 12 -Compress
} catch {
  [Console]::Error.WriteLine('Fixture-only parser test failed; raw streams suppressed')
  exit 1
}
`;
let output;
beforeAll(() => {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    cwd: ROOT, input: JSON.stringify({ metadata: cases, parsing: parsing.map(x => x[0]) }),
    encoding: 'utf8', windowsHide: true, timeout: 30000, maxBuffer: 1024 * 1024,
  });
  expect(r.error).toBeUndefined(); expect(r.signal).toBeNull(); expect(r.status).toBe(0);
  output = JSON.parse(r.stdout.replace(/^\uFEFF/, ''));
}, 40000);
test.each(cases.map((c, i) => [c.label, c, i]))('%s (real collector call + pure parser)', (_label, c, i) => {
  const result = output.results[i];
  expect(result.reason).toBe(c.reason);
  expect(result.ok).toBe(c.reason === 'ExactCanonicalDataMatch');
  expect(output.flags[i]).toBe(result.ok);
  expect(Object.keys(result).sort()).toEqual(['ok', 'reason', 'expectedNormalized', 'observedNormalized'].sort());
  if (result.ok) {
    expect(result.observedNormalized).toBe(result.expectedNormalized);
    if (c.expected === EXPECTED) expect(result.expectedNormalized).toBe(NORMAL);
  }
});
test.each(parsing.map((p, i) => [i, p[1]]))('Windows CRT fixture %i quote/backslash semantics', (i, expected) => {
  expect(output.parsed[i]).toEqual(expected);
});
test('unknown errors fail closed without echoing input/error details', () => {
  expect(output.errorResult).toEqual({ ok: false, reason: 'DataArgumentParserError',
    expectedNormalized: 'C:\\FIXTURE\\DATA', observedNormalized: null });
  expect(JSON.stringify(output)).not.toContain('FIXTURE_PRIVATE_DO_NOT_ECHO');
  expect(output.collectorCallExercised).toBe(true);
});
function hostFixture() {
  const chain = [];
  for (let p = DATA;; p = path.dirname(p)) {
    chain.push({ path: p, canonical: p, directory: true, reparse: false });
    if (path.dirname(p) === p) break;
  }
  const dataArgument = output.results.at(-1);
  // Identity double only: DATA regression fixtures do not attest real OS permissions.
  const expected = { executable: 'C:\\POSTGRESQL\\BIN\\POSTGRES.EXE', sha256: 'A'.repeat(64), ownerSid: 'S-1-5-21-1-2-3-1001' };
  const snapshot = { pid: 1234, name: 'postgres.exe', executable: expected.executable, createdUtc: '2026-12-01T00:00:00.0000000Z' };
  const owner = { accredited: true, sid: expected.ownerSid };
  const processIdentity = { ok: true, expected, before: snapshot, after: { ...snapshot },
    file: { canonical: expected.executable, sha256: expected.sha256 }, ownerBefore: owner, ownerAfter: { ...owner } };
  return { chain, pid: 1234, processName: 'postgres.exe', executable: 'C:\\PostgreSQL\\bin\\postgres.exe', processIdentity,
    pidData: DATA, pidPort: '55432', pidStatus: 'ready', dataArgumentMatches: dataArgument.ok, dataArgument,
    listeners: [{ address: '127.0.0.1', port: 55432, pid: 1234 }],
    sameProcessListeners: [{ address: '127.0.0.1', port: 55432, pid: 1234 }] };
}
test('real verifyHost accepts normalized DATA fixture and logs normalized diagnostics', () => {
  const log = jest.fn();
  expect(() => verifyHost(hostFixture(), log)).not.toThrow();
  expect(log).toHaveBeenCalledWith('host.dataArgument', output.results.at(-1));
});
test('DATA failure is logged before real guard throws; no raw command line emitted', () => {
  const m = hostFixture(); m.dataArgument = output.results[cases.findIndex(c => c.label === 'other directory')];
  m.dataArgumentMatches = m.dataArgument.ok;
  const log = jest.fn();
  expect(() => verifyHost(m, log)).toThrow('Guard failed');
  expect(log.mock.calls.at(-2)).toEqual(['host.dataArgument', m.dataArgument]);
  expect(log.mock.calls.at(-1)[1]).toMatchObject({ guard: 'host.currentProcess', expected: true, observed: false });
  expect(JSON.stringify(log.mock.calls)).not.toContain('CommandLine');
});
test.each(['reparse', 'pidData', 'pidPort', 'ready', 'PID string', 'PID zero', 'processName', 'executable', 'listener', 'LAN'])('preserves active guard: %s', kind => {
  const m = hostFixture();
  if (kind === 'reparse') m.chain[0].reparse = true;
  if (kind === 'pidData') m.pidData = 'C:\\Fixture\\Other';
  if (kind === 'pidPort') m.pidPort = '5432';
  if (kind === 'ready') m.pidStatus = 'starting';
  if (kind === 'PID string') m.pid = '1234';
  if (kind === 'PID zero') m.pid = 0;
  if (kind === 'processName') m.processName = 'wrapper.exe';
  if (kind === 'executable') m.executable = null;
  if (kind === 'listener') m.listeners[0].pid = 9999;
  if (kind === 'LAN') m.sameProcessListeners[0].address = '0.0.0.0';
  expect(() => verifyHost(m, () => {})).toThrow('Guard failed');
});
