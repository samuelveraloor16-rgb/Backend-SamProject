// Ejecutar únicamente en la exportación limpia historial-src del clúster QA conocido.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const root = path.resolve((process.env.SAM_QA_ROOT || (() => { throw new Error('SAM_QA_ROOT_REQUIRED'); })()));
assert.equal(path.resolve(process.cwd()).toLowerCase(), path.resolve(root, 'historial-src').toLowerCase());
const { Client } = require('pg');
const password = fs.readFileSync(path.join(root, 'pw'), 'utf8');
process.env.DATABASE_URL = `postgresql://qa_sam_isolated:${encodeURIComponent(password)}@127.0.0.1:55433/sam_rfqa_push`;
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
process.env.HISTORIAL_CURSOR_SECRET = crypto.randomBytes(32).toString('hex');
process.env.PUSH_SCHEDULER_ENABLED = 'false';
const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const { Test } = require('@nestjs/testing');
const { ValidationPipe } = require('@nestjs/common');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { AppModule } = require('./qa-dist/app.module.js');
const prisma = new PrismaClient({ adapter: new PrismaPg(process.env.DATABASE_URL) });
const pg = new Client({ connectionString: process.env.DATABASE_URL });
let app, a, b, esp, proyecto, parent, tokens, hijos;
const runId = crypto.randomBytes(8).toString('hex');
const api = (method, ruta, quien = 'a') => request(app.getHttpServer())[method](`/api/v1/${ruta}`).set('Authorization', `Bearer ${tokens[quien]}`);
const hist = (ruta, query = {}, quien = 'a') => api('get', ruta, quien).query(query);
const binario = ruta => api('get', ruta).buffer(true).parse((res, cb) => {
  const chunks = []; res.on('data', chunk => chunks.push(Buffer.from(chunk))); res.on('end', () => cb(null, Buffer.concat(chunks)));
});
before(async () => {
  await pg.connect();
  const r = (await pg.query(`SELECT current_user usr,current_database() db,current_setting('data_directory') dir,inet_server_port() port,system_identifier::text sysid FROM pg_control_system()`)).rows[0];
  assert.equal(r.usr, 'qa_sam_isolated'); assert.equal(r.db, 'sam_rfqa_push'); assert.equal(r.port, 55433);
  assert.equal(r.sysid, (process.env.SAM_QA_SYSTEM_IDENTIFIER || (() => { throw new Error('SAM_QA_SYSTEM_IDENTIFIER_REQUIRED'); })())); assert.equal(path.resolve(r.dir).toLowerCase(), path.resolve(root, 'pgdata').toLowerCase());
  // db push no instala funciones SQL. Solo función del lector, exacta del SQL versionado;
  // NO se certifican migraciones/constraints/triggers ni se alteran datos anteriores.
  const existe = (await pg.query("SELECT to_regprocedure('historial_detalle_valido(text,jsonb)') AS f")).rows[0].f;
  if (!existe) {
    const sql = fs.readFileSync('prisma/migrations/20261127190000_historial_general_expansivo/migration.sql', 'utf8');
    const funcion = sql.match(/CREATE FUNCTION historial_detalle_valido[\s\S]*?\$\$;/);
    assert.ok(funcion); await pg.query(funcion[0]);
  }
  await prisma.$connect();
  a = await prisma.usuario.create({ data: { nombre: 'QA Historial', email: `qa-hist-${runId}@invalid.test`, passwordHash: 'fixture' } });
  b = await prisma.usuario.create({ data: { nombre: 'QA Ajeno', email: `qa-hist-b-${runId}@invalid.test`, passwordHash: 'fixture' } });
  esp = await prisma.espacioDeTrabajo.create({ data: { nombre: 'QA Historial', membresias: { create: { usuarioId: a.id, rol: 'ADMINISTRADOR' } } } });
  proyecto = await prisma.proyecto.create({ data: { nombre: 'QA Resumen', espacioId: esp.id } });
  parent = await prisma.tarea.create({ data: { titulo: 'Padre NO contable', proyectoId: proyecto.id } });
  hijos = await Promise.all(['HECHA', 'PENDIENTE', 'EN_CURSO'].map(estado => prisma.tarea.create({ data: { titulo: estado, proyectoId: proyecto.id, tareaPadreId: parent.id, estado, fechaLimite: new Date('2020-01-01T00:00:00Z') } })));
  await pg.query('UPDATE tareas SET "fechaLimite"=(clock_timestamp() AT TIME ZONE \'UTC\') - interval \'1 hour\' WHERE id=$1', [hijos[1].id]);
  tokens = Object.fromEntries([['a', a], ['b', b]].map(([k, u]) => [k, jwt.sign({ sub: u.id, tokenVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '10m' })]));
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = mod.createNestApplication({ logger: false }); app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })); await app.init();
});
after(async () => { if (app) await app.close(); await prisma.$disconnect(); await pg.end(); });

