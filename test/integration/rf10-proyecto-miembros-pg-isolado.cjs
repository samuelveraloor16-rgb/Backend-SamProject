/** RF10: HTTP TCP Nest/JWT -> Prisma/PG existente, exclusivamente QA55433.
 * Ejecutar desde git archive en <SAM_QA_ROOT>/rf10-src, compilado qa-dist.
 * Sin .env, DDL, migraciones, proveedor IA ni credenciales reales.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve((process.env.SAM_QA_ROOT || (() => { throw new Error('SAM_QA_ROOT_REQUIRED'); })()));
assert.equal(path.resolve(process.cwd()).toLowerCase(), path.resolve(root, 'rf10-src').toLowerCase());
assert.ok(!fs.existsSync('.env'));
const { Client } = require('pg');
const password = fs.readFileSync(path.join(root, 'pw'), 'utf8');
const pgConfig = { host: '127.0.0.1', port: 55433, user: 'qa_sam_isolated', password, database: 'sam_rfqa_push' };
process.env.DATABASE_URL = `postgresql://qa_sam_isolated:${encodeURIComponent(password)}@127.0.0.1:55433/sam_rfqa_push`;
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
process.env.PUSH_SCHEDULER_ENABLED = 'false';
const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const { Test } = require('@nestjs/testing');
const { ValidationPipe } = require('@nestjs/common');
const bcrypt = require('bcrypt');
const { AppModule } = require(path.join(process.cwd(), 'qa-dist', 'app.module.js'));
const prisma = new PrismaClient({ adapter: new PrismaPg(process.env.DATABASE_URL) });
const run = crypto.randomBytes(8).toString('hex');
const base = 'http://127.0.0.1:3008/api/v1';
let app, admin, member, outsider, space, inbox, project, token, adminToken, foreignToken;
let initialMemberships;
const candidates = [];
const counts = {};
const ids = values => values.map(x => x.id).sort();
async function http(method, url, body, status = 200, jwt = token) {
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  counts[res.status] = (counts[res.status] || 0) + 1;
  assert.equal(res.status, status, `${method} ${url}`);
  return res.status === 204 ? null : res.json();
}
async function memberships() {
  return prisma.membresia.findMany({ where: { espacioId: space.id }, orderBy: { usuarioId: 'asc' } });
}
async function state() {
  return JSON.stringify(await prisma.proyecto.findUniqueOrThrow({ where: { id: project.id }, include: { miembros: { orderBy: { usuarioId: 'asc' } } } }));
}
async function savedMembers(expected) {
  const rows = await prisma.proyectoMiembro.findMany({ where: { proyectoId: project.id } });
  assert.deepEqual(rows.map(r => r.usuarioId).sort(), [...expected].sort());
  assert.deepEqual(await memberships(), initialMemberships, 'RF10 nunca cambia roles/membresias del espacio');
}
before(async () => {
  const pg = new Client(pgConfig);
  await pg.connect();
  try {
    const r = (await pg.query(`SELECT current_user AS usr,current_database() AS db,current_setting('data_directory') AS dir,inet_server_port() AS port,system_identifier::text AS sysid FROM pg_control_system()`)).rows[0];
    assert.equal(r.usr, 'qa_sam_isolated'); assert.equal(r.db, 'sam_rfqa_push');
    assert.equal(r.port, 55433); assert.equal(r.sysid, (process.env.SAM_QA_SYSTEM_IDENTIFIER || (() => { throw new Error('SAM_QA_SYSTEM_IDENTIFIER_REQUIRED'); })()));
    assert.equal(path.resolve(r.dir).toLowerCase(), path.resolve(root, 'pgdata').toLowerCase());
  } finally { await pg.end(); }
  await prisma.$connect();
  const pass = crypto.randomBytes(24).toString('base64url');
  const passwordHash = await bcrypt.hash(pass, 10);
  const user = role => prisma.usuario.create({ data: { nombre: `RF10 ${role}`, email: `rf10-${role}-${run}@invalid.test`, passwordHash } });
  admin = await user('admin'); member = await user('member'); outsider = await user('foreign');
  space = await prisma.espacioDeTrabajo.create({ data: { nombre: `RF10 ${run}`, membresias: { create: [{ usuarioId: admin.id, rol: 'ADMINISTRADOR' }, { usuarioId: member.id, rol: 'MIEMBRO' }] } } });
  for (let i = 0; i < 21; i++) {
    const u = await user(`candidate${i}`); candidates.push(u);
    await prisma.membresia.create({ data: { espacioId: space.id, usuarioId: u.id, rol: 'MIEMBRO' } });
  }
  await prisma.espacioDeTrabajo.create({ data: { nombre: `RF10 ajeno ${run}`, membresias: { create: { usuarioId: outsider.id, rol: 'ADMINISTRADOR' } } } });
  inbox = await prisma.proyecto.create({ data: { nombre: 'Bandeja de entrada', espacioId: space.id, esBandejaDeEntrada: true } });
  initialMemberships = await memberships();
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = mod.createNestApplication({ logger: false });
  app.setGlobalPrefix('api/v1');
  app.use((req, res, next) => {
    const routes = [['POST', /^\/api\/v1\/auth\/login$/], ['GET', /^\/api\/v1\/espacios\/[^/]+\/miembros$/], ['GET', /^\/api\/v1\/espacios\/[^/]+\/proyectos$/], ['POST', /^\/api\/v1\/espacios\/[^/]+\/proyectos$/], ['GET', /^\/api\/v1\/proyectos\/[^/]+$/], ['PATCH', /^\/api\/v1\/proyectos\/[^/]+$/], ['DELETE', /^\/api\/v1\/proyectos\/[^/]+$/], ['POST', /^\/api\/v1\/proyectos\/[^/]+\/archivar$/]];
    if (!routes.some(([m, re]) => req.method === m && re.test(req.path))) return res.status(404).end();
    next();
  });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.listen(3008, '127.0.0.1');
  for (const [u, assign] of [[member, t => { token = t; }], [admin, t => { adminToken = t; }], [outsider, t => { foreignToken = t; }]]) {
    assign((await http('POST', '/auth/login', { email: u.email, contrasena: pass })).accessToken);
  }
  console.log(JSON.stringify({ qa: 'RF10 HTTP TCP PostgreSQL', pid: process.pid, port: 55433, run }));
});
after(async () => {
  if (app) await app.close();
  await prisma.$disconnect();
  console.log(JSON.stringify({ qa: 'RF10 cierre', counts, fixturesSoloQA: true }));
});
test('selector de espacio paginado23: usuarioId, no id de Membresia; roles intactos', async () => {
  const a = await http('GET', `/espacios/${space.id}/miembros?page=1`);
  const b = await http('GET', `/espacios/${space.id}/miembros?page=2`);
  assert.equal(a.datos.length, 20); assert.equal(b.datos.length, 3);
  assert.equal(a.meta.total, 23); assert.equal(b.meta.totalAdministradores, 1);
  assert.deepEqual([...a.datos, ...b.datos].map(x => x.usuarioId).sort(), initialMemberships.map(x => x.usuarioId).sort());
  await http('GET', `/espacios/${space.id}/miembros`, undefined, 404, foreignToken);
});
test('alta por MIEMBRO con todos23, deduplicado y creador automático; ficha completa no paginada', async () => {
  project = await http('POST', `/espacios/${space.id}/proyectos`, { nombre: 'RF10 completo', descripcion: 'Ficha QA', fechaInicio: '2026-12-01T00:00:00.000Z', fechaFin: '2026-12-31T00:00:00.000Z', miembros: [admin.id, ...candidates.map(x => x.id), candidates[0].id] }, 201);
  assert.equal(project.miembros.length, 23);
  await savedMembers(initialMemberships.map(x => x.usuarioId));
  const detail = await http('GET', `/proyectos/${project.id}`);
  assert.deepEqual(ids(detail.miembros), ids(project.miembros));
  assert.equal(detail.descripcion, 'Ficha QA'); assert.equal(detail.fechaFin, '2026-12-31T00:00:00.000Z');
  for (const u of detail.miembros) assert.deepEqual(Object.keys(u).sort(), ['email', 'id', 'nombre']);
  const listed = await http('GET', `/espacios/${space.id}/proyectos?pageSize=1`);
  assert.deepEqual(ids(listed.datos[0].miembros), ids(project.miembros));
});
test('PATCH reemplaza/agrega/quita/[]; omisión preserva, no exige actor en ProyectoMiembro', async () => {
  for (const expected of [[admin.id, candidates[0].id], [admin.id, candidates[0].id, member.id], [candidates[0].id], []]) {
    const p = await http('PATCH', `/proyectos/${project.id}`, { miembros: [...expected, ...expected] });
    assert.deepEqual(ids(p.miembros), [...expected].sort()); await savedMembers(expected);
    assert.deepEqual(ids((await http('GET', `/proyectos/${project.id}`)).miembros), [...expected].sort());
  }
  await http('PATCH', `/proyectos/${project.id}`, { descripcion: 'sin tocar miembros' });
  await savedMembers([]);
  await http('PATCH', `/proyectos/${project.id}`, { miembros: [member.id] }, 200, adminToken);
  await savedMembers([member.id]);
});
test('alta y edición con ajenos400: sin filas/cambios; body inválido400', async () => {
  const n = await prisma.proyecto.count({ where: { espacioId: space.id } });
  await http('POST', `/espacios/${space.id}/proyectos`, { nombre: 'rechazado', miembros: [outsider.id] }, 400);
  assert.equal(await prisma.proyecto.count({ where: { espacioId: space.id } }), n);
  const before = await state();
  for (const miembros of [[outsider.id], ['id-inexistente'], null, 'no-array', [1]]) await http('PATCH', `/proyectos/${project.id}`, { nombre: 'no persistir', miembros }, 400);
  assert.equal(await state(), before); await savedMembers([member.id]);
});
test('ajeno404 y sinJWT401; MIEMBRO no puede eliminar403; ningún write', async () => {
  const before = await state();
  await http('GET', `/proyectos/${project.id}`, undefined, 404, foreignToken);
  await http('PATCH', `/proyectos/${project.id}`, { miembros: [] }, 404, foreignToken);
  await http('POST', `/espacios/${space.id}/proyectos`, { nombre: 'no' }, 404, foreignToken);
  await http('PATCH', `/proyectos/${project.id}`, { miembros: [] }, 401, null);
  await http('GET', `/proyectos/${project.id}`, undefined, 401, null);
  await http('DELETE', `/proyectos/${project.id}`, undefined, 403);
  assert.equal(await state(), before);
});
test('archivado permite ficha/lista; rechaza edición miembros400, desarchivo restaura edición', async () => {
  await http('POST', `/proyectos/${project.id}/archivar`, { archivado: true });
  const before = await state();
  assert.equal((await http('GET', `/proyectos/${project.id}`)).archivado, true);
  const listado = await http('GET', `/espacios/${space.id}/proyectos?archivados=true`);
  assert.ok(listado.datos.some(p => p.id === project.id));
  await http('PATCH', `/proyectos/${project.id}`, { miembros: [] }, 400);
  assert.equal(await state(), before);
  await http('POST', `/proyectos/${project.id}/archivar`, { archivado: false });
  await http('PATCH', `/proyectos/${project.id}`, { miembros: [] }); await savedMembers([]);
});
test('Bandeja no eliminable ni archivable; RF10 no altera sus invariantes', async () => {
  await http('POST', `/proyectos/${inbox.id}/archivar`, { archivado: true }, 400, adminToken);
  await http('DELETE', `/proyectos/${inbox.id}`, undefined, 400, adminToken);
  const p = await http('GET', `/proyectos/${inbox.id}`);
  assert.equal(p.esBandejaDeEntrada, true); assert.equal(p.archivado, false);
  const list = await http('GET', `/espacios/${space.id}/proyectos`);
  assert.ok(!list.datos.some(x => x.id === inbox.id));
  assert.deepEqual(await memberships(), initialMemberships);
});
