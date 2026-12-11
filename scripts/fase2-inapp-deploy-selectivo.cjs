'use strict';
// Despliegue explícito de DOS JS ya probados. No modifica configuración/IA/BD.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const cp = require('node:child_process'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const qa = path.resolve((process.env.SAM_QA_ROOT || (() => { throw new Error('SAM_QA_ROOT_REQUIRED'); })()));
const runtime = path.join(root, '.artifacts', 'groq-cierre', 'src');
const relative = 'infraestructura/push/push-scheduling.module.js';
const added = 'infraestructura/push/inapp-reminder-scheduler.js';
const backup = path.join(qa, 'fase2-runtime-rollback');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const normalized = file => fs.readFileSync(file, 'utf8').replace(/^\/\/# sourceMappingURL=.*$/gm, '').trim();
function command(args) { return cp.execFileSync(process.execPath, args, { cwd: root, encoding: 'utf8', timeout: 110_000 }); }
function status() { return JSON.parse(command(['.expo-go-sandbox-b679e217/mvp-private-control.cjs', 'status'])); }
function inventory(dir, prefix = '') {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const rel = path.posix.join(prefix, e.name);
    if (e.isDirectory()) return inventory(path.join(dir, e.name), rel);
    return [relative, added].includes(rel) ? [] : [[rel, hash(path.join(dir, e.name))]];
  }).sort(([a], [b]) => a.localeCompare(b));
}
function main() {
  assert.deepEqual(process.argv.slice(2), ['--apply-tested']);
  const evidence = JSON.parse(fs.readFileSync(path.join(qa, 'fase2-src', 'fase2-result.json')));
  assert.equal(evidence.automatic, true); assert.equal(evidence.zeroInitialRows, true);
  assert.equal(evidence.checks.length, 8); assert.equal(evidence.externalCalls, 0);
  assert.ok(evidence.ticks.length >= 3); assert.ok(evidence.ticks.slice(1).every(t => t.generadas === 0));
  assert.ok(!fs.existsSync(backup), 'No repetir despliegue sin revisar manifiesto');
  assert.equal(normalized(path.join(runtime, relative)), normalized(path.join(qa, 'fase2-baseline-src', 'qa-dist', relative)), 'Baseline runtime no coincide');
  assert.ok(!fs.existsSync(path.join(runtime, added)));
  for (const source of ['inapp-reminder-scheduler.ts', 'push-scheduling.module.ts']) {
    assert.equal(hash(path.join(root, 'src/infraestructura/push', source)), hash(path.join(qa, 'fase2-src/src/infraestructura/push', source)), 'Fuente distinta a QA');
  }
  const compat = JSON.parse(command(['scripts/fase2-inapp-runtime-preflight.cjs'])); assert.equal(compat.pass, true);
  const before = status(); assert.equal(before.state, 'active'); assert.equal(before.backendPid, 21528);
  assert.equal(before.pgPid, 13440); assert.equal(before.supervisorPid, 16976); assert.equal(before.groq.egreso, false);
  const unchanged = inventory(runtime);
  fs.mkdirSync(backup); fs.copyFileSync(path.join(runtime, relative), path.join(backup, 'push-scheduling.module.js'));
  const manifest = { before, compatibility: compat, unchangedFiles: unchanged.length, unchangedSha256: crypto.createHash('sha256').update(JSON.stringify(unchanged)).digest('hex'),
    baselineHash: hash(path.join(runtime, relative)), changed: {}, sqlWrites: 0, configWrites: 0, providerActivation: false };
  fs.writeFileSync(path.join(backup, 'manifest.json'), JSON.stringify(manifest, null, 2));
  for (const file of [relative, added]) {
    fs.copyFileSync(path.join(qa, 'fase2-src', 'qa-dist', file), path.join(runtime, file));
    manifest.changed[file] = hash(path.join(runtime, file));
  }
  assert.deepEqual(inventory(runtime), unchanged, 'Artefactos ajenos modificados');
  manifest.restart = JSON.parse(command(['.expo-go-sandbox-b679e217/mvp-private-control.cjs', 'restart-worker']));
  manifest.after = status();
  assert.equal(manifest.after.state, 'active'); assert.equal(manifest.after.groq.egreso, false);
  assert.equal(manifest.after.pgPid, before.pgPid); assert.equal(manifest.after.supervisorPid, before.supervisorPid);
  assert.notEqual(manifest.after.backendPid, before.backendPid); assert.equal(manifest.after.httpStatus, 401);
  assert.deepEqual(inventory(runtime), unchanged);
  fs.writeFileSync(path.join(backup, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(JSON.stringify({ pass: true, changedJs: 2, unchangedFiles: unchanged.length, unchangedSha256: manifest.unchangedSha256,
    oldWorker: before.backendPid, worker: manifest.after.backendPid, pg: before.pgPid, supervisor: before.supervisorPid,
    egress: manifest.after.groq.egreso, sqlWrites: 0, backup, baselineHash: manifest.baselineHash, hashes: manifest.changed }));
}
try { main(); } catch (e) { console.error('RF21_DEPLOY_DETENIDO: ' + e.message); process.exitCode = 1; }
