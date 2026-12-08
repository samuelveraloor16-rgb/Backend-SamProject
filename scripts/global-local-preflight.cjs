'use strict';
// Default NO_OP. Solo FS/custodia; no imports E2E, SQL, Prisma, PG, .env o claves.
const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const os = require('node:os');
const { createHash, randomUUID } = require('node:crypto');
const { spawnSync, fork } = require('node:child_process');
const { once } = require('node:events');
const BACKEND = path.resolve(__dirname, '..');
const NONCE = '7f0e7542fa3d41e89112b87b68a176db';
const EXPECTED_ROOT = `C:\\Users\\samue\\SamProject-private\\global-local-20261204T192228405Z-${NONCE}`;
const EXPECTED_SID = 'S-1-5-21-871035131-2588789623-1886727440-1001';
const HASH = b => createHash('sha256').update(b).digest('hex');
function fail(code, detail) { throw Object.assign(new Error(code), { code, detail }); }
function check(v, code, detail) { if (!v) fail(code, detail); }
function pathsFor(root) { return { root, gate: path.join(root, `gate-${NONCE}`), evidence: path.join(root, `evidence-${NONCE}`) }; }
function canonical(v) {
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map(k => [k, canonical(v[k])]));
  return v;
}
function errorInfo(e) {
  const r = {};
  for (const k of ['code', 'errno', 'syscall']) if (typeof e?.[k] === 'string' || typeof e?.[k] === 'number') r[k] = e[k];
  return r; // Sin stack/message/stderr ni contenido de ficheros.
}
function readJsonl(text) {
  check(Buffer.byteLength(text) <= 1024 * 1024 && text.endsWith('\n'), 'INCOMPLETE_JSONL');
  return text.split('\n').filter(Boolean).map(line => {
    const v = JSON.parse(line);
    check(v && typeof v === 'object' && !Array.isArray(v) && JSON.stringify(canonical(v)) === line, 'NONCANONICAL_JSONL');
    return v;
  });
}
function loadBarrier() {
  const dir = path.join(BACKEND, '.artifacts/operacion-global-harness');
  const receipt = JSON.parse(fs.readFileSync(path.join(dir, 'build-receipt.json'), 'utf8'));
  const modules = ['src/infraestructura/operacion-global/barrera-local-global', 'src/aplicacion/operacion-global/error-seguridad-global'];
  for (const name of modules) {
    const js = receipt.files.find(f => f.file.replaceAll('\\', '/') === `${name}.js`);
    const ts = receipt.sourceFiles.find(f => f.file.replaceAll('\\', '/') === `${name}.ts`);
    check(js && ts && HASH(fs.readFileSync(path.join(dir, js.file))) === js.sha256
      && HASH(fs.readFileSync(path.join(BACKEND, ts.file))) === ts.sha256, 'STALE_BARRIER_BUILD');
  }
  const collector = path.join(BACKEND, 'scripts/collect-global-private-directory.ps1');
  const support = receipt.supportFiles.find(f => f.file.replaceAll('\\', '/') === 'scripts/collect-global-private-directory.ps1');
  check(support && HASH(fs.readFileSync(collector)) === support.sha256, 'STALE_COLLECTOR');
  const api = require(path.join(dir, `${modules[0]}.js`));
  return { api, collector, sourceSha256: receipt.sourceFiles.find(f => f.file.replaceAll('\\', '/') === `${modules[0]}.ts`).sha256 };
}

/** SOLO explica la condicion rechazada. La decision es siempre del validador
 * REAL exportado, nunca de esta funcion ni de una interpretacion de ACL nueva.
 * No se reinterpreta CreateDirectories como TakeOwnership/Delete: se informa
 * el bitmask EXACTO aplicado actualmente, incluidos flags de propagacion. */
