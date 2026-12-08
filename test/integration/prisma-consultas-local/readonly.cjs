'use strict';
// Explicit EXISTING TARGET read-only path. No mutation/seed/migration/start calls.
// No effects at import; no fallback target, credentials or retry mechanism.
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const P = require('./preflight.cjs');
const infra = require('./cli.cjs');
const { protectClient } = require('./driver-guard.cjs');
const OUT = path.join(P.ROOT, '.artifacts/prisma-consultas-readonly');
const BUILD = path.join(OUT, 'build-receipt.json');
const modulePath = name => path.join(OUT, 'test/integration/prisma-consultas-local', name + '.js');
const env = Object.fromEntries(['SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'PATH', 'PATHEXT', 'COMSPEC', 'LOCALAPPDATA', 'APPDATA', 'USERPROFILE']
  .filter(k => process.env[k] !== undefined).map(k => [k, process.env[k]]));
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
function sourceHashes() {
  const local = ['readonly.cjs', 'cli.cjs', 'preflight.cjs', 'queries.ts', 'sql-policy.ts', 'driver-guard.cjs', 'compiler-capture.cjs', 'tsconfig-readonly.json', 'tsconfig.json'];
  const source = ['src/infraestructura/operacion-global/prisma-consultas-operacion-global.ts', 'src/infraestructura/operacion-global/reloj-bd-global.ts',
    'src/infraestructura/operacion-global/proteccion-consultas-global.ts', 'src/aplicacion/operacion-global/error-seguridad-global.ts',
    'src/dominio/operacion-global/consultas-globales.ts', 'src/dominio/puertos/consultas-operacion-global.port.ts',
    'src/dominio/puertos/claves-consultas-global.port.ts', 'src/dominio/operacion-global/capacidad-operacion-global.ts'];
  return [...local.map(f => path.join(P.HERE, f)), ...source.map(f => path.join(P.ROOT, f))]
    .map(f => ({ file: path.relative(P.ROOT, f).replaceAll('\\', '/'), sha256: P.hash(fs.readFileSync(f)) }));
}
async function prepare() {
  const a = P.artifacts();
  const r = cp.spawnSync(process.execPath, [path.join(P.ROOT, 'node_modules/typescript/bin/tsc'), '--project', path.join(P.HERE, 'tsconfig-readonly.json')],
    { cwd: P.ROOT, env, encoding: 'utf8', timeout: 120000 });
  if (r.stdout) process.stdout.write(r.stdout);
  P.check(!r.error && r.status === 0, 'readonly.build', 'tsc exit0', r.status);
  const policy = require(modulePath('sql-policy'));
  const offline = await require('./compiler-capture.cjs').capture();
  const compilerEvidence = offline.map(row => {
    const result = policy.inspectSql(row.sql, row.args);
    P.check(result.pass, 'offline.compilerShape', 'reviewed exact SQL + bind contract', { category: row.label, rule: result.rule });
    return { source: 'OFFLINE_COMPILER_DRIVER_DOUBLE_NOT_DATABASE_EVIDENCE', label: row.label, sql: row.sql,
      compilerArgTypes: row.argTypes, ...result };
  });
  const files = walk(OUT).filter(f => f.endsWith('.js')).map(f => ({ file: path.relative(OUT, f).replaceAll('\\', '/'), sha256: P.hash(fs.readFileSync(f)) }));
  fs.writeFileSync(BUILD, JSON.stringify({ source: sourceHashes(), files, client: a.clientHashes, schemaSha256: a.schemaSha256, compilerEvidence }) + '\n');
  console.log(JSON.stringify({ status: 'OFFLINE_READONLY_BUILD_NO_PG', compilerShapesCompared: compilerEvidence.length, buildSha256: P.hash(fs.readFileSync(BUILD)) }));
}
function verifyBuild(a) {
  const bytes = fs.readFileSync(BUILD); const b = JSON.parse(bytes);
  P.equal(b.source, sourceHashes(), 'readonly.build.source'); P.equal(b.client, a.clientHashes, 'readonly.build.client');
  P.equal(b.schemaSha256, a.schemaSha256, 'readonly.build.schema');
  for (const f of b.files) {
    const target = path.resolve(OUT, f.file);
    P.check(target.startsWith(OUT + path.sep) && P.hash(fs.readFileSync(target)) === f.sha256, 'readonly.build.compiled', 'same hash', 'rejected');
  }
  P.equal(b.compilerEvidence.length, 13, 'readonly.build.compilerShapes');
  return P.hash(bytes);
}
const timestamp = `to_char("creadoEn",'YYYY-MM-DD"T"HH24:MI:SS.MS')`;
const META = Object.freeze({
  session: "SELECT current_setting('default_transaction_read_only') AS session_read_only, current_setting('transaction_read_only') AS transaction_read_only, current_setting('transaction_isolation') AS isolation",
  owner: 'SELECT d.oid::int AS oid, r.rolname AS owner FROM pg_catalog.pg_database d JOIN pg_catalog.pg_roles r ON r.oid=d.datdba WHERE d.datname=current_database()',
  schema: `SELECT c.relname AS table_name,a.attname AS column_name,pg_catalog.format_type(a.atttypid,a.atttypmod) AS type FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid WHERE n.nspname='public' AND a.attnum>0 AND NOT a.attisdropped AND ((c.relname='usuarios' AND a.attname IN ('id','email','creadoEn')) OR (c.relname='espacios_de_trabajo' AND a.attname IN ('id','esPersonal','creadoEn')) OR (c.relname='membresias' AND a.attname IN ('id','usuarioId','espacioId','rol')) OR (c.relname='proyectos' AND a.attname IN ('id','espacioId','archivado','esBandejaDeEntrada','eliminadoEn','creadoEn'))) ORDER BY c.relname,a.attname`,
  users: `SELECT id,email=('fixture-'||right(id,3)||'@usuarios.invalid') AS fixture_email,${timestamp} AS created_at FROM public.usuarios ORDER BY id`,
  spaces: `SELECT id,"esPersonal" AS personal,"asistenteActivo" AS assistant_active,${timestamp} AS created_at FROM public.espacios_de_trabajo ORDER BY id`,
  members: `SELECT id,"usuarioId" AS user_id,"espacioId" AS space_id,rol::text='MIEMBRO' AS fixture_role FROM public.membresias ORDER BY id`,
  projects: `SELECT id,"espacioId" AS space_id,archivado AS archived,"esBandejaDeEntrada" AS inbox,"eliminadoEn" IS NOT NULL AS deleted,${timestamp} AS created_at FROM public.proyectos ORDER BY id`,
});
const normalized = v => Array.isArray(v) ? v.map(normalized) : v && typeof v === 'object'
  ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, value]) => [k, normalized(value)])) : v;
