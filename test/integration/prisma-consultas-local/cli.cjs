'use strict';
// CLI LOCAL EXCLUSIVA TEST. Default NO_OP. Sin HTTP/Nest, .env, harness auth,
// collector/barrera, provisioning de operadores, start/stop PG o acceso a app DB.
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const P = require('./preflight.cjs');
const OUT = path.join(P.ROOT, '.artifacts/prisma-consultas-local');
const BUILD = path.join(OUT, 'build-receipt.json');
const q = s => "'" + s.replaceAll("'", "''") + "'";
const safeFailure = (e, field) => e.safe ?? { field, expected: 'success', observed: 'dependency failure; message/stack/parameters withheld',
  ...(/^[A-Z0-9]{5}$/.test(e.code ?? '') ? { sqlstate: e.code } : {}),
  ...(['EACCES', 'EPERM', 'ENOENT', 'EEXIST', 'ECONNREFUSED', 'ETIMEDOUT'].includes(e.code) ? { osCode: e.code } : {}) };
const env = Object.fromEntries(['SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'PATH', 'PATHEXT', 'COMSPEC', 'LOCALAPPDATA', 'APPDATA', 'USERPROFILE']
  .filter(k => process.env[k] !== undefined).map(k => [k, process.env[k]]));
function walk(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]); }
function sourceHashes() {
  const files = ['cli.cjs', 'preflight.cjs', 'queries.ts', 'tsconfig.json'].map(f => path.join(P.HERE, f));
  for (const f of ['src/infraestructura/operacion-global/prisma-consultas-operacion-global.ts',
    'src/infraestructura/operacion-global/proteccion-consultas-global.ts', 'src/infraestructura/operacion-global/reloj-bd-global.ts',
    'src/aplicacion/operacion-global/error-seguridad-global.ts', 'src/dominio/operacion-global/consultas-globales.ts',
    'src/dominio/puertos/consultas-operacion-global.port.ts', 'src/dominio/puertos/claves-consultas-global.port.ts',
    'src/dominio/operacion-global/capacidad-operacion-global.ts', 'scripts/global-private-sql.cjs', 'tsconfig.json']) files.push(path.join(P.ROOT, f));
  return files.map(file => ({ file: path.relative(P.ROOT, file).replaceAll('\\', '/'), sha256: P.hash(fs.readFileSync(file)) }));
}
function prepare() {
  const a = P.artifacts();
  const r = cp.spawnSync(process.execPath, [path.join(P.ROOT, 'node_modules/typescript/bin/tsc'), '--project', path.join(P.HERE, 'tsconfig.json')],
    { cwd: P.ROOT, env, encoding: 'utf8', timeout: 120000 });
  // Diagnosticos TS no contienen datos BD; prepare nunca abre credenciales/PG.
  if (r.stdout) process.stdout.write(r.stdout);
  P.check(r.status === 0 && !r.error, 'build.tsc', 'exit0', r.status);
  const files = walk(OUT).filter(f => f.endsWith('.js')).map(f => ({ file: path.relative(OUT, f).replaceAll('\\', '/'), sha256: P.hash(fs.readFileSync(f)) }));
  fs.writeFileSync(BUILD, JSON.stringify({ source: sourceHashes(), files, client: a.clientHashes, schema: a.schemaSha256 }) + '\n');
  console.log(JSON.stringify({ status: 'OFFLINE_ISOLATED_BUILD_NO_DB', buildSha256: P.hash(fs.readFileSync(BUILD)) }));
}
function verifyBuild(a) {
  const bytes = fs.readFileSync(BUILD); const b = JSON.parse(bytes);
  P.equal(b.source, sourceHashes(), 'build.source'); P.equal(b.client, a.clientHashes, 'build.privateClient'); P.equal(b.schema, a.schemaSha256, 'build.schema');
  P.check(Array.isArray(b.files) && b.files.length > 0, 'build.files', 'nonempty', 'missing');
  for (const f of b.files) {
    const file = path.resolve(OUT, f.file);
    P.check(file.startsWith(OUT + path.sep) && P.hash(fs.readFileSync(file)) === f.sha256, 'build.compiledHash', 'matching', 'rejected');
  }
  return P.hash(bytes);
}
function osPreflight(c) {
  P.check(process.platform === 'win32', 'os.platform', 'win32', process.platform);
  // Mismos predicados de custodia de credenciales del procedimiento existente
  // identity-readonly-once.cjs/lan-session-common.cjs. No usa ACL global admin,
  // ni recolecta config privada, ni reinterpreta o modifica ACEs/ancestros.
  const privateDir = path.join(P.SANDBOX, 'private');
  const credential = path.join(privateDir, 'credentials.json');
  const executable = 'C:\\PostgreSQL\\bin\\postgres.exe';
  const script = `$ErrorActionPreference='Stop';$stage='os.paths';try {
    $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value;
    foreach($target in @(${[P.DATA, privateDir, credential, P.HERE, executable].map(q).join(',')})){
      $a=$target;while($a){$item=Get-Item -LiteralPath $a -Force -ErrorAction Stop;if($item.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'reparse'};$a=Split-Path $a -Parent}
    };
    $stage='credential.custody';foreach($t in @(${q(privateDir)},${q(credential)})){
      $acl=Get-Acl -LiteralPath $t -ErrorAction Stop;
      if(@($acl.Access|Where-Object {$_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -ne $sid -or $_.AccessControlType -ne 'Allow'}).Count -or $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $sid){throw 'unsafe acl'}
    };if(-not (Get-Acl -LiteralPath ${q(privateDir)}).AreAccessRulesProtected){throw 'inheritance'};
    $stage='os.listener';$listeners=@(Get-NetTCPConnection -ErrorAction Stop|Where-Object {$_.LocalPort -eq 55432 -and $_.State -eq 'Listen'});
    if($listeners.Count -ne 1 -or $listeners[0].LocalAddress -ne '127.0.0.1' -or $listeners[0].OwningProcess -ne ${c.pid}){throw 'listener'};
    $stage='os.process';$p=Get-CimInstance Win32_Process -Filter 'ProcessId=${c.pid}' -ErrorAction Stop;
    if(-not $p -or $p.Name -ine 'postgres.exe' -or $p.ExecutablePath -ine ${q(executable)} -or -not $p.CommandLine -or $p.CommandLine.Replace('/','\\').IndexOf(${q(P.DATA)},[StringComparison]::OrdinalIgnoreCase) -lt 0){throw 'process'};
    $stage='os.processOwner';$owner=Invoke-CimMethod -InputObject $p -MethodName GetOwnerSid -ErrorAction Stop;
    if($owner.ReturnValue -ne 0 -or $owner.Sid -ne $sid){throw 'owner'};
    @{status='PASS';listener='127.0.0.1:55432';pid=${c.pid};executable='C:/PostgreSQL/bin/postgres.exe';ownerMatchesCustodian=$true;credentialExclusiveAcl=$true;noReparse=$true}|ConvertTo-Json -Compress
  } catch { @{status='STOP';field=$stage;expected='verified OS identity/custody';observed='unavailable or rejected';errorType=$_.Exception.GetType().Name}|ConvertTo-Json -Compress;exit 2 }`;
  const r = cp.spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
    { cwd: P.ROOT, env, encoding: 'utf8', timeout: 30000, windowsHide: true });
  let v; try { v = JSON.parse((r.stdout || '').replace(/^\uFEFF/, '').trim()); } catch { /* no stderr/stack */ }
  P.check(!r.error && r.status === 0 && v?.status === 'PASS', v?.field ?? 'os.metadata', v?.expected ?? 'PASS', v?.observed ?? 'unavailable');
  P.equal(fs.realpathSync(P.DATA).toLowerCase(), P.DATA.toLowerCase(), 'os.canonicalData');
  P.equal(fs.readFileSync(path.join(P.DATA, 'PG_VERSION'), 'utf8').trim(), '18', 'os.pgVersion');
  const pid = fs.readFileSync(path.join(P.DATA, 'postmaster.pid'), 'utf8').trim().split(/\r?\n/);
  P.equal(Number(pid[0]), c.pid, 'os.postmasterPid');
  P.equal(path.win32.normalize(pid[1]).toLowerCase(), path.win32.normalize(P.DATA).toLowerCase(), 'os.postmasterData');
  P.equal(pid[3], '55432', 'os.postmasterPort'); P.equal(pid[5], '127.0.0.1', 'os.postmasterAddress');
  P.equal(pid[7]?.trim(), 'ready', 'os.postmasterReady');
  P.check(/^[0-9]+$/.test(pid[2]), 'os.postmasterEpoch', 'integer epoch', 'rejected');
  if (c.postmasterEpoch !== undefined) P.equal(pid[2], c.postmasterEpoch, 'os.samePostmaster');
  c.postmasterEpoch = pid[2];
  return { ...v, postmasterEpoch: c.postmasterEpoch, executableSha256: P.hash(fs.readFileSync(executable)), node: process.version };
}
function readInfraCredential() {
  const file = path.join(P.SANDBOX, 'private/credentials.json');
  const stat = fs.lstatSync(file);
  P.check(stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1 && stat.size < 32768, 'credential.file', 'single bounded regular file', 'rejected');
  const bytes = fs.readFileSync(file);
  try {
    const c = JSON.parse(bytes.toString('utf8'));
    P.check(c.host === '127.0.0.1' && c.port === 55432 && c.bootstrap?.database === 'postgres'
      && c.bootstrap.user === 'sandbox_bootstrap' && typeof c.bootstrap.password === 'string' && c.bootstrap.password.length > 0,
    'credential.infraIdentity', 'existing maintenance-only bootstrap', 'rejected');
    return { user: c.bootstrap.user, password: c.bootstrap.password }; // Nunca app/jwtSecret.
  } finally { bytes.fill(0); }
}
const IDENTITY = `SELECT current_database() AS database, session_user AS login, current_user AS role,
  host(inet_server_addr()) AS host, inet_server_port() AS port,
  (SELECT oid::int FROM pg_catalog.pg_database WHERE datname=current_database()) AS oid,
  (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) AS system_id,
  current_setting('data_directory') AS data_directory,
  floor(extract(epoch FROM pg_catalog.pg_postmaster_start_time()))::text AS postmaster_epoch`;