function explainAcl(m, directory, allowed) {
  if (!m || m.sid !== EXPECTED_SID) return { predicate: 'currentSID === expectedSID', expected: EXPECTED_SID, observed: m?.sid ?? null };
  const chain = [];
  for (let p = directory;; p = path.dirname(p)) { chain.push(p); if (p === path.dirname(p)) break; }
  if (!Array.isArray(m.chain) || m.chain.length !== chain.length) return { predicate: 'chain.length === ancestors.length', expected: chain.length, observed: m.chain?.length ?? null };
  const mask = 2 | 4 | 16 | 64 | 256 | 65536 | 262144 | 524288;
  for (const [i, c] of m.chain.entries()) {
    const scope = i === 0 ? 'FINAL_DIRECTORY' : 'ANCESTOR';
    if (!c || typeof c.path !== 'string' || c.path.toLowerCase() !== chain[i].toLowerCase()) return { diagnosticType: 'PATH_CHAIN_MISMATCH', scope, sourceKey: `collector.chain[${i}].path`, predicate: 'chain.path === expectedPath', expected: chain[i], observed: c?.path ?? null };
    if (c.reparse !== false) return { diagnosticType: 'REPARSE_NOT_EXCLUDED', scope, sourceKey: `collector.chain[${i}].reparse`, path: c.path, predicate: 'reparse === false', expected: false, observed: c.reparse ?? null };
    if (!allowed.includes(c.owner)) return { diagnosticType: 'OWNER_NOT_EXPLICITLY_TRUSTED', scope, sourceKey: `collector.chain[${i}].owner`, policyKey: 'custody.ancestorWriterSids', policyBinding: 'preflight: [expectedSID]; no implicit infrastructure SIDs', path: c.path, predicate: 'allowed.includes(ownerSID)', expected: allowed, observed: c.owner };
    if (!Array.isArray(c.rules)) return { path: c.path, predicate: 'Array.isArray(rules)', expected: true, observed: false };
    for (const [ruleIndex, r] of c.rules.entries()) {
      if (!['Allow', 'Deny'].includes(r.type) || !Number.isSafeInteger(r.rights)) return { path: c.path, predicate: 'valid ACE type/integer rights', expected: true, observed: false };
      if (r.type === 'Allow' && (r.rights & mask) !== 0 && !allowed.includes(r.sid)) return {
        diagnosticType: 'ACE_WRITER_NOT_EXPLICITLY_TRUSTED', scope, sourceKey: `collector.chain[${i}].rules[${ruleIndex}].sid`,
        policyKey: 'custody.ancestorWriterSids', policyBinding: 'preflight: [expectedSID]; no implicit infrastructure SIDs',
        path: c.path, predicate: 'Allow && (rights & writeMask) !== 0 => allowed.includes(sid)', expected: allowed,
        observed: { sid: r.sid, rights: r.rights, matchingBits: r.rights & mask, inheritance: r.inheritance, propagation: r.propagation },
      };
    }
    if (i === 0) {
      const r = c.rules[0];
      if (c.owner !== m.sid || c.protected !== true || c.rules.length !== 1 || !r || r.sid !== m.sid || r.type !== 'Allow'
        || r.rights !== 2032127 || r.inherited !== false || r.inheritance !== 3 || r.propagation !== 0) return {
        diagnosticType: 'FINAL_EXCLUSIVE_ACE_REQUIRED', scope, sourceKey: 'collector.chain[0]',
        path: c.path, predicate: 'exclusive protected owner ACE', expected: { owner: m.sid, protected: true, aceCount: 1, sid: m.sid, type: 'Allow', rights: 2032127, inherited: false, inheritance: 3, propagation: 0 },
        observed: { owner: c.owner, protected: c.protected, aceCount: c.rules.length, firstRule: r ?? null },
      };
    }
  }
  return { predicate: 'real validator accepted no inferred fallback', expected: 'PASS', observed: 'REJECTED' };
}
function productionDependencies(paths, sid) {
  check(process.platform === 'win32', 'WINDOWS_REQUIRED');
  const loaded = loadBarrier();
  const allowed = [sid]; // No argumento para ampliar confianza/grupos; no auto-whitelist.
  const custodia = new loaded.api.CustodiaWindowsGlobal(loaded.collector, allowed);
  return {
    paths, sid, api: loaded.api, allowlist: allowed, runtime: { node: process.version, platform: process.platform, osRelease: os.release(), osVersion: os.version(), pid: process.pid },
    sourceSha256: loaded.sourceSha256,
    collect(directory) {
      const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', loaded.collector, '-Directory', directory],
        { encoding: 'utf8', timeout: 15000, maxBuffer: 1024 * 1024, windowsHide: true });
      check(!r.error && r.status === 0 && !r.signal, 'COLLECTOR_FAILED', { expectedExit: 0, observedExit: r.status, os: errorInfo(r.error) });
      return JSON.parse(r.stdout.replace(/^\uFEFF/, ''));
    },
    verifyFile: f => custodia.verificarArchivo(f),
    barrier: () => new loaded.api.BarreraLocalGlobal(paths.gate, custodia, new loaded.api.SyncDirectorioGlobal()),
    syncDirectory: directory => new loaded.api.SyncDirectorioGlobal().sincronizar(directory),
    workers: () => runWorkers(paths, sid),
  };
}
async function custody(deps) {
  const checks = [];
  for (const directory of [deps.paths.root, deps.paths.gate, deps.paths.evidence]) {
    try { await deps.api.validarRutaLocalGlobal(directory); }
    catch (e) { fail('PATH_REJECTED', { path: directory, predicate: 'absolute canonical directory; no reparse in chain', expected: true, observed: false, os: errorInfo(e) }); }
    const m = await deps.collect(directory);
    check(m.sid === deps.sid, 'SID_MISMATCH', { expected: deps.sid, observed: m.sid });
    try { deps.api.validarAclDirectorioGlobal(m, directory, deps.allowlist); }
    catch { fail('ACL_REJECTED', explainAcl(m, directory, deps.allowlist)); }
    checks.push({ path: directory, status: 'PASS_REAL_VALIDATOR' });
  }
  return checks;
}
async function markerSnapshot(gate) {
  const names = (await fsp.readdir(gate)).sort();
  check(JSON.stringify(names) === JSON.stringify(['1.closed', 'one-shot.claim']), 'UNEXPECTED_GATE_FILES');
  const result = [];
  for (const name of names) {
    const s = await fsp.lstat(path.join(gate, name));
    check(s.isFile() && !s.isSymbolicLink() && s.nlink === 1 && s.size < 16384, 'MARKER_METADATA_REJECTED');
    const bytes = await fsp.readFile(path.join(gate, name)); const text = bytes.toString('utf8');
    check(text.endsWith('\n'), 'MARKER_INCOMPLETE');
    const rows = text.split('\n').filter(Boolean).map(line => JSON.parse(line));
    check(rows.length === 1 && rows[0].version === 1 && rows[0].estado === (name === '1.closed' ? 'CERRADA' : 'NO_REANUDAR'), 'MARKER_STATE_REJECTED');
    result.push({ name, sha256: HASH(bytes) });
  }
  return result;
}
async function exclusiveFile(file) {
  return fsp.open(file, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | (fs.constants.O_NOFOLLOW || 0), 0o600);
}
/** Dependencias inyectables SOLO tests por require; CLI siempre construye las
 * reales. No flags/env para fakes, ni cambio a ACL/sync ante fallo. */
