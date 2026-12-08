'use strict';
// Isolated maintenance tool: never imports application, Prisma or LAN supervisor.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const acl = require('./validate-credential-acl.cjs');
const ROOT = path.resolve(__dirname, '..');
const SANDBOX = path.join(ROOT, '.expo-go-sandbox-b679e217');
const DATA = path.join(SANDBOX, 'postgres-data');
const PRIVATE = 'C:\\Users\\samue\\SamProject-private\\G2_9';
const RECEIPTS = path.join(PRIVATE, 'recibos');
const BIN = path.join(PRIVATE, 'tools/postgresql-18.7/pgsql/bin');
const BACKUP = path.join(PRIVATE, 'backups/samproject_expo_20261203_120350_d3db839e358848c7a8412d32997d16b2.dump');
const HASH = 'EC1EB30DF082292EA8D4153D42744A891DD380E3B245AEFB79F3DCA1AF7C7376';
const SYSTEM_ID = '7714437010241724400'; // Never convert PostgreSQL uint64 to JS number.
const APP = 'samapp_expo';
const ADMIN = 'sandbox_bootstrap';
const sha = b => crypto.createHash('sha256').update(b).digest('hex').toUpperCase();
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sorted = a => [...a].sort();
const json = f => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const jsonl = text => text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim()).map(l => JSON.parse(l));
function safeError(e) {
  return e && e.guard ? { guard: e.guard, expected: e.expected, observed: e.observed }
    : { category: 'OPERATION_FAILED', code: /^[A-Z0-9_]{2,40}$/.test(e?.code || '') ? e.code : null,
      detail: 'Stopped without retry; raw exception suppressed (may contain private data)' };
}
function guard(name, expected, observed, log = () => {}) {
  const ok = same(expected, observed);
  log('guard', { guard: name, expected, observed, result: ok ? 'PASS' : 'FAIL' });
  if (!ok) { const e = new Error('Guard failed'); Object.assign(e, { guard: name, expected, observed }); throw e; }
}
function custody(log, collector = acl.collectMetadata) {
  // Invoke the REAL existing wrapper and policy. No replacement ACL predicate.
  let metadata;
  const result = acl.checkCredentialAcl(() => (metadata = collector()));
  if (!result.ok) {
    guard('credential.custody', 'validate-credential-acl.cjs: canonical fixed chain, owner=current SID, protected sole-user parent, protected file or verified effective inheritance',
      metadata || { collector: 'failed; metadata unavailable' }, log);
  }
  log('credential.acl', result);
  return result;
}
function chainSafe(items, first) {
  if (!Array.isArray(items)) return false;
  const expected = [];
  for (let p = first;; p = path.dirname(p)) { expected.push(p); if (path.dirname(p) === p) break; }
  return items.length === expected.length && items.every((i, n) => i.path === expected[n]
    && i.canonical === expected[n] && i.directory === true && i.reparse === false);
}
function receiptPolicy(m) {
  const allowed = [m?.sid, 'S-1-5-18', 'S-1-5-32-544'];
  return /^S-1-5-21-\d+-\d+-\d+-\d+$/.test(m?.sid || '') && m.owner === m.sid && m.protected === true
    && chainSafe(m.chain, RECEIPTS) && Array.isArray(m.rules) && m.rules.length === 3
    && same(sorted(m.rules.map(r => r.sid)), sorted(allowed))
    && m.rules.every(r => r.type === 'Allow' && r.rights === 2032127 && r.inherited === false
      && r.inheritance === 3 && r.propagation === 0);
}
function metadata(phase) {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-File',
    path.join(__dirname, 'restore-backup-metadata.ps1'), '-Phase', phase],
  { encoding: 'utf8', windowsHide: true, timeout: 30000, maxBuffer: 1024 * 1024 });
  guard(`metadata.${phase}.exit`, 0, r.status);
  guard(`metadata.${phase}.completed`, true, !r.error && !r.signal);
  return JSON.parse(r.stdout.replace(/^\uFEFF/, ''));
}
function makeReceipt(file, executionId) {
  const fd = fs.openSync(file, 'wx', 0o600); // No directory/ACL creation, no overwrite.
  let count = 0;
  return {
    log(event, fields = {}) {
      const value = { executionId, utc: new Date().toISOString(), event, ...fields };
      const line = JSON.stringify(value) + '\n';
      const buf = Buffer.from(line);
      let offset = 0;
      while (offset < buf.length) offset += fs.writeSync(fd, buf, offset, buf.length - offset);
      fs.fsyncSync(fd);
      // JSONL is verified line-by-line, never JSON.parse(the whole file).
      const read = jsonl(fs.readFileSync(file, 'utf8'));
      if (read.length !== ++count || !same(read.at(-1), value)) throw Object.assign(new Error('Receipt readback failed'), { code: 'RECEIPT_READBACK_FAILED' });
    },
    close() { fs.closeSync(fd); },
  };
}
function archiveIdentity() {
  const b = fs.readFileSync(BACKUP);
  return { path: BACKUP, bytes: b.length, sha256: sha(b), header: b.subarray(0, 5).toString('ascii') };
}
function cleanEnv(password) {
  // No inherited PG*, service, URL, preload or application variables. Password RAM only.
  const env = {};
  for (const k of ['SystemRoot', 'WINDIR', 'COMSPEC', 'PATH', 'TEMP', 'TMP']) if (process.env[k]) env[k] = process.env[k];
  Object.assign(env, { PGHOST: '127.0.0.1', PGPORT: '55432', PGCONNECT_TIMEOUT: '10',
    PGSERVICEFILE: path.join(SANDBOX, 'no-service'), PGPASSFILE: path.join(SANDBOX, 'no-pgpass'),
    PGSSLMODE: 'disable', PGAPPNAME: 'samproject_restore_isolated',
    PGOPTIONS: '-c search_path=public,pg_catalog -c statement_timeout=120000 -c lock_timeout=5000', LC_ALL: 'C' });
  if (password !== undefined) env.PGPASSWORD = password;
  return env;
}
function tool(name, args, log, password) {
  const r = spawnSync(path.join(BIN, name + '.exe'), args, { encoding: 'utf8', env: cleanEnv(password),
    windowsHide: true, timeout: 180000, maxBuffer: 8 * 1024 * 1024 });
  log('tool', { name, args, exit: r.status, signal: r.signal || null,
    stdoutBytes: Buffer.byteLength(r.stdout || ''), stderrBytes: Buffer.byteLength(r.stderr || ''),
    output: 'Raw streams not persisted: may contain private backup values/SQL' });
  guard(`tool.${name}.completed`, true, !r.error && !r.signal, log);
  guard(`tool.${name}.exit`, 0, r.status, log);
  return r.stdout;
}
function validateToc(toc, expected, log) {
  guard('archive.originalMetadataOnly', true, /;\s+dbname: samproject_expo\r?\n/.test(toc), log);
  guard('archive.dumpedFrom18.7', true, /Dumped from database version: 18\.7\r?\n/.test(toc), log);
  guard('archive.dumpedBy18.7', true, /Dumped by pg_dump version: 18\.7\r?\n/.test(toc), log);
  const allowed = /^(TYPE|FUNCTION|TABLE DATA|TABLE|CONSTRAINT|INDEX|TRIGGER|FK CONSTRAINT) public /;
  const entries = toc.split(/\r?\n/).filter(l => /^\d+;/.test(l)).map(l => l.replace(/^\d+; \d+ \d+ /, ''));
  guard('archive.onlyAccreditedObjectKinds.noExtensionsNoExternalTriggers', true, entries.every(l => allowed.test(l)), log);
  const tables = entries.filter(l => l.startsWith('TABLE public ')).map(l => l.split(' ')[2]);
  guard('archive.baselineTables', sorted(expected.tables.map(t => t.name)), sorted(tables), log);
  guard('archive.owners', true, entries.every(l => l.endsWith(' ' + APP)), log);
  log('archive.toc', { sha256: sha(toc), entries: entries.length, tableCount: tables.length });
}
function identitySql() {
  return `SELECT current_database()::text AS database, current_user::text AS effective_user,
    session_user::text AS session_user, host(inet_server_addr()) AS host, inet_server_port() AS port,
    current_setting('data_directory') AS data_directory, current_setting('server_version') AS version,
    current_setting('default_transaction_read_only') AS read_only,
    (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) AS system_identifier`;
}
function verifyIdentity(row, db, readOnly, log) {
  for (const [k, v] of Object.entries({ database: db, effective_user: ADMIN, session_user: ADMIN,
    host: '127.0.0.1', port: 55432, system_identifier: SYSTEM_ID, read_only: readOnly ? 'on' : 'off' }))
    guard('identity.' + k, v, row[k], log);
  guard('identity.DATA', DATA, path.resolve(row.data_directory), log);
  guard('identity.PG18.7', true, /^18\.7(?:\s|$)/.test(row.version), log);
  log('identity', row);
}
function verifyHost(m, log) {
  guard('host.DATA.chain', true, chainSafe(m.chain, DATA), log);
  guard('host.pidData', DATA, path.resolve(m.pidData), log);
  guard('host.pidPort', '55432', m.pidPort, log);
  guard('host.pidReady', 'ready', m.pidStatus.trim(), log);
  // Sanitized DATA-only diagnostics BEFORE the failing guard, never raw argv.
  log('host.dataArgument', m.dataArgument || { ok: false, reason: 'MissingDataArgumentMetadata' });
  guard('host.currentProcess', true, Number.isSafeInteger(m.pid) && m.pid > 0 && m.processName === 'postgres.exe'
    && m.dataArgumentMatches && !!m.executable, log);
  log('host.processIdentity', m.processIdentity || { ok: false, reason: 'ProcessIdentityMetadataMissing' });
  const identity = m.processIdentity;
  guard('host.executableAndOwner', true, !!identity && identity.ok === true
    && identity.before?.pid === m.pid && identity.after?.pid === m.pid
    && identity.before?.name === m.processName && identity.after?.name === m.processName
    && typeof identity.before?.createdUtc === 'string' && identity.before.createdUtc.length > 0
    && identity.before.createdUtc === identity.after?.createdUtc
    && typeof m.executable === 'string'
    && m.executable.replace(/\//g, '\\').toUpperCase() === identity.before?.executable
    && identity.before.executable === identity.after?.executable
    && identity.before.executable === identity.expected?.executable
    && identity.file?.canonical === identity.expected?.executable
    && /^[A-F0-9]{64}$/.test(identity.expected?.sha256 || '') && identity.file?.sha256 === identity.expected.sha256
    && identity.ownerBefore?.accredited === true && identity.ownerAfter?.accredited === true
    && /^S-1-5-21-\d+-\d+-\d+-\d+$/.test(identity.expected?.ownerSid || '')
    && identity.ownerBefore?.sid === identity.expected.ownerSid && identity.ownerAfter?.sid === identity.expected.ownerSid, log);
  const want = [{ address: '127.0.0.1', port: 55432, pid: m.pid }];
  guard('host.listener', want, m.listeners, log);
  guard('host.noLANListenerSamePostmaster', want, m.sameProcessListeners, log);
  log('host.current', m); // Current PID only; not compared to a historic PID.
}
async function catalog(client) {
  const tables = (await client.query(`SELECT c.relname AS name FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind='r' ORDER BY 1`)).rows;
  const columns = (await client.query(`SELECT c.relname AS table, a.attname AS name, a.attnotnull AS not_null,
    pg_catalog.format_type(a.atttypid,a.atttypmod) AS type FROM pg_catalog.pg_attribute a
    JOIN pg_catalog.pg_class c ON c.oid=a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind='r' AND a.attnum>0 AND NOT a.attisdropped ORDER BY c.relname,a.attnum`)).rows;
  const constraints = (await client.query(`SELECT c.relname AS table, k.conname AS name, k.contype AS type,
    pg_catalog.pg_get_constraintdef(k.oid,true) AS definition, k.convalidated AS validated,
    ARRAY(SELECT a.attname::text FROM unnest(k.conkey) WITH ORDINALITY x(num,ord)
      JOIN pg_catalog.pg_attribute a ON a.attrelid=k.conrelid AND a.attnum=x.num ORDER BY x.ord) AS columns
    FROM pg_catalog.pg_constraint k JOIN pg_catalog.pg_class c ON c.oid=k.conrelid
    JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' ORDER BY c.relname,k.conname`)).rows;
  const indexes = (await client.query(`SELECT t.relname AS table, c.relname AS name, i.indisunique AS unique, i.indisprimary AS primary,
    i.indisvalid AS valid, pg_catalog.pg_get_indexdef(i.indexrelid) AS definition
    FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class c ON c.oid=i.indexrelid
    JOIN pg_catalog.pg_class t ON t.oid=i.indrelid JOIN pg_catalog.pg_namespace n ON n.oid=t.relnamespace
    WHERE n.nspname='public' ORDER BY t.relname,c.relname`)).rows;
  return { tables, columns, constraints, indexes };
}
function catalogCounts(c) {
  const counts = Object.fromEntries(['p', 'f', 'u', 'c', 'n'].map(t => [t, c.constraints.filter(k => k.type === t).length]));
  return { tables: c.tables.length, columns: c.columns.length, PK: counts.p, FK: counts.f, UNIQUE: counts.u,
    CHECK: counts.c, NOT_NULL: counts.n, constraintsTotalPG18: c.constraints.length,
    indexes: c.indexes.length, uniqueIndexes: c.indexes.filter(i => i.unique).length };
}
function verifyCatalog(c, e, log) {
  guard('catalog.tables', sorted(e.tables.map(t => t.name)), sorted(c.tables.map(t => t.name)), log);
  const wantColumns = Object.entries(e.columns).flatMap(([table, item]) => Object.values(item.columns).map(col => `${table}.${col.name}:${!col.nullable}`));
  guard('catalog.columnNamesAndNullability', sorted(wantColumns), sorted(c.columns.map(col => `${col.table}.${col.name}:${col.not_null}`)), log);
  const counts = catalogCounts(c);
  for (const [k, v] of Object.entries({ tables: 30, columns: 226, PK: 30, FK: 31, UNIQUE: 4, CHECK: 31, indexes: 76 }))
    guard('catalog.' + k, v, counts[k], log);
  // PG18 NOT NULL is a separate constraint kind, not an unexpected extra CHECK.
  guard('catalog.NOT_NULL', c.columns.filter(col => col.not_null).length, counts.NOT_NULL, log);
  guard('catalog.constraintKinds', true, c.constraints.every(k => 'pfucn'.includes(k.type)), log);
  for (const expected of e.constraints) {
    const matches = c.constraints.filter(k => k.table === expected.table && k.type === expected.type
      && (expected.name === null || k.name === expected.name)
      && (!expected.columns || same(k.columns, expected.columns)) && k.validated === expected.validated);
    guard(`catalog.constraint.${expected.table}.${expected.name || expected.type}`, true, matches.length > 0, log);
  }
  for (const i of e.indexes) guard('catalog.index.' + i.name, true,
    c.indexes.some(k => k.name === i.name && k.table === i.table && k.unique === i.unique && k.valid), log);
  return counts;
}
async function run(mode) {
  guard('mode', true, ['--preflight', '--restore-authorized'].includes(mode));
  const executionId = 'restore_acl_' + new Date().toISOString().replace(/[:.]/g, '-') + '_' + crypto.randomUUID();
  const target = 'samproject_restore_probe_' + crypto.randomBytes(16).toString('hex');
  const receiptPath = path.join(RECEIPTS, executionId + '.jsonl');
  let receipt, credentials, phase = 'receipt', createSent = false, databaseCreated = false, restoreAttempted = false, restoreExit = null;
  const clients = new Set();
  let backup, counts, aclResult;
  const log = (event, fields) => receipt.log(event, fields);
  try {
    const rm = metadata('Receipt');
    guard('receipt.ownerProtectedSYSTEMAdminsUserOnly', true, receiptPolicy(rm));
    guard('receipt.free64MiB', true, rm.freeBytes > 64 * 1024 * 1024);
    receipt = makeReceipt(receiptPath, executionId);
    log('initial', { target, host: '127.0.0.1', port: 55432, expectedSystemIdentifier: SYSTEM_ID,
      receiptAcl: rm, mode, databaseCreated, restoreAttempted,
      runtime: { node: process.version, platform: process.platform, arch: process.arch },
      harnessSha256: sha(fs.readFileSync(__filename)),
      credentialValidatorSha256: sha(fs.readFileSync(path.join(__dirname, 'validate-credential-acl.cjs'))),
      authorization: 'New exclusive nonce DB only; one restore; no protected DB writes, grants, ACL or service changes',
      receiptNotAtomicWithDatabase: true });
    phase = 'custody';
    aclResult = custody(log); // BEFORE any credential content read.
    phase = 'offline_preflight';
    backup = archiveIdentity();
    log('backup.before', backup);
    guard('backup.sha256', HASH, backup.sha256, log);
    guard('backup.bytes', 81884, backup.bytes, log);
    guard('backup.header', 'PGDMP', backup.header, log);
    const e = json(path.join(SANDBOX, 'structure-expected.json'));
    const baseline = json(path.join(SANDBOX, 'migration-baseline.json'));
    const applied = json(path.join(SANDBOX, 'migration-run-report.json')).applied;
    guard('baseline.eleven', 11, baseline.length, log);
    guard('baseline.appliedEleven', true, applied.length === 11 && applied.every((a, i) => a.order === baseline[i].order
      && a.name === baseline[i].name && a.sha256 === baseline[i].sha256 && a.database === 'samproject_expo'
      && a.role === APP && a.exit === 0 && a.status === 'applied'), log);
    for (const item of baseline) guard('baseline.hash.' + item.order, item.sha256,
      sha(fs.readFileSync(path.join(ROOT, 'prisma/migrations', item.name, 'migration.sql'))), log);
    const evidenceFile = path.join(PRIVATE, 'evidencias/G2_10_RESTAURACION_VERIFICADA.txt');
    const evidence = fs.readFileSync(evidenceFile, 'utf8');
    guard('provenance.retrospectiveSourceLink', true, evidence.includes(path.basename(BACKUP))
      && evidence.includes('samproject_expo') && evidence.includes('127.0.0.1:55432') && evidence.includes('30.') && evidence.includes('226.'), log);
    const priorFile = path.join(RECEIPTS, 'restore_current_20261204T031552388Z_dc36b64b8b994e6db626545f967c3a2d.jsonl');
    const prior = jsonl(fs.readFileSync(priorFile, 'utf8')).find(r => r.event === 'initial');
    guard('provenance.previousBackupIdentity', true, prior.backupSha256 === HASH && prior.backupBytes === backup.bytes
      && prior.backup === BACKUP && prior.expectedSystemIdentifier === SYSTEM_ID && prior.host === '127.0.0.1' && prior.port === 55432, log);
    log('provenance', { evidenceFile, evidenceSha256: sha(evidence), priorFile,
      priorSha256: sha(fs.readFileSync(priorFile)), baseline: baseline.map(x => ({ ...x })),
      limitation: 'Retrospective origin evidence, not historic restore-exit proof. This run creates new restore evidence.' });
    for (const name of ['pg_restore', 'pg_controldata', 'postgres']) {
      const version = tool(name, ['--version'], log).trim();
      guard('version.' + name, true, /\(PostgreSQL\) 18\.7$/.test(version), log);
      log('version', { name, version });
    }
    const control = tool('pg_controldata', ['-D', DATA], log);
    const controlId = /Database system identifier:\s*(\d+)/.exec(control)?.[1];
    guard('control.systemIdentifierString', SYSTEM_ID, controlId, log);
    const toc = tool('pg_restore', ['--list', BACKUP], log);
    validateToc(toc, e, log);
    const schema = tool('pg_restore', ['--schema-only', '--no-owner', '--no-acl', '--file=-', BACKUP], log);
    // Offline schema ONLY; data content is never rendered, queried or logged.
    const functions = [...schema.matchAll(/^CREATE FUNCTION public\.([a-z_]+)\(/gm)].map(m => m[1]);
    guard('archive.accreditedFunctions', sorted(e.functions), sorted(functions), log);
    guard('archive.functionLanguages', true, (schema.match(/LANGUAGE (?:sql|plpgsql)\b/g) || []).length === 2
      && !/LANGUAGE (?:c|internal)|SECURITY DEFINER|CREATE EXTENSION|CREATE (?:EVENT )?TRIGGER(?! eventos_finalizacion_tarea_sin_)/.test(schema), log);
    guard('archive.accreditedTriggers', sorted(e.triggers), sorted([...schema.matchAll(/^CREATE TRIGGER ([a-z_]+)/gm)].map(m => m[1])), log);
    log('archive.schemaReviewed', { sha256: sha(schema), functions, triggers: e.triggers,
      review: 'append-only raises exception; immutable SQL JSON shape predicate; two local append-only triggers. No extensions/external functions.' });
    verifyHost(metadata('Host'), log);
    phase = 'readonly_identity';
    // Revalidate real custody immediately before this sole credential content access.
    custody(log);
    credentials = json(acl.TARGET);
    guard('credential.nonsecretIdentity', true, credentials.host === '127.0.0.1' && credentials.port === 55432
      && credentials.bootstrap?.user === ADMIN && credentials.bootstrap?.database === 'postgres'
      && typeof credentials.bootstrap?.password === 'string' && credentials.bootstrap.password.length > 0, log);
    const { Client } = require('pg'); // Installed dependency, no hooks or application imports.
    async function connect(db, readonly = true) {
      const c = new Client({ host: '127.0.0.1', port: 55432, database: db, user: ADMIN,
        password: credentials.bootstrap.password, ssl: false, connectionTimeoutMillis: 10000,
        application_name: executionId, options: `-c default_transaction_read_only=${readonly ? 'on' : 'off'} -c search_path=pg_catalog -c statement_timeout=15000 -c lock_timeout=5000` });
      // Do not expose driver exceptions or endpoint URL.
      c.on('error', () => {});
      clients.add(c); await c.connect(); return c;
    }
    async function close(c) { await c.end(); clients.delete(c); }
    const maintenance = await connect('postgres');
    verifyIdentity((await maintenance.query(identitySql())).rows[0], 'postgres', true, log);
    const roles = (await maintenance.query(`SELECT rolname, rolcanlogin, rolcreatedb, rolsuper,
      pg_catalog.pg_has_role(current_user, oid, 'SET') AS can_set FROM pg_catalog.pg_roles WHERE rolname=ANY($1) ORDER BY rolname`, [[APP, ADMIN]])).rows;
    guard('roles.existingAdminAndApp', true, roles.length === 2 && roles.some(r => r.rolname === ADMIN && r.rolcanlogin && (r.rolcreatedb || r.rolsuper))
      && roles.some(r => r.rolname === APP && r.rolcanlogin && !r.rolsuper && !r.rolcreatedb && r.can_set), log);
    log('restore.roleRelationship', { roles, authentication: ADMIN, effectiveRestoreRole: APP,
      reason: 'Existing administrator authenticates then pg_restore --role uses existing samapp_expo without granting/changing permissions. No app credential read; no restore as superuser.',
      flags: ['--no-owner', '--no-acl'], flagsReason: 'All restored objects owned by effective app role; do not replay archive ownership/grants.' });
    guard('target.nonceIdentifier', true, /^samproject_restore_probe_[a-f0-9]{32}$/.test(target) && target.length <= 63, log);
    async function absent(c) {
      guard('target.notExisting', 0, (await c.query('SELECT oid FROM pg_catalog.pg_database WHERE datname=$1', [target])).rowCount, log);
      guard('target.noActiveConnections', 0, (await c.query('SELECT pid FROM pg_catalog.pg_stat_activity WHERE datname=$1', [target])).rowCount, log);
    }
    await absent(maintenance);
    await close(maintenance);
    guard('backup.stableBeforeCreate', backup, archiveIdentity(), log);
    if (mode === '--preflight') {
      log('preflight.complete', { databaseCreated: false, restoreAttempted: false });
      return { status: 'PREFLIGHT_PASS', target, databaseCreated, restoreAttempted, receiptPath, acl: aclResult, backup };
    }
    phase = 'create';
    verifyHost(metadata('Host'), log);
    custody(log);
    const createClient = await connect('postgres', false);
    verifyIdentity((await createClient.query(identitySql())).rows[0], 'postgres', false, log);
    await absent(createClient);
    log('create.intent', { target, owner: APP, template: 'template0', allPreflightGuards: 'PASS' });
    createSent = true;
    // The ONLY write on an existing database: maintenance CREATE of a new nonce DB.
    await createClient.query(`CREATE DATABASE "${target}" OWNER "${APP}" TEMPLATE template0`);
    databaseCreated = true;
    log('create.confirmed', { target, databaseCreated });
    await close(createClient);
    const empty = await connect(target);
    verifyIdentity((await empty.query(identitySql())).rows[0], target, true, log);
    const schemaBefore = (await empty.query(`SELECT nspname, pg_catalog.pg_get_userbyid(nspowner) AS owner FROM pg_catalog.pg_namespace WHERE nspname='public'`)).rows;
    guard('target.publicSchemaBeforeRestore', [{ nspname: 'public', owner: 'pg_database_owner' }], schemaBefore, log);
    guard('target.emptyBeforeRestore', 0, (await empty.query(`SELECT c.oid FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public'`)).rowCount, log);
    guard('target.ownerBeforeRestore', APP, (await empty.query(`SELECT pg_catalog.pg_get_userbyid(datdba) AS owner FROM pg_catalog.pg_database WHERE datname=current_database()`)).rows[0].owner, log);
    await close(empty);
    phase = 'restore';
    guard('backup.stableImmediatelyBeforeRestore', backup, archiveIdentity(), log);
    log('restore.intent', { target, oneAttemptOnly: true, explicitDatabase: target });
    restoreAttempted = true;
    // Exactly ONE data restore; list/schema-only invocations above never connect.
    const r = spawnSync(path.join(BIN, 'pg_restore.exe'), ['-h', '127.0.0.1', '-p', '55432', '-U', ADMIN,
      '-d', target, '--role=' + APP, '--no-owner', '--no-acl', '--no-password', '--exit-on-error', '--single-transaction', BACKUP],
    { encoding: 'utf8', env: cleanEnv(credentials.bootstrap.password), windowsHide: true, timeout: 180000, maxBuffer: 2 * 1024 * 1024 });
    restoreExit = r.status;
    log('restore.result', { target, exit: restoreExit, signal: r.signal || null, processError: !!r.error,
      stdout: { bytes: Buffer.byteLength(r.stdout || ''), sanitized: 'content suppressed' },
      stderr: { bytes: Buffer.byteLength(r.stderr || ''), sanitized: 'content suppressed: may include backup data' } });
    const after = archiveIdentity(); log('backup.after', after);
    guard('backup.stableAfterRestore', backup, after, log);
    guard('restore.completed', true, !r.error && !r.signal, log);
    guard('restore.exit', 0, restoreExit, log); // Counts cannot substitute for this check.
    phase = 'catalog';
    const verify = await connect(target);
    verifyIdentity((await verify.query(identitySql())).rows[0], target, true, log);
    const c = await catalog(verify);
    log('catalog.observed', c); // Structural catalogs only. Never SELECT application rows.
    counts = verifyCatalog(c, e, log);
    await close(verify);
    log('complete', { target, databaseCreated, restoreAttempted, restoreExit, counts, backupSha256: after.sha256,
      databaseRetained: true, automaticDrop: false, ownConnectionsClosed: clients.size === 0 });
    return { status: 'RESTORE_VERIFIED', acl: aclResult, target, databaseCreated, restoreExit, counts, backup, receiptPath };
  } catch (e) {
    const failure = { status: 'STOP', phase, error: safeError(e), target, createSent, databaseCreated, restoreAttempted, restoreExit,
      acl: aclResult, backup, counts, receiptPath: receipt ? receiptPath : null,
      databaseDisposition: createSent ? 'Retained; never drop/retry. If CREATE was sent without confirmation, existence is uncertain.' : 'No CREATE sent' };
    if (receipt) { try { log('stopped', failure); } catch { failure.receiptFailure = true; } }
    return failure;
  } finally {
    let closed = true;
    for (const c of clients) { try { await c.end(); } catch { closed = false; } }
    if (receipt) { try { log('clients.closed', { ownConnectionsClosed: closed }); } finally { receipt.close(); } }
    credentials = undefined;
  }
}
if (require.main === module) {
  if (process.argv.length !== 3 || !['--preflight', '--restore-authorized'].includes(process.argv[2])) {
    console.log('Specify --preflight (read only) or --restore-authorized (requires fresh explicit authorization).'); process.exitCode = 1;
  } else run(process.argv[2]).then(result => { console.log(JSON.stringify(result)); process.exitCode = result.status === 'STOP' ? 1 : 0; })
    .catch(e => { console.log(JSON.stringify({ status: 'STOP', error: safeError(e) })); process.exitCode = 1; });
}
module.exports = { custody, receiptPolicy, jsonl, makeReceipt, guard, validateToc, catalogCounts, verifyCatalog, safeError, cleanEnv, verifyHost };
