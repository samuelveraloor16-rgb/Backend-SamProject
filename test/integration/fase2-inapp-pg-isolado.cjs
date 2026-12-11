'use strict';
// QA exclusivamente en una base NUEVA del clúster temporal autorizado. No prod.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve((process.env.SAM_QA_ROOT || (() => { throw new Error('SAM_QA_ROOT_REQUIRED'); })()));
assert.equal(path.resolve(process.cwd()).toLowerCase(), path.join(root, 'fase2-src').toLowerCase());
const { Client } = require('pg');
const password = fs.readFileSync(path.join(root, 'pw'), 'utf8');
const dbName = 'sam_fase2_inapp_20261211';
const config = { host: '127.0.0.1', port: 55433, user: 'qa_sam_isolated', password };
const migrations = [
  '20261117232918_init', '20261120000000_rf19', '20261121000000_idempotencia_generacion',
  '20261125120000_rf20_push_persistence', '20261125130000_rf20_dispatch_journal',
  '20261125180000_rf21_preferencias', '20261126120000_rf21_inapp',
  '20261126180000_rf21_correo', '20261126210000_rf22_historial_finalizaciones',
  '20261127190000_historial_general_expansivo',
];
process.env.DATABASE_URL = `postgresql://${config.user}:${encodeURIComponent(password)}@127.0.0.1:55433/${dbName}`;
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
process.env.COMENTARIOS_HMAC_CLAVE_ACTIVA = 'qa';
process.env.COMENTARIOS_HMAC_CLAVES = JSON.stringify({ qa: crypto.randomBytes(32).toString('hex') });
process.env.PUSH_SCHEDULER_ENABLED = 'false';
process.env.EXPO_PUSH_ENABLED = 'false';
const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const { Test } = require('@nestjs/testing');
const { ValidationPipe } = require('@nestjs/common');
const { SchedulerRegistry } = require('@nestjs/schedule');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { AppModule } = require('./qa-dist/app.module.js');
const { DetectorVencimientos } = require('./qa-dist/aplicacion/push/detector-vencimientos.js');
const { PushDispatcher } = require('./qa-dist/aplicacion/push/push-dispatcher.js');
const prisma = new PrismaClient({ adapter: new PrismaPg(process.env.DATABASE_URL) });
const result = { database: dbName, zeroInitialRows: false, migrations, http: 0, checks: [], automatic: false, ticks: [], externalCalls: 0 };
let app, a, b, team, project, ta, tb;
const check = async (name, fn) => { await fn(); result.checks.push(name); };
const http = async (method, url, token, body, key) => {
  result.http++;
  let r = request(app.getHttpServer())[method]('/api/v1' + url);
  if (token) r = r.set('Authorization', 'Bearer ' + token);
  if (key) r = r.set('Idempotency-Key', key);
  if (body !== undefined) r = r.send(body);
  return r;
};
const notifications = async token => { const r = await http('get', '/notificaciones?leida=false&pageSize=100', token); assert.equal(r.status, 200); return r.body; };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function start() {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  // Si algún camino externo se invocara, fallaría antes de resolver el proveedor.
  module.get(PushDispatcher).despachar = async () => { result.externalCalls++; throw Error('EXTERNAL_FORBIDDEN'); };
  const detector = module.get(DetectorVencimientos);
  const original = detector.ejecutar.bind(detector);
  detector.ejecutar = async (...args) => {
    assert.equal(args[3], 'SOLO_INAPP'); assert.equal(args[1], 100);
    const r = await original(...args);
    result.ticks.push({ mode: args[3], limit: args[1], examinados: r.examinados, generadas: r.encolados, at: Date.now() });
    return r;
  };
  app = module.createNestApplication({ logger: false });
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.init();
  assert.deepEqual(app.get(SchedulerRegistry).getIntervals().sort(), ['rf20-push', 'rf21-inapp-reminders']);
}
async function waitTicks(count) {
  const until = Date.now() + 75_000;
  while (result.ticks.length < count && Date.now() < until) await sleep(100);
  assert.ok(result.ticks.length >= count, 'El timer real de 60s no completó el lote');
}
async function main() {
  const admin = new Client({ ...config, database: 'postgres' }); await admin.connect();
  const row = (await admin.query(`SELECT current_user usr,current_setting('data_directory') dir,inet_server_port() port,system_identifier::text sysid FROM pg_control_system()`)).rows[0];
  assert.equal(row.usr, config.user); assert.equal(row.port, 55433); assert.equal(row.sysid, (process.env.SAM_QA_SYSTEM_IDENTIFIER || (() => { throw new Error('SAM_QA_SYSTEM_IDENTIFIER_REQUIRED'); })()));
  assert.equal(path.resolve(row.dir).toLowerCase(), path.join(root, 'pgdata').toLowerCase());
  assert.equal((await admin.query('SELECT 1 FROM pg_database WHERE datname=$1', [dbName])).rowCount, 0, 'No reutilizar una BD con datos');
  await admin.query(`CREATE DATABASE "${dbName}"`); await admin.end();
  const sql = new Client({ ...config, database: dbName }); await sql.connect();
  for (const migration of migrations) await sql.query(fs.readFileSync(path.join('prisma', 'migrations', migration, 'migration.sql'), 'utf8'));
  assert.equal((await sql.query('SELECT count(*)::int n FROM usuarios')).rows[0].n, 0); result.zeroInitialRows = true;
  await prisma.$connect();
  a = await prisma.usuario.create({ data: { nombre: 'QA A', email: 'fase2-a@invalid.test', passwordHash: 'no-login-fixture' } });
  b = await prisma.usuario.create({ data: { nombre: 'QA B', email: 'fase2-b@invalid.test', passwordHash: 'no-login-fixture' } });
  team = await prisma.espacioDeTrabajo.create({ data: { nombre: 'QA Fase2', asistenteActivo: false, membresias: { create: [{ usuarioId: a.id, rol: 'ADMINISTRADOR' }, { usuarioId: b.id, rol: 'MIEMBRO' }] } } });
  project = await prisma.proyecto.create({ data: { nombre: 'QA Fase2', espacioId: team.id } });
  ta = jwt.sign({ sub: a.id, tokenVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '15m' });
  tb = jwt.sign({ sub: b.id, tokenVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '15m' });
  await start();
  let task, sub, assignment;
  await check('tarea y subtarea: asignación TX, no-op no duplica, autor no recibe', async () => {
    let r = await http('post', `/proyectos/${project.id}/tareas`, ta, { titulo: 'QA tarea', responsableId: b.id });
    assert.equal(r.status, 201); task = r.body;
    r = await http('post', `/tareas/${task.id}/subtareas`, ta, { titulo: 'QA subtarea', responsableId: b.id });
    assert.equal(r.status, 201); sub = r.body;
    r = await http('patch', `/tareas/${task.id}`, ta, { responsableId: b.id }); assert.equal(r.status, 200);
    const ns = await notifications(tb); assert.equal(ns.meta.total, 2); assert.ok(ns.datos.every(n => n.tipo === 'TAREA_ASIGNADA'));
    assignment = ns.datos.find(n => n.datos.tareaId === task.id);
    assert.equal((await notifications(ta)).meta.total, 0);
    assert.equal(await prisma.identidadAviso.count(), 2);
  });
  await check('marcado propio idempotente, badge query, aviso ajeno404 y sinJWT401', async () => {
    assert.equal((await http('patch', `/notificaciones/${assignment.id}/leida`, ta, {})).status, 404);
    assert.equal((await http('get', '/notificaciones')).status, 401);
    for (let i = 0; i < 2; i++) { const r = await http('patch', `/notificaciones/${assignment.id}/leida`, tb, {}); assert.equal(r.status, 200); assert.equal(r.body.leida, true); }
    assert.equal((await notifications(tb)).meta.total, 1);
  });
  await check('comentario y mención actuales, dedupe receptor/autor y replay', async () => {
    const c = await http('post', `/tareas/${task.id}/comentarios`, ta, { texto: 'Comentario QA' }, 'qa-comentario'); assert.equal(c.status, 201);
    const text = `QA @[${b.id}] @[${b.id}] @[${a.id}]`;
    const m = await http('post', `/tareas/${task.id}/comentarios`, ta, { texto: text }, 'qa-mencion'); assert.equal(m.status, 201);
    const replay = await http('post', `/tareas/${task.id}/comentarios`, ta, { texto: text }, 'qa-mencion');
    assert.equal(replay.status, 201); assert.equal(replay.body.id, m.body.id); assert.equal(replay.headers['idempotency-replayed'], 'true');
    const ns = await notifications(tb); assert.equal(ns.meta.total, 3);
    assert.equal(ns.datos.filter(n => n.tipo === 'COMENTARIO').length, 1); assert.equal(ns.datos.filter(n => n.tipo === 'MENCION').length, 1);
    assert.equal((await notifications(ta)).meta.total, 0);
    assert.equal(await prisma.comentario.count(), 2);
    assert.equal((await http('patch', `/espacios/${team.id}/miembros/${a.id}`, tb, { rol: 'MIEMBRO' })).status, 403);
  });
  // Todos los tiempos son actuales y exclusivos de esta BD vacía, sin backfill real.
  const now = Date.now(); const soon = new Date(now + 3_600_000), past = new Date(now - 3_600_000);
  let due, overdue, archivedTask, done, noRecipient, noAccess, outside;
  await check('fixtures de elegibilidad y epochs SQL UTC reales', async () => {
    await prisma.preferenciaNotificacion.create({ data: { usuarioId: b.id, tipo: 'TAREA_POR_VENCER', inApp: false, push: false, correo: false } });
    await prisma.preferenciaNotificacion.create({ data: { usuarioId: b.id, tipo: 'TAREA_VENCIDA', inApp: false, push: false, correo: false } });
    const make = (titulo, extra = {}) => prisma.tarea.create({ data: { titulo, proyectoId: project.id, responsableId: b.id, fechaLimite: soon, ...extra } });
    due = await make('Por vencer'); overdue = await make('Vencida', { fechaLimite: past, tareaPadreId: task.id });
    done = await make('Hecha', { estado: 'HECHA' }); noRecipient = await make('Sin responsable', { responsableId: null });
    outside = await make('Fuera 24h', { fechaLimite: new Date(now + 48 * 3_600_000) });
    const archived = await prisma.proyecto.create({ data: { nombre: 'Archivado', espacioId: team.id, archivado: true } });
    archivedTask = await make('Archivada', { proyectoId: archived.id });
    const privateSpace = await prisma.espacioDeTrabajo.create({ data: { nombre: 'QA privado', asistenteActivo: false, membresias: { create: { usuarioId: a.id, rol: 'ADMINISTRADOR' } } } });
    const privateProject = await prisma.proyecto.create({ data: { nombre: 'QA privado', espacioId: privateSpace.id } });
    noAccess = await make('Responsable sin acceso', { proyectoId: privateProject.id });
    const epochs = (await sql.query(`SELECT id,extract(epoch FROM "fechaLimite")::float8 epoch FROM tareas WHERE id=ANY($1)`, [[due.id, overdue.id]])).rows;
    for (const r of epochs) assert.ok(Math.abs(r.epoch * 1000 - (r.id === due.id ? soon.getTime() : past.getTime())) < 2);
    result.utcEpochsVerified = true;
  });
  await check('timer60s real con flags externosfalse: recordatorios aun inAppfalse', async () => {
    await waitTicks(1);
    const ns = await notifications(tb);
    assert.equal(ns.datos.filter(n => n.tipo === 'TAREA_POR_VENCER').length, 1);
    assert.equal(ns.datos.filter(n => n.tipo === 'TAREA_VENCIDA').length, 1);
    assert.ok(!ns.datos.some(n => [archivedTask, done, noRecipient, noAccess, outside].some(t => t.id === n.datos.tareaId)));
    assert.equal(await prisma.pushOutbox.count(), 4); // Solo los cuatro eventos TX anteriores.
    assert.equal(await prisma.correoOutbox.count(), 0);
    assert.equal(result.externalCalls, 0); result.automatic = true;
  });
  await check('tick repetido real sin nuevos eventos ni identidades', async () => {
    const before = await prisma.identidadAviso.count();
    await waitTicks(2); assert.equal(await prisma.identidadAviso.count(), before);
    assert.equal(result.ticks.at(-1).generadas, 0);
  });
  await check('restart del scheduler real conserva dedupe persistida y no-op', async () => {
    const before = await prisma.notificacion.count(); const ticks = result.ticks.length;
    await app.close(); await start(); await waitTicks(ticks + 1);
    assert.equal(await prisma.notificacion.count(), before); assert.equal(result.ticks.at(-1).generadas, 0);
  });
  await check('revocación actual oculta listado y lectura404, comentario ajeno404', async () => {
    // Solo membresía creada en esta BD QA nueva, ningún dato real.
    await prisma.membresia.delete({ where: { usuarioId_espacioId: { usuarioId: b.id, espacioId: team.id } } });
    assert.equal((await notifications(tb)).meta.total, 0);
    assert.equal((await http('patch', `/notificaciones/${assignment.id}/leida`, tb, {})).status, 404);
    assert.equal((await http('post', `/tareas/${task.id}/comentarios`, tb, { texto: 'No autorizado' }, 'qa-revocado')).status, 404);
  });
  result.final = { users: await prisma.usuario.count(), notifications: await prisma.notificacion.count(), identities: await prisma.identidadAviso.count(), pushOutbox: await prisma.pushOutbox.count(), correoOutbox: await prisma.correoOutbox.count() };
  await sql.end();
}
main().then(() => { fs.writeFileSync('fase2-result.json', JSON.stringify(result, null, 2)); console.log(JSON.stringify(result)); })
  .catch(error => { console.error(error); process.exitCode = 1; })
  .finally(async () => { await app?.close(); await prisma.$disconnect(); });
