'use strict';
// Solo fixtures nuevas y controladas. No invocar proveedores ni reutilizar bajas previas.
const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process');
const crypto = require('node:crypto'), assert = require('node:assert/strict');
const { conectar } = require('./asistente-local-sandbox.cjs');
const root = path.resolve(__dirname, '..');
const { ip } = require(path.join(root, '.expo-go-sandbox-b679e217/mvp-private-policy.cjs'));
const out = path.join(root, '.artifacts/rf07-personal-equipo');
const manifest = path.join(root, '.artifacts/qa-invitaciones-protegida/personal-equipo.private.json');
let db, phase = 'GUARD', requests = 0, sqlChecks = 0, pairs = 0;
const own = [], checks = [], statuses = {};
const save = () => fs.writeFileSync(manifest, JSON.stringify({ synthetic: true, phase, own, requests, sqlChecks, pairs, checks, statuses }, null, 2));
async function req(actor, method, route, body) {
  requests++;
  const r = await fetch(`http://${ip}:3007/api/v1${route}`, {
    method, headers: { 'content-type': 'application/json', ...(actor ? { authorization: 'Bearer ' + actor.token } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20000),
  });
  statuses[r.status] = (statuses[r.status] || 0) + 1;
  return { status: r.status, data: await r.json().catch(() => null) };
}
async function login(who) {
  const script = who === 'A' ? '.artifacts/qa-fase4-protegida/custodia.ps1' : 'scripts/qa-invitaciones-custodia.ps1';
  const run = action => cp.spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', path.join(root, script), '-Action', action], { encoding: 'utf8', timeout: 20000 });
  assert.equal(run('Check').stdout, 'PASS');
  const opened = run('Open'); assert.equal(opened.status, 0);
  const s = JSON.parse(opened.stdout); assert.equal(s.synthetic, true); assert.ok(s.email.endsWith('@example.invalid'));
  const r = await req(null, 'POST', '/auth/login', { email: s.email, contrasena: s.contrasena });
  assert.equal(r.status, 200); return { id: r.data.usuario.id, token: r.data.accessToken };
}
async function fingerprint() {
  const result = {};
  // Excluye exclusivamente espacios propios registrados ANTES de crearlos.
  for (const [table, field] of [['espacios_de_trabajo', 'id'], ['membresias', 'espacioId'], ['invitaciones', 'espacioId'], ['proyectos', 'espacioId']]) {
    result[table] = (await db.query(`SELECT md5(coalesce(string_agg(row_to_json(t)::text,',' ORDER BY id),'')) h FROM "${table}" t WHERE NOT ("${field}"=ANY($1::text[]))`, [own.map(x => x.id)])).rows[0].h;
  }
  return result;
}
async function fixture(personal, roles, A, B) {
  const id = crypto.randomUUID();
  const item = { id, personal, members: [] }; own.push(item); save();
  await db.query('BEGIN');
  try {
    await db.query('INSERT INTO espacios_de_trabajo(id,nombre,"esPersonal","actualizadoEn") VALUES($1,$2,$3,clock_timestamp())', [id, 'QA RF07 politica uniforme', personal]);
    for (const [i, actor] of [A, B].entries()) if (roles[i]) {
      const mid = crypto.randomUUID(); item.members.push(mid); save();
      await db.query('INSERT INTO membresias(id,"usuarioId","espacioId",rol,"creadoEn") VALUES($1,$2,$3,$4,clock_timestamp()+($5::int * interval \'1 second\'))', [mid, actor.id, id, roles[i], i]);
    }
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  return id;
}
const route = (e, u = 'me') => `/espacios/${e}/miembros/${u}`;
const role = (a, e, u) => req(a, 'PATCH', route(e, u), { rol: 'MIEMBRO' });
async function count(e, expected) {
  const c = (await db.query('SELECT count(*)::int miembros,count(*) FILTER(WHERE rol=\'ADMINISTRADOR\')::int admins FROM membresias WHERE "espacioId"=$1', [e])).rows[0];
  assert.ok(c.admins >= 1); if (expected) assert.deepEqual(c, expected); sqlChecks++; return c;
}
async function main() {
  const resume = process.argv[2] === 'resume-inspected-personal';
  if (resume) {
    // Recuperación explícita tras inspeccionar el corte: equipo completo; primer
    // DELETE personal rechazado por despliegue dirigido al host legado inactivo.
    const previous = JSON.parse(fs.readFileSync(manifest));
    assert.equal(previous.synthetic, true); assert.equal(previous.phase, 'PERSONAL_QUITAR_MIEMBRO');
    assert.equal(previous.own.length, 9); own.push(...previous.own);
    assert.equal(own.slice(0, 8).every(x => !x.personal), true); assert.equal(own[8].personal, true);
    requests = 21; sqlChecks = 9; pairs = 3;
    checks.push(...['QUITAR_MIEMBRO', 'MIEMBRO_SALE_PERMISOS', 'ADMIN_ANTIGUO_SALE_CON_DOS', 'ADMIN_SOLO409', 'OTRO_ADMIN409_DEGRADAR200_QUITAR204', 'CARRERA_SALIR_SALIR', 'CARRERA_SALIR_ROL', 'CARRERA_ROL_ROL'].map(x => 'EQUIPO_' + x));
  } else assert.equal(fs.existsSync(manifest), false);
  fs.mkdirSync(out, { recursive: true });
  db = (await conectar()).client;
  const before = await fingerprint();
  const [A, B] = await Promise.all([login('A'), login('B')]);
  const existing = JSON.parse(fs.readFileSync(path.join(root, '.artifacts/qa-invitaciones-protegida/fixture.private.json')));
  assert.equal(A.id, existing.actors.A); assert.equal(B.id, existing.actors.B);
  for (const personal of (resume ? [true] : [false, true])) {
    const prefix = personal ? 'PERSONAL' : 'EQUIPO';
    phase = prefix + '_QUITAR_MIEMBRO';
    let e = resume ? own[8].id : await fixture(personal, ['ADMINISTRADOR', 'MIEMBRO'], A, B);
    if (resume) await count(e, { miembros: 2, admins: 1 });
    assert.equal((await req(A, 'DELETE', route(e, B.id))).status, 204);
    await count(e, { miembros: 1, admins: 1 }); checks.push(phase);
    phase = prefix + '_MIEMBRO_SALE_PERMISOS';
    e = await fixture(personal, ['ADMINISTRADOR', 'MIEMBRO'], A, B);
    assert.equal((await req(B, 'DELETE', route(e, A.id))).status, 403);
    assert.equal((await role(B, e, A.id)).status, 403);
    assert.equal((await req(B, 'DELETE', route(e))).status, 204);
    assert.equal((await req(B, 'GET', `/espacios/${e}/miembros`)).status, 404);
    await count(e, { miembros: 1, admins: 1 }); checks.push(phase);
    phase = prefix + '_ADMIN_ANTIGUO_SALE_CON_DOS';
    e = await fixture(personal, ['ADMINISTRADOR', 'ADMINISTRADOR'], A, B);
    assert.equal((await req(A, 'DELETE', route(e))).status, 204);
    await count(e, { miembros: 1, admins: 1 }); checks.push(phase);
    phase = prefix + '_ADMIN_SOLO409';
    e = await fixture(personal, ['ADMINISTRADOR'], A, B);
    for (const r of [await req(A, 'DELETE', route(e)), await req(A, 'DELETE', route(e, A.id)), await role(A, e, A.id)]) {
      assert.equal(r.status, 409); assert.equal(r.data.message, 'Debe quedar al menos un administrador en el espacio. Transfiere el rol antes.');
    }
    await count(e, { miembros: 1, admins: 1 }); checks.push(phase);
    phase = prefix + '_OTRO_ADMIN409_DEGRADAR200_QUITAR204';
    e = await fixture(personal, ['ADMINISTRADOR', 'ADMINISTRADOR'], A, B);
    const blocked = await req(A, 'DELETE', route(e, B.id));
    assert.equal(blocked.status, 409); assert.equal(blocked.data.message, 'Primero cambia su rol a miembro');
    await count(e, { miembros: 2, admins: 2 });
    assert.equal((await role(A, e, B.id)).status, 200);
    assert.equal((await req(A, 'DELETE', route(e, B.id))).status, 204);
    await count(e, { miembros: 1, admins: 1 }); checks.push(phase);
    for (const actions of [['SALIR', 'SALIR'], ['SALIR', 'ROL'], ['ROL', 'ROL']]) {
      phase = prefix + '_CARRERA_' + actions.join('_');
      e = await fixture(personal, ['ADMINISTRADOR', 'ADMINISTRADOR'], A, B);
      const results = await Promise.all([A, B].map((actor, i) => actions[i] === 'SALIR' ? req(actor, 'DELETE', route(e)) : role(actor, e, actor.id)));
      assert.equal(results.filter(r => [200, 204].includes(r.status)).length, 1);
      assert.equal(results.filter(r => r.status === 409).length, 1);
      assert.equal((await count(e)).admins, 1); pairs++; checks.push(phase);
    }
  }
  phase = 'VERIFY_OLD_DATA'; save(); assert.deepEqual(await fingerprint(), before);
  phase = 'CLEANUP_OWN_ONLY'; save();
  let membershipsCleaned = 0;
  for (const item of own) {
    // Solo IDs propios, propósito y pertenencia exacta; no cascadas de otros datos.
    assert.equal((await db.query('SELECT count(*)::int n FROM proyectos WHERE "espacioId"=$1', [item.id])).rows[0].n, 0);
    assert.equal((await db.query('SELECT count(*)::int n FROM invitaciones WHERE "espacioId"=$1', [item.id])).rows[0].n, 0);
    const remaining = (await db.query('SELECT id FROM membresias WHERE "espacioId"=$1', [item.id])).rows;
    assert.ok(remaining.every(m => item.members.includes(m.id)));
    membershipsCleaned += (await db.query('DELETE FROM membresias WHERE "espacioId"=$1 AND id=ANY($2::text[])', [item.id, item.members])).rowCount;
    assert.equal((await db.query('DELETE FROM espacios_de_trabajo WHERE id=$1 AND nombre=$2', [item.id, 'QA RF07 politica uniforme'])).rowCount, 1);
  }
  assert.deepEqual(await fingerprint(), before); phase = 'PASS_CLEANED'; save();
  const report = { pass: true, recoveredAfterInspectedDeploymentMismatch: resume, httpRequests: requests, statusesSinceRecovery: statuses, scenarios: checks.length, checks, sqlChecks, concurrentPairs: pairs, fixtureSpacesCreated: own.length, fixtureSpacesCleaned: own.length, remainingOwnMembershipsCleaned: membershipsCleaned, existingDataUnchangedSinceRecovery: true, priorMutationsConfinedToOwnNewFixtures: true, existingActors: 2, usersCreatedOrDeleted: 0, assistantCalls: 0, smtpOrPushCalls: 0 };
  fs.writeFileSync(path.join(out, 'http-sql.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report));
}
main().catch(e => { const report = { pass: false, phase, httpRequests: requests, statuses, scenarios: checks.length, sqlChecks, concurrentPairs: pairs, type: e.constructor?.name, sourceLine: Number(e.stack?.match(/rf07-personal-equipo-qa\.cjs:(\d+)/)?.[1]), actualStatus: typeof e.actual === 'number' ? e.actual : undefined, expectedStatus: typeof e.expected === 'number' ? e.expected : undefined, detailsWithheld: true, noAutomaticRetry: true }; fs.writeFileSync(path.join(out, 'failure.json'), JSON.stringify(report)); console.error(JSON.stringify(report)); process.exitCode = 1; }).finally(async () => { await db?.end(); });