async function probe(deps) {
  const report = { status: 'NO_ACREDITADO', phase: 'custody', fileSync: 'NOT_ATTEMPTED', directorySync: 'NOT_ATTEMPTED', processRestart: 'NOT_ATTEMPTED',
    powerLoss: 'NOT_TESTED', sql: 0, pgConnections: 0, evidencePath: null, runtime: deps.runtime };
  let handle;
  let receiptPath;
  const append = async data => { await handle.writeFile(JSON.stringify(canonical(data)) + '\n', 'utf8'); await handle.sync(); };
  try {
    report.custody = await custody(deps);
    check((await fsp.readdir(deps.paths.gate)).length === 0, 'GATE_NOT_EMPTY_NO_RESUME');
    report.phase = 'file';
    const testId = `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID()}`;
    receiptPath = path.join(deps.paths.evidence, `local-preflight-${testId}.jsonl`);
    handle = await exclusiveFile(receiptPath); report.evidencePath = receiptPath;
    await deps.verifyFile(receiptPath);
    await append({ phase: 'file', status: 'EXCLUSIVE_FILE_OPENED', testId, runtime: deps.runtime, barrierSourceSha256: deps.sourceSha256,
      probeScriptSha256: HASH(await fsp.readFile(__filename)), scope: 'LOCAL_FILES_ONLY_NO_PG_NO_POLICY_APPROVAL' });
    const again = await exclusiveFile(receiptPath).then(h => ({ h }), e => ({ e }));
    if (again.h) { await again.h.close(); fail('EXCLUSIVE_CREATE_NOT_ENFORCED'); }
    check(again.e?.code === 'EEXIST', 'EXCLUSIVE_REOPEN_WRONG_ERROR', errorInfo(again.e));
    readJsonl(await fsp.readFile(receiptPath, 'utf8'));
    report.fileSync = 'PASS_OS_FILE_SYNC_AND_LINE_REREAD';
    await append({ phase: 'file', status: report.fileSync, exclusiveReopen: 'EEXIST' });
    report.phase = 'directory';
    for (const directory of [deps.paths.evidence, deps.paths.gate]) {
      report.directoryUnderTest = directory;
      await deps.syncDirectory(directory); // Exacta SyncDirectorioGlobal en modo manual.
    }
    report.directorySync = 'PASS_OS_CALLS_NOT_POWERLOSS_PROOF'; delete report.directoryUnderTest;
    await append({ phase: 'directory', status: report.directorySync });
    report.phase = 'process';
    const workers = await deps.workers();
    check(workers.claimCreated === true && workers.terminated === true && workers.rejected === true
      && workers.beforeSha256 === workers.afterSha256 && workers.acquirePid !== workers.restartPid, 'RESTART_NOT_PROVEN');
    report.processRestart = 'PASS_SEPARATE_PROCESS_REJECTED_UNCHANGED_CLAIM';
    await append({ phase: 'process', status: report.processRestart, workers });
    report.phase = 'complete'; report.status = deps.testOnly === true ? 'SIMULATED_TEST_PASS_NO_PLATFORM_EVIDENCE' : 'PASS_LOCAL_ONLY_NO_POWERLOSS_CLAIM';
    await append({ phase: 'complete', status: report.status, noCleanup: true, noDatabaseAuthorization: true });
  } catch (e) {
    report.status = 'FAIL_STOP'; report.failure = { ...errorInfo(e), ...(e.detail ? { detail: e.detail } : {}) };
    if (report.phase === 'directory') report.directorySync = 'FAIL_OS_OPERATION';
    if (report.phase === 'process') report.processRestart = 'FAIL_OR_NOT_ACREDITADO';
    // Conservar recibo parcial; no repetir directory sync ni proseguir con claim.
    if (handle) try { await append({ phase: report.phase, status: report.status, failure: report.failure, directorySync: report.directorySync, processRestart: report.processRestart }); }
    catch (recordError) { report.receiptWriteFailure = errorInfo(recordError); }
  } finally {
    if (handle) try { await handle.close(); } catch (e) { report.status = 'FAIL_STOP'; report.receiptCloseFailure = errorInfo(e); }
  }
  if (receiptPath) try {
    const bytes = await fsp.readFile(receiptPath); report.jsonlLines = readJsonl(bytes.toString('utf8')).length; report.evidenceSha256 = HASH(bytes);
  } catch (e) { report.status = 'FAIL_STOP'; report.receiptReadFailure = errorInfo(e); }
  return report;
}