test('Historial: escritura real, no-op, detalle mínimo y epoch UTC SQL', async () => {
  for (const titulo of ['Primera edición', 'Segunda edición', 'Segunda edición']) {
    const r = await api('patch', `tareas/${parent.id}`).send({ titulo }); assert.equal(r.status, 200);
  }
  const sql = (await pg.query('SELECT id, detalle, extract(epoch from ("creadoEn" AT TIME ZONE \'UTC\'))*1000 AS epoch FROM registro_de_cambios WHERE "tareaId"=$1 ORDER BY "creadoEn" DESC,id DESC', [parent.id])).rows;
  assert.equal(sql.length, 2); assert.ok(sql.every(r => JSON.stringify(r.detalle) === '{"changedFields":["titulo"]}'));
  const r = await hist(`tareas/${parent.id}/historial`); assert.equal(r.status, 200);
  assert.deepEqual(r.body.datos.map(x => x.id), sql.map(x => x.id));
  r.body.datos.forEach((x, i) => assert.equal(Date.parse(x.creadoEn), Number(sql[i].epoch)));
  assert.ok(!JSON.stringify(r.body).includes('Segunda edición'));
});
test('Historial: cursor, corte excluye escritura posterior y scope/manipulación', async () => {
  const ruta = `tareas/${parent.id}/historial`;
  const first = await hist(ruta, { limite: 1 }); assert.equal(first.status, 200); assert.ok(first.body.meta.siguienteCursor);
  assert.equal((await api('patch', `tareas/${parent.id}`).send({ titulo: 'Posterior al corte' })).status, 200);
  const cursor = first.body.meta.siguienteCursor;
  const next = await hist(ruta, { limite: 1, cursor }); assert.equal(next.status, 200); assert.equal(next.body.datos.length, 1);
  assert.notEqual(next.body.datos[0].id, first.body.datos[0].id); assert.equal(next.body.meta.siguienteCursor, null);
  assert.equal((await hist(ruta, { limite: 2, cursor })).status, 400);
  assert.equal((await hist(ruta, { limite: 1, cursor: cursor.slice(0, -3) + 'abc' })).status, 400);
  assert.equal((await hist(`proyectos/${proyecto.id}/historial`, { limite: 1, cursor })).status, 400);
});
test('Historial: agregado proyecto, permisos y métodos solo lectura', async () => {
  const ruta = `proyectos/${proyecto.id}/historial`;
  const r = await hist(ruta); assert.equal(r.status, 200); assert.equal(r.body.datos.length, 3);
  assert.equal((await hist(ruta, {}, 'b')).status, 404);
  assert.equal((await request(app.getHttpServer()).get(`/api/v1/${ruta}`)).status, 401);
  for (const method of ['post', 'patch', 'delete']) assert.equal((await api(method, ruta).send({})).status, 404);
  assert.equal((await hist(ruta, { filtro: 'inventado' })).status, 400);
});
test('RF11/15/22/23: SQL contables, servicio y CSV/PDF coherentes sin contar padre', async () => {
  const rows = (await pg.query('SELECT t.estado FROM tareas t WHERE t."proyectoId"=$1 AND NOT EXISTS (SELECT 1 FROM tareas h WHERE h."tareaPadreId"=t.id)', [proyecto.id])).rows;
  assert.equal(rows.length, 3);
  const r = await api('get', `proyectos/${proyecto.id}/metricas`); assert.equal(r.status, 200);
  const m = r.body;
  const now = Number((await pg.query('SELECT extract(epoch from clock_timestamp())*1000 AS epoch')).rows[0].epoch);
  assert.ok(Math.abs(now - Date.parse(m.calculadoEn)) < 10000, 'Corte RF22 corresponde al epoch BD, no reloj local desplazado');
  // Contrato RF15 actual: vencida antes del inicio de hoy; no se redefine aquí.
  assert.equal(m.total, rows.length); assert.equal(m.hechas, 1); assert.equal(m.pendientes, 1); assert.equal(m.enCurso, 1); assert.equal(m.vencidas, 1); assert.equal(m.trabajoPendiente, 2);
  assert.equal(m.ritmo.disponible, false);
  const csv = await binario(`proyectos/${proyecto.id}/reportes/resumen.csv`); assert.equal(csv.status, 200);
  assert.equal(csv.body.toString('utf8').charCodeAt(0), 0xfeff);
  const [header, values] = csv.body.toString('utf8').slice(1).trimEnd().split('\r\n').map(l => l.split(',').map(x => x.replace(/^"|"$/g, '')));
  const data = Object.fromEntries(header.map((k, i) => [k, values[i]]));
  for (const k of ['progreso', 'total', 'hechas', 'pendientes', 'enCurso', 'trabajoPendiente', 'vencidas']) assert.equal(data[k], String(m[k]));
  assert.equal(data.ritmoDisponible, 'NO_DISPONIBLE'); assert.equal(data.ritmoMotivo, m.ritmo.motivo);
  const pdf = await binario(`proyectos/${proyecto.id}/reportes/resumen.pdf`); assert.equal(pdf.status, 200);
  const parsed = JSON.parse(execFileSync(process.execPath, ['scripts/inspeccionar-pdf-rf23.mjs'], { input: pdf.body }).toString());
  const text = parsed.pages.map(p => p.text).join('\n');
  for (const k of ['progreso', 'total', 'hechas', 'pendientes', 'enCurso', 'trabajoPendiente', 'vencidas']) assert.ok(text.includes(`${k}: ${m[k]}`));
  assert.ok(text.includes(`ritmoMotivo: ${m.ritmo.motivo}`));
  for (const [res, ext] of [[csv, 'csv'], [pdf, 'pdf']]) {
    assert.equal(res.headers['content-disposition'], `attachment; filename="resumen-proyecto.${ext}"`);
    assert.equal(res.headers['cache-control'], 'private, no-store');
  }
});
test('RF23: ajeno no descarga; archivado conserva historial y reportes', async () => {
  for (const ext of ['csv', 'pdf']) assert.equal((await api('get', `proyectos/${proyecto.id}/reportes/resumen.${ext}`, 'b')).status, 404);
  await prisma.proyecto.update({ where: { id: proyecto.id }, data: { archivado: true } });
  assert.equal((await hist(`proyectos/${proyecto.id}/historial`)).status, 200);
  assert.equal((await binario(`proyectos/${proyecto.id}/reportes/resumen.csv`)).status, 200);
  assert.equal((await api('patch', `tareas/${parent.id}`).send({ titulo: 'No permitido' })).status, 400);
});