async function run(c) {
  P.target(c);
  const a = P.artifacts(); const buildSha256 = verifyBuild(a);
  const queryModule = require(path.join(OUT, 'test/integration/prisma-consultas-local/queries.js'));
  // Ubicacion fijada ANTES de probar permisos. Nunca fallback a otro directorio.
  const receipt = fs.openSync(c.receipt, 'wx', 0o600);
  let previousHash = null;
  const record = data => {
    const bytes = Buffer.from(JSON.stringify({ utc: new Date().toISOString(), nonce: c.nonce, previousHash, ...data }) + '\n');
    fs.writeSync(receipt, bytes); fs.fsyncSync(receipt); previousHash = P.hash(bytes);
  };
  const connections = [];
  const statistics = {};
  const state = { status: 'STOP', phase: 'preflight', create: 'NOT_ATTEMPTED', database: c.database,
    databaseOid: null, baselineConfirmed: [], global: 'NOT_APPLIED', fixture: 'NOT_INSERTED', realQueries: false,
    transaction: 'NONE', rollback: 'NOT_NEEDED', servicesChanged: false };
  let credential; let prisma; let observer; let result; let failure; let closeFailed = false;
  const query = async (client, category, text, values) => {
    const stat = statistics[category] ??= { attempts: 0, succeeded: 0, commandResponses: 0, sqlstates: [] };
    stat.attempts++;
    try { const r = await client.query(text, values); stat.succeeded++; stat.commandResponses += Array.isArray(r) ? r.length : 1; return r; }
    catch (e) { if (/^[A-Z0-9]{5}$/.test(e.code ?? '')) stat.sqlstates.push(e.code); throw e; }
  };
  const connect = async (database, p) => {
    P.check(database === 'postgres' && p === undefined || database === c.database && p !== undefined,
      'connection.target', 'maintenance postgres OR proven new target', 'rejected');
    if (database !== 'postgres') P.provenance(c, p);
    const { Client } = require('pg');
    const client = new Client({ host: '127.0.0.1', port: 55432, database, user: credential.user, password: credential.password,
      ssl: false, application_name: 'samproject-query-adapter-synthetic-local', connectionTimeoutMillis: 5000,
      statement_timeout: 10000, query_timeout: 15000, options: '-c search_path=public,pg_catalog -c timezone=UTC -c lock_timeout=3000' });
    client.on('error', () => {}); connections.push(client); await client.connect(); return client;
  };
  const transaction = async (client, phase, action) => {
    state.transaction = `${phase}:BEGIN_ATTEMPTED`;
    await query(client, 'tx.begin', 'BEGIN'); state.transaction = `${phase}:OPEN`;
    await action(); state.transaction = `${phase}:COMMIT_ATTEMPTED`;
    await query(client, 'tx.commit', 'COMMIT'); state.transaction = `${phase}:COMMIT_KNOWN`;
  };
  try {
    record({ kind: 'intent-no-db-writes', target: { host: '127.0.0.1', port: 55432, database: c.database, systemId: P.SYSTEM_ID,
      data: 'Backend-SamProject/.expo-go-sandbox-b679e217/postgres-data', expectedPid: c.pid },
    baseline: a.prefix, globalSqlSha256: a.global.sha256, manifestSha256: a.manifestSha256, schemaSha256: a.schemaSha256,
    buildSha256, expectedFixture: queryModule.EXPECTED, scope: 'TEST_REPO_DIRECT_ADAPTER_NO_AUTH_NO_HTTP_NO_NTFS_HARNESS',
    preservation: 'KEEP_NEW_DATABASE_NO_DROP_NO_RETRY', receiptDurability: 'FILE_SYNC_ONLY_NOT_ADMIN_BARRIER_OR_POWERLOSS_PROOF' });
    const os = osPreflight(c); // Antes de abrir/leer secreto o conectar.
    state.phase = 'credential-read';
    credential = readInfraCredential();
    state.phase = 'maintenance-preflight';
    const maintenance = await connect('postgres');
    let owner;
    const created = await P.createAfterPreflight(c, {
      async preflight() {
        state.transaction = 'maintenance:BEGIN_ATTEMPTED';
        await query(maintenance, 'preflight.readOnlyBegin', 'BEGIN READ ONLY');
        state.transaction = 'maintenance:OPEN';
        const i = await query(maintenance, 'preflight.identity', IDENTITY);
        P.equal(i.rows.length, 1, 'identity.rowCount'); P.identity(i.rows[0], c, 'postgres', credential.user);
        const roles = await query(maintenance, 'preflight.roleMetadata', `SELECT rolname, rolcanlogin, rolcreatedb, rolsuper,
          rolcreaterole, rolbypassrls FROM pg_catalog.pg_roles WHERE rolcanlogin ORDER BY rolname`);
        const absent = await query(maintenance, 'preflight.targetAbsent', 'SELECT oid::int AS oid FROM pg_catalog.pg_database WHERE datname=$1', [c.database]);
        const actor = roles.rows.find(r => r.rolname === credential.user);
        owner = P.permissions(actor, absent.rows);
        state.transaction = 'maintenance:COMMIT_ATTEMPTED';
        await query(maintenance, 'preflight.readOnlyCommit', 'COMMIT');
        state.transaction = 'maintenance:COMMIT_KNOWN';
        const recheckedOs = osPreflight(c); // Misma instancia sin start/stop ni retry.
        return { allPassed: true, os, recheckedOs, sqlIdentity: { host: i.rows[0].host, port: i.rows[0].port,
          systemId: i.rows[0].system_id, database: 'postgres', postmasterEpoch: i.rows[0].postmaster_epoch },
        actor, availableLoginRoles: roles.rows, ownerRole: owner, queryRole: owner, querySessions: 'read-only, same existing infra role; NOT auth/least-privilege evidence',
        newTargetCatalogRows: absent.rows.length, originalSqlHashesVerified: true, globalModels: 7, globalColumns: 82, globalEnums: 6 };
      },
      async recordBeforeCreate(evidence) { record({ kind: 'preconditions-passed-before-create', evidence }); },
      async create() {
        state.phase = 'create'; state.create = 'ATTEMPTED_CONFIRMATION_PENDING';
        await query(maintenance, 'create.newDatabase', `CREATE DATABASE "${c.database}" WITH OWNER "${owner}" TEMPLATE template0`);
        state.create = 'CONFIRMED';
        record({ kind: 'create-confirmed', database: c.database, owner });
        const catalog = await query(maintenance, 'postCreate.catalog', `SELECT d.oid::int AS oid, r.rolname AS owner,
          d.datistemplate AS template, d.datallowconn AS allowconnect FROM pg_catalog.pg_database d
          JOIN pg_catalog.pg_roles r ON r.oid=d.datdba WHERE d.datname=$1`, [c.database]);
        P.equal(catalog.rows.length, 1, 'postCreate.catalogRows'); const row = catalog.rows[0];
        P.equal(row.owner, owner, 'postCreate.owner'); P.equal(row.template, false, 'postCreate.template'); P.equal(row.allowconnect, true, 'postCreate.allowconnect');
        const p = { database: c.database, nonce: c.nonce, systemId: P.SYSTEM_ID, oid: row.oid, owner, createKnown: true, preCreateReceiptSynced: true };
        P.provenance(c, p); state.databaseOid = p.oid; record({ kind: 'new-target-provenance', ...p }); return p;
      },
    });
    const db = await connect(c.database, created);
    const i = await query(db, 'newTarget.identity', IDENTITY); P.equal(i.rows.length, 1, 'newTarget.identityRows');
    P.identity(i.rows[0], c, c.database, owner, created.oid);
    const empty = await query(db, 'newTarget.emptySchema', `SELECT count(*)::int AS total FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S')`);
    P.equal(empty.rows, [{ total: 0 }], 'newTarget.emptySchema');
    state.phase = 'baseline';
    for (const [index, p] of a.prefix.entries()) {
      record({ kind: 'baseline-intent', migration: p, commitKnown: false });
      if (index === 9) {
        // Original #10 contiene BEGIN/COMMIT propios. No anidar/editar su SQL.
        state.transaction = 'baseline10:ORIGINAL_TRANSACTION_ATTEMPTED';
        const r = await query(db, 'baseline.originalTransaction', a.sql[index]);
        P.equal(r.at(-1)?.command, 'COMMIT', 'baseline10.commitResponse'); state.transaction = 'baseline10:COMMIT_KNOWN';
      } else await transaction(db, `baseline${index + 1}`, () => query(db, 'baseline.originalSql', a.sql[index]));
      state.baselineConfirmed.push(p.name); record({ kind: 'baseline-confirmed', migration: p, commitKnown: true });
    }
    state.phase = 'global'; record({ kind: 'global-intent', sha256: a.global.sha256 });
    await transaction(db, 'global', () => query(db, 'global.originalSql', a.global.sql));
    state.global = 'COMMIT_CONFIRMED'; record({ kind: 'global-confirmed', sha256: a.global.sha256, unusedForQueries: true, noOperatorOrAuthRowsCreated: true });
    const cols = await query(db, 'global.catalogColumns', `SELECT c.relname AS table_name,a.attname AS column_name,
      pg_catalog.format_type(a.atttypid,a.atttypmod) AS type,a.attnotnull AS required,
      pg_catalog.pg_get_expr(d.adbin,d.adrelid) AS default_value FROM pg_catalog.pg_attribute a
      JOIN pg_catalog.pg_class c ON c.oid=a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
      LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum
      WHERE n.nspname='public' AND c.relname=ANY($1::text[]) AND a.attnum>0 AND NOT a.attisdropped`, [Object.keys(a.global.inventory.tables)]);
    P.equal(cols.rows.length, 82, 'global.catalogColumnCount');
    for (const r of cols.rows) {
      const e = a.global.inventory.tables[r.table_name]?.columns[r.column_name];
      const type = r.type.replace('timestamp(3) with time zone', 'TIMESTAMPTZ(3)').replace(/\btext\b/g, 'TEXT').replace(/\binteger\b/g, 'INTEGER').replace(/\bboolean\b/g, 'BOOLEAN');
      P.check(e && e.type === type && e.notNull === r.required && r.default_value === null, 'global.catalogColumn', 'reviewed schema match', 'rejected');
    }
    const enums = await query(db, 'global.catalogEnums', `SELECT t.typname,e.enumlabel FROM pg_catalog.pg_type t
      JOIN pg_catalog.pg_namespace n ON n.oid=t.typnamespace JOIN pg_catalog.pg_enum e ON e.enumtypid=t.oid
      WHERE n.nspname='public' AND t.typname=ANY($1::text[]) ORDER BY t.typname,e.enumsortorder`, [Object.keys(a.global.inventory.enums)]);
    for (const [name, values] of Object.entries(a.global.inventory.enums)) P.equal(enums.rows.filter(r => r.typname === name).map(r => r.enumlabel), values, 'global.catalogEnum');
    record({ kind: 'global-catalog-confirmed', models: 7, columns: 82, enums: 6, authDataQueried: false });
    state.phase = 'fixture'; record({ kind: 'fixture-intent', expected: queryModule.EXPECTED.fixtureCounts });
    await transaction(db, 'fixture', async () => {
      for (const n of [4, 3, 2, 1]) {
        const id = `fixture_u0${n}`, date = n === 4 ? '2020-01-02T00:00:00Z' : '2020-01-01T00:00:00Z';
        // Hash fixture invalido para bcrypt/login; ningun password conocido/real.
        const fixtureHash = 'FIXTURE_NOT_LOGIN_SHA256:' + crypto.createHash('sha256').update(crypto.randomBytes(32)).digest('hex');
        await query(db, 'fixture.insertUsuario', `INSERT INTO usuarios (id,email,nombre,"passwordHash","creadoEn","actualizadoEn") VALUES ($1,$2,$3,$4,$5,$5)`,
          [id, `fixture-u0${n}@usuarios.invalid`, `FIXTURE_SINTETICA_USUARIO_0${n}`, fixtureHash, date]);
        await query(db, 'fixture.insertEspacio', `INSERT INTO espacios_de_trabajo (id,nombre,"esPersonal","asistenteActivo","creadoEn","actualizadoEn") VALUES ($1,$2,$3,false,$4,$4)`,
          [`fixture_s0${n}`, `FIXTURE_SINTETICA_ESPACIO_0${n}`, n <= 2, date]);
      }
      for (const [n, [u, s]] of [[1, 1], [1, 3], [2, 2], [2, 3], [3, 3], [3, 4]].entries()) {
        await query(db, 'fixture.insertMembresia', `INSERT INTO membresias (id,"usuarioId","espacioId",rol,"creadoEn") VALUES ($1,$2,$3,'MIEMBRO','2020-01-01T00:00:00Z')`,
          [`fixture_m0${n + 1}`, `fixture_u0${u}`, `fixture_s0${s}`]);
      }
      const projects = [
        ['p01', 1, false, false, false], ['b01', 1, false, true, false],
        ['p02', 2, true, false, false], ['b02', 2, false, true, false],
        ['p03', 3, false, false, false], ['p04', 3, true, false, false], ['b03', 3, true, true, false],
        ['p05', 3, false, false, true], ['b05', 3, false, true, true],
      ];
      for (const [id, s, archived, inbox, deleted] of projects) await query(db, 'fixture.insertProyecto',
        `INSERT INTO proyectos (id,nombre,"espacioId",archivado,"esBandejaDeEntrada","eliminadoEn","creadoEn","actualizadoEn") VALUES ($1,$2,$3,$4,$5,$6,'2020-01-01T00:00:00Z','2020-01-01T00:00:00Z')`,
        [`fixture_${id}`, `FIXTURE_SINTETICA_PROYECTO_${id}`, `fixture_s0${s}`, archived, inbox, deleted ? '2020-01-02T00:00:00Z' : null]);
    });
    state.fixture = 'COMMIT_CONFIRMED';
    const counts = await query(db, 'fixture.independentCounts', `SELECT (SELECT count(*)::int FROM usuarios) AS usuarios,
      (SELECT count(*)::int FROM espacios_de_trabajo) AS espacios,(SELECT count(*)::int FROM membresias) AS membresias,
      (SELECT count(*)::int FROM proyectos) AS proyectos`);
    P.equal(counts.rows, [queryModule.EXPECTED.fixtureCounts], 'fixture.independentCounts');
    record({ kind: 'fixture-confirmed', expected: queryModule.EXPECTED.fixtureCounts, observed: counts.rows[0], commitKnown: true });
    state.phase = 'adapter';
    const { PrismaClient } = require(path.join(P.ROOT, '.artifacts/operacion-global-prisma/client'));
    const { PrismaPg } = require('@prisma/adapter-pg');
    P.provenance(c, created);
    prisma = new PrismaClient({ adapter: new PrismaPg({ host: '127.0.0.1', port: 55432, database: c.database,
      user: credential.user, password: credential.password, ssl: false, max: 1,
      application_name: 'samproject-direct-query-adapter-test-readonly', connectionTimeoutMillis: 5000,
      statement_timeout: 10000, query_timeout: 15000,
      options: '-c default_transaction_read_only=on -c search_path=public,pg_catalog -c timezone=UTC -c lock_timeout=3000' }),
    transactionOptions: { maxWait: 5000, timeout: 20000 }, log: [{ level: 'query', emit: 'event' }] });
    observer = queryModule.queryObserver(); prisma.$on('query', event => observer.observe(event));
    await prisma.$connect();
    result = await queryModule.runQueries(prisma, observer, { database: c.database, oid: created.oid });
    record({ kind: 'real-query-comparisons', result });
    state.status = 'PASS_DIRECT_QUERY_ADAPTER_ONLY'; state.phase = 'complete';
  } catch (e) {
    failure = safeFailure(e, state.phase);
    // Sin retry. Una sola tentativa ROLLBACK sobre TX propia cuando corresponda.
    const db = connections.at(-1);
    if (db && /OPEN|ATTEMPTED/.test(state.transaction)) {
      state.rollback = 'ATTEMPTED';
      try { await query(db, 'failure.rollback', 'ROLLBACK'); state.rollback = 'COMMAND_CONFIRMED_NOT_PROOF_OF_UNCERTAIN_COMMIT'; }
      catch { state.rollback = 'FAILED_OR_UNCONFIRMED'; }
    }
  } finally {
    if (prisma) try { await prisma.$disconnect(); } catch { closeFailed = true; state.status = 'STOP'; failure ??= { field: 'close.prisma', expected: 'closed', observed: 'unconfirmed' }; }
    for (const client of connections.reverse()) try { await client.end(); } catch { closeFailed = true; state.status = 'STOP'; failure ??= { field: 'close.pg', expected: 'closed', observed: 'unconfirmed' }; }
    const observedSql = observer?.result();
    state.realQueries = !!observedSql && Object.entries(observedSql.counts).some(([category, n]) => category.startsWith('select.') && n > 0);
    if (credential) credential.password = ''; // JS strings/key objects no prometen zeroization total.
    try { record({ kind: 'final-state', state, ...(failure ? { failure } : {}), statistics, ...(observedSql ? { prismaObservedSql: observedSql } : {}),
      ownConnectionsClosed: !closeFailed, noDropOrCleanup: true, authTested: false, ntfsAdminHarnessTested: false, httpTested: false, adminWebConnected: false }); }
    finally { fs.closeSync(receipt); }
  }
  const bytes = fs.readFileSync(c.receipt);
  const rows = bytes.toString('utf8').trimEnd().split('\n').map(s => JSON.parse(s));
  let prior = null;
  for (const row of rows) { P.equal(row.previousHash, prior, 'receipt.hashChain'); prior = P.hash(Buffer.from(JSON.stringify(row) + '\n')); }
  console.log(JSON.stringify({ status: state.status, target: c.database, databaseOid: state.databaseOid, create: state.create,
    baselineApplied: state.baselineConfirmed.length, global: state.global, fixture: state.fixture, realQueries: state.realQueries,
    comparisons: result?.comparisons.length ?? 0, boundedPages: result?.sql.boundedPages ?? 0,
    receipt: path.relative(P.ROOT, c.receipt).replaceAll('\\', '/'), receiptSha256: P.hash(bytes), ...(failure ? { failure } : {}) }));
  if (state.status !== 'PASS_DIRECT_QUERY_ADAPTER_ONLY') process.exitCode = 2;
}
async function main(args) {
  const c = P.parse(args);
  if (c.mode === 'NO_OP') { console.log(JSON.stringify({ status: 'NO_OP', sql: 0, credentialsRead: false })); return; }
  if (c.mode === 'prepare-readonly') return require('./readonly.cjs').prepare();
  if (c.mode === 'readonly') return require('./readonly.cjs').run(c);
  if (c.mode === 'prepare') return prepare();
  return run(c);
}
// Helpers de infraestructura ya existentes, SOLO testdir; no se exporta run,
// seed/create ni ningun provider/auth. Importar no abre archivos privados/PG.
module.exports = { osPreflight, readInfraCredential, identitySql: IDENTITY, safeFailure };
if (require.main === module) main(process.argv.slice(2)).catch(e => {
  console.error(JSON.stringify({ status: 'STOP', failure: safeFailure(e, 'local-runner.artifact-or-receipt'), noFallbackOrRetry: true }));
  process.exitCode = 2;
});