async function waitMessage(child, expected) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(Object.assign(new Error(), { code: 'WORKER_TIMEOUT' })); }, 20000);
    const clean = () => { clearTimeout(timer); child.off('message', message); child.off('exit', exit); child.off('error', error); };
    const message = value => { if (value?.event === expected) { clean(); resolve(value); } else { clean(); child.kill('SIGKILL'); reject(Object.assign(new Error(), { code: 'WORKER_UNEXPECTED_MESSAGE', detail: value?.failure })); } };
    const exit = code => { clean(); reject(Object.assign(new Error(), { code: 'WORKER_EARLY_EXIT', detail: { exitCode: code } })); };
    const error = () => { clean(); reject(Object.assign(new Error(), { code: 'WORKER_SPAWN_FAILED' })); };
    child.on('message', message); child.once('exit', exit); child.once('error', error);
  });
}
async function runWorkers(paths, sid) {
  const launch = kind => fork(__filename, ['--worker', kind, '--expected-root', paths.root, '--expected-sid', sid], {
    cwd: BACKEND, silent: true, env: Object.fromEntries(['SystemRoot','WINDIR','TEMP','TMP','PATH','PATHEXT','COMSPEC','LOCALAPPDATA','APPDATA','USERPROFILE'].filter(k => process.env[k] !== undefined).map(k => [k, process.env[k]])),
  });
  const first = launch('acquire');
  try {
    const acquired = await waitMessage(first, 'CLAIM_CREATED'); const exited = once(first, 'exit');
    check(first.kill('SIGKILL'), 'WORKER_TERMINATION_FAILED');
    const [code, signal] = await exited;
    check(signal === 'SIGKILL' || code !== 0, 'WORKER_NOT_TERMINATED');
    const before = HASH(JSON.stringify(await markerSnapshot(paths.gate)));
    check(before === acquired.markerSha256, 'CLAIM_CHANGED_AFTER_TERMINATION');
    const second = launch('restart');
    try {
      const done = await waitMessage(second, 'RESTART_REJECTED');
      const exitPromise = once(second, 'exit'); second.send({ command: 'finish' });
      const [exitCode] = await exitPromise; check(exitCode === 0, 'RESTART_WORKER_FAILED');
      const after = HASH(JSON.stringify(await markerSnapshot(paths.gate)));
      return { claimCreated: true, terminated: true, rejected: true, acquirePid: acquired.pid, restartPid: done.pid, beforeSha256: before, afterSha256: after };
    } finally { if (second.exitCode === null && second.signalCode === null) second.kill('SIGKILL'); }
  } finally { if (first.exitCode === null && first.signalCode === null) first.kill('SIGKILL'); }
}
function parseArgs(args) {
  if (!args.length) return { mode: 'NO_OP' };
  const mode = args[0];
  check(['metadata', 'probe'].includes(mode) && args.length === (mode === 'probe' ? 7 : 5), 'INVALID_ARGUMENTS');
  check(args[1] === '--expected-root' && args[3] === '--expected-sid', 'INVALID_ARGUMENTS');
  check(args[2] === EXPECTED_ROOT && args[4] === EXPECTED_SID, 'EXPECTED_IDENTITY_MISMATCH');
  if (mode === 'probe') check(args[5] === '--ack' && args[6] === 'LOCAL_FILES_ONLY_NO_PG', 'EXPLICIT_LOCAL_ACK_REQUIRED');
  return { mode, paths: pathsFor(args[2]), sid: args[4] };
}
async function worker(args) {
  check(typeof process.send === 'function' && args.length === 6 && ['acquire', 'restart'].includes(args[1]), 'WORKER_REQUIRES_PARENT_IPC');
  const c = parseArgs(['metadata', ...args.slice(2)]); const d = productionDependencies(c.paths, c.sid);
  await custody(d);
  const b = d.barrier();
  if (args[1] === 'acquire') {
    check((await fsp.readdir(c.paths.gate)).length === 0, 'GATE_NOT_EMPTY_NO_RESUME');
    await b.adquirir(); // JAMAS confirmarCommit: no hay TX/commit ni DB en esta prueba.
    process.send({ event: 'CLAIM_CREATED', pid: process.pid, markerSha256: HASH(JSON.stringify(await markerSnapshot(c.paths.gate))) });
  } else {
    const before = HASH(JSON.stringify(await markerSnapshot(c.paths.gate)));
    await custody(d); // Rechazo posterior debe deberse al claim, no a ACL no verificable.
    let rejected = false;
    try { await b.adquirir(); } catch (e) { check(e?.codigo === 503, 'RESTART_WRONG_REJECTION'); rejected = true; }
    check(rejected && before === HASH(JSON.stringify(await markerSnapshot(c.paths.gate))), 'RESTART_RESUMED_OR_MUTATED');
    process.send({ event: 'RESTART_REJECTED', pid: process.pid });
  }
  process.on('message', m => { if (args[1] === 'restart' && m?.command === 'finish') process.exit(0); });
}
async function main(args) {
  if (args[0] === '--worker') return worker(args);
  const c = parseArgs(args);
  if (c.mode === 'NO_OP') { console.log(JSON.stringify({ status: 'NO_OP', modes: ['metadata', 'probe'], sql: 0, pgConnections: 0 })); return; }
  const d = productionDependencies(c.paths, c.sid);
  if (c.mode === 'metadata') {
    const checks = await custody(d);
    console.log(JSON.stringify({ status: 'PASS_CUSTODY_METADATA_ONLY', checks, runtime: d.runtime, directorySync: 'NOT_ATTEMPTED', sql: 0 })); return;
  }
  const r = await probe(d); console.log(JSON.stringify(canonical(r))); process.exitCode = r.status === 'PASS_LOCAL_ONLY_NO_POWERLOSS_CLAIM' ? 0 : 2;
}
if (require.main === module) main(process.argv.slice(2)).catch(e => {
  const result = { status: 'FAIL_STOP', failure: { ...errorInfo(e), ...(e.detail ? { detail: e.detail } : {}) }, directorySync: 'NOT_ACREDITADO', processRestart: 'NOT_ATTEMPTED', sql: 0, pgConnections: 0 };
  if (typeof process.send === 'function') { process.send({ event: 'WORKER_FAILED', failure: result.failure }, () => process.exit(2)); }
  else { console.error(JSON.stringify(canonical(result))); process.exitCode = 2; }
});
module.exports = { EXPECTED_ROOT, EXPECTED_SID, pathsFor, canonical, readJsonl, explainAcl, loadBarrier, custody, probe, parseArgs, exclusiveFile, markerSnapshot };
