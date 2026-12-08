'use strict';
// Instrumentacion EXCLUSIVA de test. Sin PG, credenciales, auth o I/O al importar.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const HERE = __dirname;
const ROOT = path.resolve(HERE, '../../..');
const SANDBOX = path.join(ROOT, '.expo-go-sandbox-b679e217');
const DATA = path.join(SANDBOX, 'postgres-data');
const SYSTEM_ID = '7714437010241724400';
const GLOBAL_HASH = '656018b3209c5d68b12f4f4fb58cf8fa4ab269e5fb2d31c040dd02df531097eb';
const ACK = 'LOCAL_NEW_SYNTHETIC_DB_DIRECT_QUERY_ADAPTER_ONLY';
const READONLY_ACK = 'EXISTING_26279_READONLY_NO_CREATE_NO_SEED';
const APPROVED_NONCE = 'd666761695c94cd79e5585b95d5d889e';
const APPROVED_OID = 26279;
const HISTORICAL_HASH = 'a5e0670f30bc8bc21537aa4db70f2c1b5f773bd86ea8a348d1c45b1917aaa2eb';
const hash = v => crypto.createHash('sha256').update(v).digest('hex');
function check(ok, field, expected, observed) {
  if (!ok) throw Object.assign(new Error('LOCAL_QUERY_TEST_STOP'), { safe: { field, expected, observed } });
}
function equal(actual, expected, field) {
  check(JSON.stringify(actual) === JSON.stringify(expected), field, expected, actual);
}
function parse(args) {
  if (!args.length) return { mode: 'NO_OP' };
  if (args.length === 1 && args[0] === 'prepare') return { mode: 'prepare' };
  if (args.length === 1 && args[0] === 'prepare-readonly') return { mode: 'prepare-readonly' };
  if (args[0] === 'readonly') {
    check(args.length === 7 && args[1] === '--run-id' && /^[a-f0-9]{32}$/.test(args[2])
      && args[3] === '--expected-pid' && /^[1-9][0-9]{0,8}$/.test(args[4]) && args[5] === '--ack' && args[6] === READONLY_ACK,
    'cli.readonly', 'explicit run-id/pid/read-only acknowledgement', 'rejected');
    return { mode: 'readonly', nonce: APPROVED_NONCE, database: `samproject_query_${APPROVED_NONCE}`, oid: APPROVED_OID,
      runId: args[2], pid: Number(args[4]), receipt: path.join(HERE, `evidence-readonly-${args[2]}.jsonl`) };
  }
  check(args.length === 7 && args[0] === 'run' && args[1] === '--nonce' && args[3] === '--expected-pid'
    && args[5] === '--ack' && args[6] === ACK, 'cli', 'explicit run/nonce/pid/ack', 'rejected');
  check(/^[a-f0-9]{32}$/.test(args[2]), 'nonce', '32 lowercase hex', 'rejected');
  check(/^[1-9][0-9]{0,8}$/.test(args[4]), 'pid', 'positive explicit PID', 'rejected');
  const nonce = args[2];
  return { mode: 'run', nonce, pid: Number(args[4]), database: `samproject_query_${nonce}`,
    receipt: path.join(HERE, `evidence-${nonce}.jsonl`) };
}
function target(c) {
  check(c && /^[a-f0-9]{32}$/.test(c.nonce) && c.database === `samproject_query_${c.nonce}`,
    'databaseBinding', 'exact nonce-derived NEW database', 'rejected');
  check(!/samproject_expo|restore/i.test(c.database), 'protectedDatabase', 'not protected', 'rejected');
  check(c.receipt === path.join(HERE, `evidence-${c.nonce}.jsonl`), 'receiptLocation', 'preselected repo test metadata', 'rejected');
}
function identity(row, c, database, role, oid) {
  target(c);
  identityFields(row, c, database, role, oid);
}
function identityFields(row, c, database, role, oid) {
  for (const [key, expected] of Object.entries({ host: '127.0.0.1', port: 55432, database, login: role, role,
    system_id: SYSTEM_ID })) equal(row?.[key], expected, `identity.${key}`);
  check(typeof row.data_directory === 'string' && path.win32.normalize(row.data_directory).toLowerCase()
    === path.win32.normalize(DATA).toLowerCase(), 'identity.data_directory', 'authorized sandbox DATA', 'rejected');
  check(Number.isInteger(row.oid) && row.oid > 0 && (oid === undefined || row.oid === oid), 'identity.oid', oid ?? 'positive OID', row.oid);
  equal(row.postmaster_epoch, c.postmasterEpoch, 'identity.postmaster_epoch');
}
function readonlyTarget(c) {
  check(c?.mode === 'readonly' && c.nonce === APPROVED_NONCE && c.database === `samproject_query_${APPROVED_NONCE}`
    && c.oid === APPROVED_OID && /^[a-f0-9]{32}$/.test(c.runId) && c.runId !== APPROVED_NONCE,
  'readonly.target', 'approved exact existing database/nonce/OID + NEW run-id', 'rejected');
  equal(c.receipt, path.join(HERE, `evidence-readonly-${c.runId}.jsonl`), 'readonly.receipt');
}
function readonlyIdentity(row, c, role) { readonlyTarget(c); identityFields(row, c, c.database, role, APPROVED_OID); }
function historical(c, a) {
  readonlyTarget(c);
  const file = path.join(HERE, `evidence-${APPROVED_NONCE}.jsonl`);
  const bytes = fs.readFileSync(file); equal(hash(bytes), HISTORICAL_HASH, 'history.sha256');
  check(bytes.toString('utf8').endsWith('\n'), 'history.finalLF', true, false);
  const rows = bytes.toString('utf8').trimEnd().split('\n').map(JSON.parse);
  let prior = null;
  for (const row of rows) { equal(row.previousHash, prior, 'history.chain'); prior = hash(JSON.stringify(row) + '\n'); }
  const initial = rows[0], proof = rows.find(r => r.kind === 'new-target-provenance'), fixture = rows.find(r => r.kind === 'fixture-confirmed');
  check(proof?.database === c.database && proof.oid === c.oid && proof.systemId === SYSTEM_ID && proof.nonce === c.nonce
    && proof.createKnown === true && proof.preCreateReceiptSynced === true, 'history.provenance', 'original confirmed target', 'rejected');
  check(fixture?.commitKnown === true, 'history.fixture', 'confirmed original fixture', 'rejected');
  equal(initial.schemaSha256, a.schemaSha256, 'history.schemaHash'); equal(initial.baseline, a.prefix, 'history.baseline');
  equal(initial.globalSqlSha256, a.global.sha256, 'history.global');
  const buildBytes = fs.readFileSync(path.join(ROOT, '.artifacts/prisma-consultas-local/build-receipt.json'));
  equal(hash(buildBytes), initial.buildSha256, 'history.originalBuildReceipt');
  const build = JSON.parse(buildBytes); equal(build.client, a.clientHashes, 'history.originalPrivateClient');
  for (const entry of build.source.filter(s => s.file.startsWith('src/'))) equal(hash(fs.readFileSync(path.join(ROOT, entry.file))), entry.sha256, 'history.productionSource');
  const os = rows.find(r => r.kind === 'preconditions-passed-before-create').evidence.os;
  equal(c.pid, os.pid, 'history.pid');
  return { receiptSha256: HISTORICAL_HASH, originalBuildSha256: initial.buildSha256, owner: proof.owner,
    postmasterEpoch: os.postmasterEpoch, fixtureCounts: fixture.observed, schemaSha256: initial.schemaSha256 };
}
function permissions(actor, catalogRows) {
  check(actor?.rolcanlogin === true, 'role.rolcanlogin', true, actor?.rolcanlogin ?? null);
  check(actor.rolcreatedb === true || actor.rolsuper === true, 'role.canCreateDatabase', true, false);
  equal(catalogRows.length, 0, 'catalog.newTargetRows');
  check(typeof actor.rolname === 'string' && /^[a-z_][a-z0-9_]*$/.test(actor.rolname), 'role.identity', 'existing infra role', 'rejected');
  // Mismo rol INFRA existente para owner/fixture/consultas, estas ultimas en
  // sesiones read-only. NO se acredita separacion de privilegios ni auth.
  return actor.rolname;
}
function provenance(c, p) {
  target(c);
  check(p && p.database === c.database && p.nonce === c.nonce && p.systemId === SYSTEM_ID
    && p.createKnown === true && Number.isInteger(p.oid) && p.oid > 0
    && typeof p.owner === 'string' && p.preCreateReceiptSynced === true,
  'provenance.newDatabase', 'known CREATE + exact nonce/systemId/OID/owner + prior synced receipt', 'rejected');
}
function artifacts() {
  const manifestPath = path.join(ROOT, '../docs/orquestacion/MANIFIESTO_BD_AISLADA_EXPO_GO.md');
  const manifestBytes = fs.readFileSync(manifestPath);
  const prefix = [...manifestBytes.toString('utf8').matchAll(/^\| (\d+) \| `(\d{14}_[^`]+)` \| `([A-F0-9]{64})` \|/gm)]
    .map(m => ({ order: Number(m[1]), name: m[2], sha256: m[3].toLowerCase() }));
  equal(prefix.length, 11, 'baseline.length');
  const names = fs.readdirSync(path.join(ROOT, 'prisma/migrations'), { withFileTypes: true })
    .filter(d => d.isDirectory()).map(d => d.name).sort().slice(0, 11);
  const sql = prefix.map((p, i) => {
    equal(p.order, i + 1, 'baseline.order'); equal(p.name, names[i], 'baseline.name');
    const bytes = fs.readFileSync(path.join(ROOT, 'prisma/migrations', p.name, 'migration.sql'));
    equal(hash(bytes), p.sha256, `baseline.sha256.${p.name}`);
    return bytes.toString('utf8');
  });
  const global = require('../../../scripts/global-private-sql.cjs').load(ROOT);
  equal(global.sha256, GLOBAL_HASH, 'global.sha256');
  equal(Object.keys(global.inventory.tables).length, 7, 'global.models');
  equal(Object.keys(global.inventory.enums).length, 6, 'global.enums');
  equal(Object.values(global.inventory.tables).reduce((n, t) => n + Object.keys(t.columns).length, 0), 82, 'global.columns');
  const original = fs.readFileSync(path.join(ROOT, 'prisma/schema.prisma'), 'utf8');
  const privateDir = path.join(ROOT, '.artifacts/operacion-global-prisma');
  equal(fs.readFileSync(path.join(privateDir, 'schema.prisma'), 'utf8'), original.replace(
    'generator client {\n  provider = "prisma-client-js"\n}',
    'generator client {\n  provider = "prisma-client-js"\n  output = "./client"\n}'), 'privateClient.source');
  const canonical = s => [...s.replace(/\/\/[^\n]*/g, '').matchAll(/\b(model|enum|datasource)\s+(\w+)\s*\{([^}]+)\}/g)]
    .map(m => ({ kind: m[1], name: m[2], lines: m[3].split('\n').map(x => x.replace(/\s+/g, '')).filter(Boolean) }))
    .map(m => ({ ...m, lines: m.kind === 'enum' ? m.lines : m.lines.sort() })).sort((a, b) => a.name.localeCompare(b.name));
  equal(canonical(fs.readFileSync(path.join(privateDir, 'client/schema.prisma'), 'utf8')), canonical(original), 'privateClient.generatedSchema');
  const list = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? list(path.join(dir, e.name)) : [path.join(dir, e.name)]);
  const clientFiles = ['schema.prisma', ...list(path.join(privateDir, 'client')).map(f => path.relative(privateDir, f).replaceAll('\\', '/'))];
  const clientHashes = clientFiles
    .map(file => ({ file, sha256: hash(fs.readFileSync(path.join(privateDir, file))) }));
  return { prefix, sql, global, manifestSha256: hash(manifestBytes), schemaSha256: hash(original), clientHashes };
}
// Se usa ANTES de CREATE. Cualquier fallo impide invocar el callback de escritura.
async function createAfterPreflight(c, deps) {
  target(c);
  const evidence = await deps.preflight();
  check(evidence?.allPassed === true, 'preconditions', true, evidence?.allPassed ?? null);
  await deps.recordBeforeCreate(evidence); // O_EXCL + file.sync real en CLI; sin fallback.
  return deps.create(evidence);
}
module.exports = { HERE, ROOT, SANDBOX, DATA, SYSTEM_ID, GLOBAL_HASH, ACK, hash, check, equal, parse, target,
  identity, permissions, provenance, artifacts, createAfterPreflight, READONLY_ACK, APPROVED_NONCE, APPROVED_OID,
  HISTORICAL_HASH, readonlyTarget, readonlyIdentity, historical };
