/** RF12: cliente TS real -> fetch TCP loopback -> Nest/JWT -> PostgreSQL QA.
 * Ejecutar SOLO desde git archive compilado en <SAM_QA_ROOT>/bloque2-src.
 * Sin .env operativo, credenciales en salida, UI nativa, IA, migraciones ni DB real.
 * RF12_FRONTEND_ROOT apunta al checkout cliente (lectura); solo config y tokenStorage
 * se sustituyen, como en tests/*.test.cjs del cliente. No se simula request ni fetch.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const root = path.resolve((process.env.SAM_QA_ROOT || (() => { throw new Error('SAM_QA_ROOT_REQUIRED'); })()));
assert.equal(path.resolve(process.cwd()).toLowerCase(), path.resolve(root, 'bloque2-src').toLowerCase(), 'Solo export QA');
assert.ok(!fs.existsSync('.env'), 'Export sin .env');
const frontend = path.resolve(process.env.RF12_FRONTEND_ROOT || '');
assert.equal(path.basename(frontend), 'Frontend-SamProject');
const lib = (name) => require(path.join(process.cwd(), 'node_modules', name));
const { Client } = lib('pg');
const ts = lib('typescript');
const password = fs.readFileSync(path.join(root, 'pw'), 'utf8');
const pgConfig = { host: '127.0.0.1', port: 55433, user: 'qa_sam_isolated', password, database: 'sam_rfqa_push' };
process.env.DATABASE_URL = `postgresql://qa_sam_isolated:${encodeURIComponent(password)}@127.0.0.1:55433/sam_rfqa_push`;
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
process.env.PUSH_SCHEDULER_ENABLED = 'false';
const { PrismaClient } = lib('@prisma/client');
const { PrismaPg } = lib('@prisma/adapter-pg');
const { Test } = lib('@nestjs/testing');
const { ValidationPipe } = lib('@nestjs/common');
const bcrypt = lib('bcrypt');
const { AppModule } = require(path.join(process.cwd(), 'qa-dist', 'app.module.js'));
const prisma = new PrismaClient({ adapter: new PrismaPg(process.env.DATABASE_URL) });
const runId = crypto.randomBytes(8).toString('hex');
const baseUrl = 'http://127.0.0.1:3008/api/v1';
let app, admin, actor, outsider, space, foreignSpace, project, foreignProject, foreignLabel;
let token, version = 0, actorToken, outsiderToken, labels = [], api, tasks = {};
const sourceHashes = {};
const cache = new Map();
const httpCounts = {};
function load(name) {
  if (cache.has(name)) return cache.get(name);
  const file = path.join(frontend, 'src', 'api', `${name}.ts`);
  const source = fs.readFileSync(file, 'utf8');
  sourceHashes[name] = crypto.createHash('sha256').update(source).digest('hex');
  const exports = {};
  const deps = (dep) => {
    if (dep === './config') return { API_BASE_URL: baseUrl };
    if (dep === './tokenStorage') return { getToken: () => token, getTokenVersion: () => version };
    assert.ok(['./client', './espacios'].includes(dep), `Dependencia no permitida ${dep}`);
    return load(dep.slice(2));
  };
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText, { exports, require: deps, URLSearchParams, AbortController, setTimeout, clearTimeout,
    fetch: async (url, options) => {
      assert.ok(url.startsWith(`${baseUrl}/`), 'Sin egreso fuera de HTTP QA');
      const response = await fetch(url, options);
      const key = String(response.status);
      httpCounts[key] = (httpCounts[key] || 0) + 1;
      return response;
    }, Error }, { filename: file });
  cache.set(name, exports);
  return exports;
}
function session(value) { token = value; version++; }
const ids = (value) => Array.from(value, (x) => x.id).sort();
async function denied(call, status) {
  await assert.rejects(call, (error) => error instanceof api.client.ApiRequestError && error.statusCode === status);
}
async function saved(id) {
  const row = await prisma.tarea.findUniqueOrThrow({ where: { id }, include: { etiquetas: { orderBy: { etiquetaId: 'asc' } } } });
  return JSON.stringify(row);
}

before(async () => {
  const pg = new Client(pgConfig);
  await pg.connect();
  try {
    const row = (await pg.query(`SELECT current_user AS usr,current_database() AS db,current_setting('data_directory') AS dir,inet_server_port() AS port,system_identifier::text AS sysid FROM pg_control_system()`)).rows[0];
    assert.equal(row.usr, 'qa_sam_isolated'); assert.equal(row.db, 'sam_rfqa_push');
    assert.equal(row.port, 55433); assert.equal(row.sysid, (process.env.SAM_QA_SYSTEM_IDENTIFIER || (() => { throw new Error('SAM_QA_SYSTEM_IDENTIFIER_REQUIRED'); })()));
    assert.equal(path.resolve(row.dir).toLowerCase(), path.resolve(root, 'pgdata').toLowerCase());
  } finally { await pg.end(); }
  await prisma.$connect();
  // Credenciales sintéticas efímeras; solo hash bcrypt en PG QA, nunca archivo/salida.
  const loginPassword = crypto.randomBytes(24).toString('base64url');
  const passwordHash = await bcrypt.hash(loginPassword, 10);
  const user = (role) => prisma.usuario.create({ data: { nombre: `RF12 QA ${role}`, email: `rf12-${role}-${runId}@invalid.test`, passwordHash } });
  admin = await user('admin'); actor = await user('member'); outsider = await user('foreign');
  space = await prisma.espacioDeTrabajo.create({ data: { nombre: `RF12 QA ${runId}`, membresias: { create: [{ usuarioId: admin.id, rol: 'ADMINISTRADOR' }, { usuarioId: actor.id, rol: 'MIEMBRO' }] } } });
  foreignSpace = await prisma.espacioDeTrabajo.create({ data: { nombre: `RF12 ajeno ${runId}`, membresias: { create: { usuarioId: outsider.id, rol: 'ADMINISTRADOR' } } } });
  for (let i = 0; i < 21; i++) {
    const u = await user(`selector-${String(i).padStart(2, '0')}`);
    await prisma.membresia.create({ data: { usuarioId: u.id, espacioId: space.id, rol: 'MIEMBRO' } });
  }
  project = await prisma.proyecto.create({ data: { nombre: 'RF12 QA activo', espacioId: space.id } });
  foreignProject = await prisma.proyecto.create({ data: { nombre: 'RF12 QA ajeno', espacioId: foreignSpace.id } });
  for (let i = 0; i < 101; i++) labels.push(await prisma.etiqueta.create({ data: { nombre: `Selector ${String(i).padStart(3, '0')}`, espacioId: space.id } }));
  foreignLabel = await prisma.etiqueta.create({ data: { nombre: 'Solo espacio ajeno', espacioId: foreignSpace.id } });
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = module.createNestApplication({ logger: false });
  app.setGlobalPrefix('api/v1');
  app.use((req, res, next) => {
    const routes = [
      ['POST', /^\/api\/v1\/auth\/login$/],
      ['GET', /^\/api\/v1\/espacios\/[^/]+\/(miembros|etiquetas)$/],
      ['POST', /^\/api\/v1\/espacios\/[^/]+\/etiquetas$/],
      ['GET', /^\/api\/v1\/proyectos\/[^/]+\/tareas$/],
      ['POST', /^\/api\/v1\/proyectos\/[^/]+\/tareas$/],
      ['GET', /^\/api\/v1\/tareas\/[^/]+$/],
      ['PATCH', /^\/api\/v1\/tareas\/[^/]+$/],
      ['POST', /^\/api\/v1\/tareas\/[^/]+\/subtareas$/],
    ];
    if (!routes.some(([method, pattern]) => method === req.method && pattern.test(req.path))) return res.status(404).end();
    next();
  });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.listen(3008, '127.0.0.1'); // EADDRINUSE aborta: nunca sustituir otro proceso.
  api = Object.fromEntries(['client', 'auth', 'tareas', 'etiquetas', 'espacios'].map((n) => [n, load(n)]));
  actorToken = (await api.auth.iniciarSesion({ email: actor.email, contrasena: loginPassword })).accessToken;
  outsiderToken = (await api.auth.iniciarSesion({ email: outsider.email, contrasena: loginPassword })).accessToken;
  assert.equal(typeof actorToken, 'string'); assert.equal(typeof outsiderToken, 'string');
  session(actorToken);
  console.log(JSON.stringify({ qa: 'RF12 HTTP TCP real', url: baseUrl, pid: process.pid, pgPort: 55433, sourceHashes }));
});
after(async () => {
  if (app) await app.close();
  await prisma.$disconnect();
  console.log(JSON.stringify({ qa: 'RF12 cierre HTTP', httpCounts, fixturesSoloQA: true }));
});

test('selectores: etiquetas paginadas reales y espacio fuente, sin datos ajenos', async () => {
  const first = await api.etiquetas.listarEtiquetasEspacio(space.id, 1);
  const second = await api.etiquetas.listarEtiquetasEspacio(space.id, 2);
  assert.equal(first.datos.length, 100); assert.equal(second.datos.length, 1);
  assert.equal(first.meta.total, 101); assert.equal(second.meta.pagina, 2);
  assert.equal(first.meta.totalPaginas, 2);
  assert.deepEqual(ids([...first.datos, ...second.datos]), ids(labels));
  assert.ok(![...first.datos, ...second.datos].some((l) => l.id === foreignLabel.id));
});
test('selectores: miembros paginados 20+3 por miembro ordinario, sin mutar roles', async () => {
  const before = await prisma.membresia.findMany({ where: { espacioId: space.id }, orderBy: { usuarioId: 'asc' } });
  const first = await api.espacios.listarMiembrosEspacio(space.id, 1);
  const second = await api.espacios.listarMiembrosEspacio(space.id, 2);
  assert.equal(first.datos.length, 20); assert.equal(second.datos.length, 3);
  assert.equal(first.meta.total, 23); assert.equal(second.meta.totalAdministradores, 1);
  const all = [...first.datos, ...second.datos];
  assert.deepEqual(Array.from(all, (u) => u.usuarioId).sort(), before.map((u) => u.usuarioId).sort());
  assert.ok(!all.some((u) => u.usuarioId === outsider.id));
  assert.deepEqual(await prisma.membresia.findMany({ where: { espacioId: space.id }, orderBy: { usuarioId: 'asc' } }), before);
});
test('etiqueta: crear/listar; duplicado case-insensitive409 sin nueva fila', async () => {
  const created = await api.etiquetas.crearEtiquetaEspacio(space.id, '  Release QA  ', '#245B4A');
  assert.equal(created.nombre, 'Release QA');
  await denied(() => api.etiquetas.crearEtiquetaEspacio(space.id, 'rELEASE qa', '#D5C78E'), 409);
  assert.equal(await prisma.etiqueta.count({ where: { espacioId: space.id, nombre: { equals: 'release qa', mode: 'insensitive' } } }), 1);
  const all = [...(await api.etiquetas.listarEtiquetasEspacio(space.id, 1)).datos, ...(await api.etiquetas.listarEtiquetasEspacio(space.id, 2)).datos];
  assert.ok(all.some((l) => l.id === created.id));
});

for (const kind of ['tarea', 'subtarea']) {
  test(`${kind}: crear con etiquetas deduplicadas y responsable del espacio`, async () => {
    const input = { titulo: `RF12 ${kind}`, etiquetas: [labels[0].id, labels[0].id], responsableId: admin.id };
    const result = kind === 'tarea' ? await api.tareas.crearTarea(project.id, input) : await api.tareas.crearSubtarea(tasks.tarea.id, input);
    tasks[kind] = result;
    assert.deepEqual(ids(result.etiquetas), [labels[0].id]); assert.equal(result.responsable.id, admin.id);
    assert.equal(result.tareaPadreId, kind === 'subtarea' ? tasks.tarea.id : null);
    const sql = JSON.parse(await saved(result.id));
    assert.equal(sql.responsableId, admin.id); assert.equal(sql.etiquetas.length, 1);
    const detail = await api.tareas.obtenerTarea(result.id);
    assert.deepEqual(ids(detail.etiquetas), [labels[0].id]); assert.equal(detail.responsable.id, admin.id);
  });
  test(`${kind}: PATCH agrega/retira/reemplaza etiquetas; [] vacía y omitir conserva`, async () => {
    const id = tasks[kind].id;
    let result = await api.tareas.actualizarTarea(id, { etiquetas: [labels[0].id, labels[1].id, labels[1].id] });
    assert.deepEqual(ids(result.etiquetas), ids(labels.slice(0, 2)));
    result = await api.tareas.actualizarTarea(id, { etiquetas: [labels[1].id] });
    assert.deepEqual(ids(result.etiquetas), [labels[1].id]);
    result = await api.tareas.actualizarTarea(id, { titulo: `RF12 ${kind} editada` });
    assert.deepEqual(ids(result.etiquetas), [labels[1].id]);
    assert.equal(result.responsable.id, admin.id);
    result = await api.tareas.actualizarTarea(id, { etiquetas: [] });
    assert.equal(result.etiquetas.length, 0);
    assert.equal(await prisma.tareaEtiqueta.count({ where: { tareaId: id } }), 0);
  });
  test(`${kind}: cambiar responsable, omitir conserva y null desasigna en SQL`, async () => {
    const id = tasks[kind].id;
    let result = await api.tareas.actualizarTarea(id, { responsableId: actor.id });
    assert.equal(result.responsable.id, actor.id);
    assert.equal(JSON.parse(await saved(id)).responsableId, actor.id);
    result = await api.tareas.actualizarTarea(id, { etiquetas: [labels[0].id] });
    assert.equal(result.responsable.id, actor.id);
    result = await api.tareas.actualizarTarea(id, { responsableId: null });
    assert.equal(result.responsable, null); assert.equal(JSON.parse(await saved(id)).responsableId, null);
    assert.deepEqual(ids(result.etiquetas), [labels[0].id]);
  });
  for (const field of ['etiquetas', 'responsableId']) test(`${kind}: ${field} ajeno400 sin escrituras`, async () => {
    const id = tasks[kind].id;
    const before = await saved(id);
    await denied(() => api.tareas.actualizarTarea(id, field === 'etiquetas' ? { etiquetas: [foreignLabel.id] } : { responsableId: outsider.id }), 400);
    assert.equal(await saved(id), before);
  });
}

test('crear tarea/subtarea con responsable null explícito', async () => {
  const parent = await api.tareas.crearTarea(project.id, { titulo: 'RF12 null', responsableId: null });
  const child = await api.tareas.crearSubtarea(parent.id, { titulo: 'RF12 null child', responsableId: null });
  for (const value of [parent, child]) {
    assert.equal(value.responsable, null); assert.equal(JSON.parse(await saved(value.id)).responsableId, null);
  }
});
test('crear tarea/subtarea con etiqueta o responsable ajeno400 sin altas SQL', async () => {
  const count = await prisma.tarea.count({ where: { proyectoId: project.id } });
  for (const input of [{ etiquetas: [foreignLabel.id] }, { responsableId: outsider.id }]) {
    await denied(() => api.tareas.crearTarea(project.id, { titulo: 'RF12 rechazada', ...input }), 400);
    await denied(() => api.tareas.crearSubtarea(tasks.tarea.id, { titulo: 'RF12 rechazada', ...input }), 400);
  }
  assert.equal(await prisma.tarea.count({ where: { proyectoId: project.id } }), count);
});
test('usuario ajeno: selectores/lectura/edición/creación404 sin escrituras', async () => {
  const before = await saved(tasks.tarea.id);
  const labelCount = await prisma.etiqueta.count({ where: { espacioId: space.id } });
  const taskCount = await prisma.tarea.count({ where: { proyectoId: project.id } });
  session(outsiderToken);
  try {
    const calls = [
      () => api.espacios.listarMiembrosEspacio(space.id), () => api.etiquetas.listarEtiquetasEspacio(space.id),
      () => api.etiquetas.crearEtiquetaEspacio(space.id, 'No permitida', '#245B4A'),
      () => api.tareas.obtenerTarea(tasks.tarea.id),
      () => api.tareas.actualizarTarea(tasks.tarea.id, { etiquetas: [], responsableId: null }),
      () => api.tareas.actualizarTarea(tasks.subtarea.id, { etiquetas: [], responsableId: null }),
      () => api.tareas.crearTarea(project.id, { titulo: 'No permitida' }),
      () => api.tareas.crearSubtarea(tasks.tarea.id, { titulo: 'No permitida' }),
    ];
    for (const call of calls) await denied(call, 404);
  } finally { session(actorToken); }
  assert.equal(await saved(tasks.tarea.id), before);
  assert.equal(await prisma.etiqueta.count({ where: { espacioId: space.id } }), labelCount);
  assert.equal(await prisma.tarea.count({ where: { proyectoId: project.id } }), taskCount);
});
test('selector extraespacio no accesible aunque el actor conozca sus IDs', async () => {
  await denied(() => api.espacios.listarMiembrosEspacio(foreignSpace.id), 404);
  await denied(() => api.etiquetas.listarEtiquetasEspacio(foreignSpace.id), 404);
  await denied(() => api.tareas.crearTarea(foreignProject.id, { titulo: 'No' }), 404);
});
test('archivado: lectura permitida, PATCH tarea/subtarea y altas400 sin escrituras', async () => {
  const count = await prisma.tarea.count({ where: { proyectoId: project.id } });
  const before = await Promise.all([saved(tasks.tarea.id), saved(tasks.subtarea.id)]);
  await prisma.proyecto.update({ where: { id: project.id }, data: { archivado: true } });
  try {
    for (const id of [tasks.tarea.id, tasks.subtarea.id]) {
      assert.equal((await api.tareas.obtenerTarea(id)).id, id);
      await denied(() => api.tareas.actualizarTarea(id, { etiquetas: [], responsableId: admin.id }), 400);
    }
    await denied(() => api.tareas.crearTarea(project.id, { titulo: 'Archivado' }), 400);
    await denied(() => api.tareas.crearSubtarea(tasks.tarea.id, { titulo: 'Archivado' }), 400);
    assert.deepEqual(await Promise.all([saved(tasks.tarea.id), saved(tasks.subtarea.id)]), before);
    assert.equal(await prisma.tarea.count({ where: { proyectoId: project.id } }), count);
  } finally { await prisma.proyecto.update({ where: { id: project.id }, data: { archivado: false } }); }
});
test('sin sesión401 para selector y edición, sin escrituras', async () => {
  const before = await saved(tasks.tarea.id);
  session(null);
  try {
    await denied(() => api.espacios.listarMiembrosEspacio(space.id), 401);
    await denied(() => api.tareas.actualizarTarea(tasks.tarea.id, { etiquetas: [] }), 401);
  } finally { session(actorToken); }
  assert.equal(await saved(tasks.tarea.id), before);
});
test('etiqueta: dos creaciones concurrentes con distinto case producen201/409 y una fila', async () => {
  const results = await Promise.allSettled([
    api.etiquetas.crearEtiquetaEspacio(space.id, 'Concurrente QA', '#245B4A'),
    api.etiquetas.crearEtiquetaEspacio(space.id, 'cONCURRENTE qa', '#D5C78E'),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const rejected = results.find((r) => r.status === 'rejected');
  assert.ok(rejected && rejected.reason instanceof api.client.ApiRequestError);
  assert.equal(rejected.reason.statusCode, 409);
  assert.equal(await prisma.etiqueta.count({ where: { espacioId: space.id, nombre: { equals: 'concurrente qa', mode: 'insensitive' } } }), 1);
});
