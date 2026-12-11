// Solo este clúster temporal creado explícitamente para la QA del 11/12/2026.
// Ejecutar desde la copia git archive compilada, nunca desde el árbol operativo.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const root = path.resolve((process.env.SAM_QA_ROOT || (() => { throw new Error('SAM_QA_ROOT_REQUIRED'); })()));
if (path.resolve(process.cwd()).toLowerCase() !== path.resolve(root, 'src').toLowerCase()) throw Error('Directorio QA incorrecto');
const lib = (name) => require(path.join(process.cwd(), 'node_modules', name));
const { Client } = lib('pg');
const password = fs.readFileSync(path.join(root, 'pw'), 'utf8');
const config = { host: '127.0.0.1', port: 55433, user: 'qa_sam_isolated', password, database: 'sam_rfqa_push' };
process.env.DATABASE_URL = `postgresql://qa_sam_isolated:${encodeURIComponent(password)}@127.0.0.1:55433/sam_rfqa_push`;
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
process.env.PUSH_SCHEDULER_ENABLED = 'false';
const { PrismaClient } = lib('@prisma/client');
const { PrismaPg } = lib('@prisma/adapter-pg');
const { Test } = lib('@nestjs/testing');
const { ValidationPipe } = lib('@nestjs/common');
const request = lib('supertest');
const jwt = lib('jsonwebtoken');
const { AppModule } = require(path.join(process.cwd(), 'qa-dist', 'app.module.js'));
const prisma = new PrismaClient({ adapter: new PrismaPg(process.env.DATABASE_URL) });
const runId = crypto.randomBytes(8).toString('hex');
let app, a, b, esp, other, project, label, foreign, parent, tokenA, tokenB, tasks = {};

before(async () => {
  const pg = new Client(config);
  await pg.connect();
  const row = (await pg.query(`SELECT current_user AS usr,current_database() AS db,current_setting('data_directory') AS dir,inet_server_port() AS port,system_identifier::text AS sysid FROM pg_control_system()`)).rows[0];
  await pg.end();
  assert.equal(row.usr, 'qa_sam_isolated'); assert.equal(row.db, 'sam_rfqa_push');
  assert.equal(row.port, 55433); assert.equal(row.sysid, (process.env.SAM_QA_SYSTEM_IDENTIFIER || (() => { throw new Error('SAM_QA_SYSTEM_IDENTIFIER_REQUIRED'); })()));
  assert.equal(path.resolve(row.dir).toLowerCase(), path.resolve(root, 'pgdata').toLowerCase());
  await prisma.$connect();
  a = await prisma.usuario.create({ data: { nombre: 'QA A', email: `qa-a-${runId}@invalid.test`, passwordHash: 'fixture' } });
  b = await prisma.usuario.create({ data: { nombre: 'QA B', email: `qa-b-${runId}@invalid.test`, passwordHash: 'fixture' } });
  esp = await prisma.espacioDeTrabajo.create({ data: { nombre: 'QA A', membresias: { create: { usuarioId: a.id, rol: 'ADMINISTRADOR' } } } });
  other = await prisma.espacioDeTrabajo.create({ data: { nombre: 'QA B', membresias: { create: { usuarioId: b.id, rol: 'ADMINISTRADOR' } } } });
  project = await prisma.proyecto.create({ data: { nombre: 'QA Proyecto', espacioId: esp.id } });
  label = await prisma.etiqueta.create({ data: { nombre: 'QA etiqueta', espacioId: esp.id } });
  foreign = await prisma.etiqueta.create({ data: { nombre: 'QA ajena', espacioId: other.id } });
  const old = new Date('2020-01-01T00:00:00Z');
  for (const estado of ['PENDIENTE', 'EN_CURSO', 'HECHA']) {
    tasks[estado] = await prisma.tarea.create({ data: { titulo: `Filtro ${estado}`, proyectoId: project.id, estado, fechaLimite: old } });
  }
  parent = await prisma.tarea.create({ data: { titulo: 'Padre QA', proyectoId: project.id } });
  tokenA = jwt.sign({ sub: a.id, tokenVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '10m' });
  tokenB = jwt.sign({ sub: b.id, tokenVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '10m' });
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = module.createNestApplication({ logger: false });
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.init();
});
after(async () => { if (app) await app.close(); await prisma.$disconnect(); });
const auth = (req, token) => req.set('Authorization', `Bearer ${token}`);