const same = (a, b) => JSON.stringify(normalized(a)) === JSON.stringify(normalized(b));
function fixtureExpected() {
  const date = n => n === 4 ? '2020-01-02T00:00:00.000' : '2020-01-01T00:00:00.000';
  const projects = [['b01', 1, false, true, false], ['b02', 2, false, true, false], ['b03', 3, true, true, false], ['b05', 3, false, true, true],
    ['p01', 1, false, false, false], ['p02', 2, true, false, false], ['p03', 3, false, false, false], ['p04', 3, true, false, false], ['p05', 3, false, false, true]];
  return {
    users: [1, 2, 3, 4].map(n => ({ id: `fixture_u0${n}`, fixture_email: true, created_at: date(n) })),
    spaces: [1, 2, 3, 4].map(n => ({ id: `fixture_s0${n}`, personal: n < 3, assistant_active: false, created_at: date(n) })),
    members: [[1, 1], [1, 3], [2, 2], [2, 3], [3, 3], [3, 4]].map(([u, s], i) => ({ id: `fixture_m0${i + 1}`, user_id: `fixture_u0${u}`, space_id: `fixture_s0${s}`, fixture_role: true })),
    projects: projects.map(([id, s, archived, inbox, deleted]) => ({ id: `fixture_${id}`, space_id: `fixture_s0${s}`, archived, inbox, deleted, created_at: date(1) })),
  };
}
function schemaExpected() {
  const tables = { usuarios: { id: 'text', email: 'text', creadoEn: 'timestamp(3) without time zone' },
    espacios_de_trabajo: { id: 'text', esPersonal: 'boolean', creadoEn: 'timestamp(3) without time zone' },
    membresias: { id: 'text', usuarioId: 'text', espacioId: 'text', rol: '"RolEspacio"' },
    proyectos: { id: 'text', espacioId: 'text', archivado: 'boolean', esBandejaDeEntrada: 'boolean', eliminadoEn: 'timestamp(3) without time zone', creadoEn: 'timestamp(3) without time zone' } };
  return Object.entries(tables).flatMap(([table_name, columns]) => Object.entries(columns).map(([column_name, type]) => ({ table_name, column_name, type })))
    .sort((a, b) => a.table_name.localeCompare(b.table_name) || a.column_name.localeCompare(b.column_name));
}
async function run(c) {
  P.readonlyTarget(c);
  const a = P.artifacts(), history = P.historical(c, a), buildSha256 = verifyBuild(a);
  const policy = require(modulePath('sql-policy')), queries = require(modulePath('queries'));
  const fd = fs.openSync(c.receipt, 'wx', 0o600); // Designated repo metadata location, no fallback.
  let previousHash = null;
  const record = row => {
    const bytes = JSON.stringify({ utc: new Date().toISOString(), runId: c.runId, previousHash, ...row }) + '\n';
    fs.writeSync(fd, bytes); fs.fsyncSync(fd); previousHash = P.hash(bytes);
  };
  let db, prisma, pool, credential, observer, failure, result; let connectionsClosed = true, rawTxOpen = false;
  const rawLedger = [], prismaLedger = [], comparisons = [];
  const state = { status: 'STOP', phase: 'preflight', database: c.database, oid: c.oid, sqlWrites: 0, realQueries: false };
  const counts = value => ({ usuarios: value.users.length, espacios: value.spaces.length, membresias: value.members.length, proyectos: value.projects.length });
  const expectedFixture = fixtureExpected();
  const rawInspect = (sql, values) => {
    const name = Object.entries(META).find(([, text]) => text === sql)?.[0];
    const controls = ['BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY', 'COMMIT', 'ROLLBACK'];
    const known = !!name || sql === infra.identitySql || controls.includes(sql);
    return { pass: known && Array.isArray(values) && values.length === 0, category: name ? `preflight.${name}` : controls.includes(sql) ? 'preflight.transaction' : 'preflight.identity',
      sqlSha256: P.hash(sql), rule: known ? 'EMPTY_BINDS_REQUIRED' : 'SQL_EXACT_PREFLIGHT_SHAPE', expected: 'exact reviewed read-only metadata/fixture statement', observed: known ? 'match' : 'rejected' };
  };
  async function verifyContext(phase) {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    rawTxOpen = true;
    const identity = await db.query(infra.identitySql); P.equal(identity.rows.length, 1, 'readonly.identity.rowCount');
    P.readonlyIdentity(identity.rows[0], c, credential.user);
    const settings = await db.query(META.session);
    P.equal(settings.rows, [{ session_read_only: 'on', transaction_read_only: 'on', isolation: 'repeatable read' }], 'readonly.sessionAndTx');
    const owner = await db.query(META.owner); P.equal(owner.rows, [{ oid: c.oid, owner: history.owner }], 'readonly.owner');
    const schema = await db.query(META.schema); P.check(same(schema.rows, schemaExpected()), 'readonly.schema', '16 required columns/types on 4 fixture tables', 'mismatch');
    const data = {};
    for (const table of ['users', 'spaces', 'members', 'projects']) {
      const r = await db.query(META[table]); data[table] = r.rows;
      P.check(same(r.rows, expectedFixture[table]), `readonly.fixture.${table}`, 'exact original approved fixture rows', { count: r.rows.length, matches: false });
    }
    const observed = counts(data); P.equal(observed, history.fixtureCounts, 'readonly.fixture.historicalCounts');
    await db.query('COMMIT');
    rawTxOpen = false;
    record({ kind: 'readonly-context-confirmed', phase, target: { database: c.database, oid: c.oid, systemId: P.SYSTEM_ID },
      settings: settings.rows[0], schemaColumnsMatched: schema.rows.length, fixtureExpected: queries.EXPECTED.fixtureCounts, fixtureObserved: observed,
      exactFixtureRowsMatched: true, noRawEmailsOrAuthFieldsSelected: true });
  }
  try {
    record({ kind: 'readonly-intent', target: { database: c.database, oid: c.oid, systemId: P.SYSTEM_ID, host: '127.0.0.1', port: 55432 },
      history, buildSha256, schemaSha256: a.schemaSha256, expected: queries.EXPECTED, mutationPhases: 'UNREACHABLE_FROM_THIS_MODE',
      sqlWrites: 0, observerIsAfterExecution: true, protection: 'BEFORE_DRIVER exact allowlist + server default_transaction_read_only=on; NOT app auth' });
    c.postmasterEpoch = history.postmasterEpoch;
    const os = infra.osPreflight(c); record({ kind: 'os-identity-confirmed', os });
    credential = infra.readInfraCredential();
    P.equal(credential.user, history.owner, 'readonly.infraRole');
    const config = { host: '127.0.0.1', port: 55432, database: c.database, user: credential.user, password: credential.password,
      ssl: false, application_name: 'samproject-existing-fixture-readonly-revalidation', connectionTimeoutMillis: 5000,
      statement_timeout: 10000, query_timeout: 15000, options: '-c default_transaction_read_only=on -c search_path=pg_catalog,public -c timezone=UTC -c lock_timeout=3000' };
    const { Client, Pool } = require('pg');
    db = new Client(config); db.on('error', () => {}); protectClient(db, rawInspect, rawLedger); await db.connect();
    await verifyContext('before-adapter');
    state.phase = 'adapter';
    pool = new Pool({ ...config, max: 1 }); pool.on('error', () => {});
    pool.on('connect', client => protectClient(client, policy.inspectSql, prismaLedger));
    const { PrismaPg } = require('@prisma/adapter-pg');
    const { PrismaClient } = require(path.join(P.ROOT, '.artifacts/operacion-global-prisma/client'));
    prisma = new PrismaClient({ adapter: new PrismaPg(pool), log: [{ level: 'query', emit: 'event' }], transactionOptions: { maxWait: 5000, timeout: 20000 } });
    observer = policy.queryObserver(); prisma.$on('query', e => observer.observe(e));
    await prisma.$connect();
    result = await queries.runQueries(prisma, observer, { database: c.database, oid: c.oid }, comparison => {
      record({ kind: 'comparison', ...comparison }); comparisons.push(comparison);
    });
    state.realQueries = true;
    const driverCounts = {};
    for (const row of prismaLedger) driverCounts[row.category] = (driverCounts[row.category] ?? 0) + 1;
    P.equal(prismaLedger.filter(row => !row.pass).length, 0, 'readonly.driver.rejected');
    for (const name of ['transaction.begin', 'transaction.repeatableRead', 'transaction.commit']) P.equal(driverCounts[name], 1, `readonly.driver.${name}`);
    P.equal(prismaLedger.filter(row => row.page).length, 17, 'readonly.driver.boundedPages');
    P.equal(result.sql.legacyRejections.length, 7, 'readonly.legacyRejectionsReproduced');
    P.equal(result.sql.legacySpacesSkipped, 10, 'readonly.legacySpacesSkipReproduced');
    P.equal(comparisons.length, 38, 'readonly.comparisons.persistedCompleteness');
    record({ kind: 'real-query-result', result, driverCounts, beforeDriverStatements: prismaLedger });
    state.phase = 'after-fixture'; await verifyContext('after-adapter');
    P.equal(P.hash(fs.readFileSync(path.join(P.HERE, `evidence-${P.APPROVED_NONCE}.jsonl`))), P.HISTORICAL_HASH, 'readonly.originalEvidenceUnchanged');
    state.status = 'PASS_EXISTING_FIXTURE_READONLY'; state.phase = 'complete';
  } catch (e) {
    failure = infra.safeFailure(e, state.phase);
    // ROLLBACK es solo frontera de nuestra transaccion READ ONLY; no remedio/retry.
    if (db && rawTxOpen) try { await db.query('ROLLBACK'); rawTxOpen = false; } catch { /* no alternate connection */ }
  } finally {
    if (prisma) try { await prisma.$disconnect(); } catch { connectionsClosed = false; }
    if (pool) try { await pool.end(); } catch { connectionsClosed = false; }
    if (db) try { await db.end(); } catch { connectionsClosed = false; }
    if (!connectionsClosed) { state.status = 'STOP'; failure ??= { field: 'connections.close', expected: true, observed: false }; }
    if (credential) credential.password = '';
    state.realQueries ||= !!observer?.result().counts['clock.real'];
    try { record({ kind: 'readonly-final', state, ...(failure ? { failure } : {}), comparisonCount: comparisons.length,
      comparisonPasses: comparisons.filter(c => c.pass).length, observer: observer?.result(), rawBeforeDriver: rawLedger,
      prismaBeforeDriver: prismaLedger, sqlWrites: 0, connectionsClosed, servicesChanged: false,
      authTested: false, ntfsAdminHarnessTested: false, httpTested: false, adminWebConnected: false }); } finally { fs.closeSync(fd); }
  }
  const bytes = fs.readFileSync(c.receipt); let prior = null;
  for (const row of bytes.toString('utf8').trimEnd().split('\n').map(JSON.parse)) { P.equal(row.previousHash, prior, 'readonly.receipt.chain'); prior = P.hash(JSON.stringify(row) + '\n'); }
  console.log(JSON.stringify({ status: state.status, target: c.database, oid: c.oid, realQueries: state.realQueries, sqlWrites: 0,
    comparisons: comparisons.length, pages: result?.sql.boundedPages ?? 0, legacyRejectionsExplained: result?.sql.legacyRejections.length ?? 0,
    receipt: path.relative(P.ROOT, c.receipt).replaceAll('\\', '/'), receiptSha256: P.hash(bytes), ...(failure ? { failure } : {}) }));
  if (state.status !== 'PASS_EXISTING_FIXTURE_READONLY') process.exitCode = 2;
}
module.exports = { prepare, run, fixtureExpected, schemaExpected, META };