for (const estado of ['PENDIENTE', 'EN_CURSO', 'HECHA']) {
  test(`RF16: intersección ${estado} y vencidas`, async () => {
    const r = await auth(request(app.getHttpServer()).get(`/api/v1/proyectos/${project.id}/tareas`).query({ estado, vencidas: true }), tokenA);
    assert.equal(r.status, 200); assert.deepEqual(r.body.datos.map(t => t.id), estado === 'HECHA' ? [] : [tasks[estado].id]);
  });
}
test('RF16: usuario ajeno no consulta proyecto', async () => {
  const r = await auth(request(app.getHttpServer()).get(`/api/v1/proyectos/${project.id}/tareas`), tokenB);
  assert.ok([403, 404].includes(r.status));
});
test('RF12: etiquetas válidas deduplicadas se persisten', async () => {
  const r = await auth(request(app.getHttpServer()).post(`/api/v1/tareas/${parent.id}/subtareas`).send({ titulo: 'Con etiquetas', etiquetas: [label.id, label.id] }), tokenA);
  assert.equal(r.status, 201); assert.deepEqual(r.body.etiquetas.map(x => x.id), [label.id]);
  const saved = await prisma.tarea.findUniqueOrThrow({ where: { id: r.body.id }, include: { etiquetas: true } });
  assert.equal(saved.tareaPadreId, parent.id); assert.deepEqual(saved.etiquetas.map(x => x.etiquetaId), [label.id]);
});
test('RF12: etiqueta ajena rechazada sin escritura', async () => {
  const beforeCount = await prisma.tarea.count({ where: { tareaPadreId: parent.id } });
  const r = await auth(request(app.getHttpServer()).post(`/api/v1/tareas/${parent.id}/subtareas`).send({ titulo: 'Ajena', etiquetas: [foreign.id] }), tokenA);
  assert.equal(r.status, 400); assert.equal(await prisma.tarea.count({ where: { tareaPadreId: parent.id } }), beforeCount);
});
test('RF12: usuario ajeno no puede crear subtarea', async () => {
  const r = await auth(request(app.getHttpServer()).post(`/api/v1/tareas/${parent.id}/subtareas`).send({ titulo: 'No autorizado', etiquetas: [label.id] }), tokenB);
  assert.ok([403, 404].includes(r.status));
  assert.equal(await prisma.tarea.count({ where: { titulo: 'No autorizado', tareaPadreId: parent.id } }), 0);
});
test('RF12: ocho escrituras concurrentes mantienen una relación por etiqueta', async () => {
  const results = await Promise.all(Array.from({ length: 8 }, (_, i) => auth(request(app.getHttpServer()).post(`/api/v1/tareas/${parent.id}/subtareas`).send({ titulo: `Concurrente ${i}`, etiquetas: [label.id, label.id] }), tokenA)));
  assert.deepEqual(results.map(r => r.status), Array(8).fill(201));
  const ids = results.map(r => r.body.id); assert.equal(new Set(ids).size, 8);
  const rows = await prisma.tareaEtiqueta.findMany({ where: { tareaId: { in: ids } } });
  assert.equal(rows.length, 8); assert.ok(rows.every(x => x.etiquetaId === label.id));
});
test('RF13: mover tarea y subtareas a proyecto del mismo espacio', async () => {
  const dest = await prisma.proyecto.create({ data: { nombre: 'Destino QA', espacioId: esp.id } });
  const r = await auth(request(app.getHttpServer()).post(`/api/v1/tareas/${parent.id}/mover`).send({ proyectoId: dest.id }), tokenA);
  assert.equal(r.status, 200); assert.equal(r.body.proyectoId, dest.id);
  const family = await prisma.tarea.findMany({ where: { OR: [{ id: parent.id }, { tareaPadreId: parent.id }] } });
  assert.equal(family.length, 10); assert.ok(family.every(x => x.proyectoId === dest.id));
});
test('RF13: ajeno no puede mover tarea', async () => {
  const r = await auth(request(app.getHttpServer()).post(`/api/v1/tareas/${parent.id}/mover`).send({ proyectoId: project.id }), tokenB);
  assert.ok([403, 404].includes(r.status));
});
