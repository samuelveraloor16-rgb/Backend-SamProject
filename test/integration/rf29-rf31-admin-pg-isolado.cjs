/** QA exclusivamente 55433; no AppModule/workers/externos ni .env.
 * Reloj SQL fijo SOLO en este arnés: sin parámetro temporal público ni mock de cifras.
 * Ejecutar desde export limpio admin-src, nunca desde árbol operativo. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const root = path.resolve((process.env.SAM_QA_ROOT || (() => { throw new Error('SAM_QA_ROOT_REQUIRED'); })()));
assert.equal(path.resolve(process.cwd()).toLowerCase(), path.resolve(root, 'admin-src').toLowerCase());
assert.ok(!fs.existsSync('.env'));
const { Client } = require('pg');
const ts = require('typescript');
const password = fs.readFileSync(path.join(root, 'pw'), 'utf8');
const url = `postgresql://qa_sam_isolated:${encodeURIComponent(password)}@127.0.0.1:55433/sam_rfqa_push`;
const { Test } = require('@nestjs/testing');
const { ConfigService } = require('@nestjs/config');
const { ValidationPipe } = require('@nestjs/common');
const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const jwt = require('jsonwebtoken');
const compiled = file => require(path.join(process.cwd(), 'qa-dist', file));
const { AdminEspaciosService } = compiled('aplicacion/admin/admin-espacios.service');
const { AdminEspaciosController } = compiled('interfaces/http/admin-espacios.controller');
const { EspaciosService } = compiled('aplicacion/espacios/espacios.service');
const { ProyectosService } = compiled('aplicacion/proyectos/proyectos.service');
const { MetricasService } = compiled('aplicacion/metricas/metricas.service');
const { MetricasController } = compiled('interfaces/http/metricas.controller');
const { PrismaMetricasRepository } = compiled('infraestructura/repositorios/prisma-metricas.repository');
const { PrismaEspacioRepository } = compiled('infraestructura/repositorios/prisma-espacio.repository');
const { PrismaProyectoRepository } = compiled('infraestructura/repositorios/prisma-proyecto.repository');
const { JwtStrategy } = compiled('interfaces/http/jwt.strategy');
const { HttpExceptionFilter } = compiled('interfaces/http/http-exception.filter');
const { USUARIO_REPOSITORY } = compiled('dominio/puertos/usuario.repository');
const { ESPACIO_REPOSITORY } = compiled('dominio/puertos/espacio.repository');
const { PROYECTO_REPOSITORY } = compiled('dominio/puertos/proyecto.repository');
const { METRICAS_REPOSITORY } = compiled('dominio/puertos/metricas.repository');
const prisma = new PrismaClient({ adapter: new PrismaPg(url) });
const cut = '2026-12-11T15:00:00.000Z';
const clockPrisma = new Proxy(prisma, { get(target, key) {
  if (key !== '$transaction') return target[key];
  return (callback, options) => target.$transaction(tx => callback(new Proxy(tx, { get(t, k) {
    if (k !== '$queryRaw') return t[k];
    return (strings, ...args) => strings.join('') === "SELECT statement_timestamp() AT TIME ZONE 'UTC' AS corte"
      ? t.$queryRawUnsafe('SELECT $1::timestamp AS corte', cut) : t.$queryRaw(strings, ...args);
  } })), options);
} });
const metricRepo = new PrismaMetricasRepository(clockPrisma);
const spaceRepo = new PrismaEspacioRepository(prisma);
const projectRepo = new PrismaProyectoRepository(prisma);
const secret = crypto.randomBytes(32).toString('hex');
const run = crypto.randomBytes(8).toString('hex');
const hashes = {};
let app, base, admin, member, outsider, space, other, project, parent, tokens, bearer, mobile, web, webMetrics, webSpaces;
const plain = v => JSON.parse(JSON.stringify(v));
function cliente(folder, kind) {
  const cache = new Map();
  function load(name) {
    if (cache.has(name)) return cache.get(name);
    const file = path.join(folder, 'src', 'api', `${name}.ts`);
    const source = fs.readFileSync(file, 'utf8');
    hashes[`${kind}/${name}`] = crypto.createHash('sha256').update(source).digest('hex');
    const exports = {};
    const deps = dep => {
      if (dep === './config') return { API_BASE_URL: base };
      if (dep === './tokenStorage') return { getToken: () => bearer, getTokenVersion: () => 0 };
      if (dep === './token') return { getToken: () => bearer, notifyUnauthorized: () => {} };
      assert.equal(dep, './client'); return load('client');
    };
    vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
      { exports, require: deps, URLSearchParams, AbortController, setTimeout, clearTimeout, Error,
        fetch: (target, options) => { assert.ok(target.startsWith(`${base}/`)); return fetch(target, options); } }, { filename: file });
    cache.set(name, exports); return exports;
  }
  return load;
}
const get = (route, token = bearer, headers = {}) => fetch(`${base}${route}`, { headers: { ...headers, ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
const routes = () => ['/admin/espacios', `/admin/espacios/${space.id}`, `/admin/espacios/${space.id}/proyectos`, `/admin/espacios/${space.id}/proyectos/${project.id}/metricas`];
const adminMetricRoute = () => routes()[3];
before(async () => {
  const pg = new Client({ connectionString: url }); await pg.connect();
  try {
    const r = (await pg.query(`SELECT current_user usr,current_database() db,current_setting('data_directory') dir,inet_server_port() port,system_identifier::text sysid FROM pg_control_system()`)).rows[0];
    assert.equal(r.usr, 'qa_sam_isolated'); assert.equal(r.db, 'sam_rfqa_push'); assert.equal(r.port, 55433);
    assert.equal(r.sysid, (process.env.SAM_QA_SYSTEM_IDENTIFIER || (() => { throw new Error('SAM_QA_SYSTEM_IDENTIFIER_REQUIRED'); })())); assert.equal(path.resolve(r.dir).toLowerCase(), path.resolve(root, 'pgdata').toLowerCase());
  } finally { await pg.end(); }
  await prisma.$connect();
  const user = label => prisma.usuario.create({ data: { nombre: `QA ${label}`, email: `qa-admin-${label}-${run}@invalid.test`, passwordHash: 'fixture-no-login' } });
  admin = await user('admin'); member = await user('member'); outsider = await user('outsider');
  space = await prisma.espacioDeTrabajo.create({ data: { nombre: 'QA ADMIN', membresias: { create: [
    { usuarioId: admin.id, rol: 'ADMINISTRADOR' }, { usuarioId: member.id, rol: 'MIEMBRO' },
  ] } } });
  other = await prisma.espacioDeTrabajo.create({ data: { nombre: 'QA OTHER', membresias: { create: [
    { usuarioId: outsider.id, rol: 'ADMINISTRADOR' }, { usuarioId: admin.id, rol: 'MIEMBRO' },
  ] } } });
  project = await prisma.proyecto.create({ data: { nombre: 'QA ADMIN PROJECT', espacioId: space.id } });
  parent = await prisma.tarea.create({ data: { titulo: 'Padre', estado: 'HECHA', proyectoId: project.id } });
  for (const estado of ['PENDIENTE', 'EN_CURSO', 'HECHA']) await prisma.tarea.create({ data: {
    titulo: estado, estado, tareaPadreId: parent.id, proyectoId: project.id, fechaLimite: new Date('2020-01-01T00:00Z'),
  } });
  tokens = Object.fromEntries([admin, member, outsider].map(u => [u.id, jwt.sign({ sub: u.id, tokenVersion: 0, rol: 'ADMINISTRADOR' }, secret, { expiresIn: '10m' })]));
  bearer = tokens[admin.id];
  const config = { get: key => key === 'JWT_SECRET' ? secret : undefined };
  // Dependencias de escritura de EspaciosService no se invocan en estas lecturas.
  const spacesService = new EspaciosService(spaceRepo, null, null, null, config);
  const module = await Test.createTestingModule({ controllers: [AdminEspaciosController, MetricasController], providers: [
    AdminEspaciosService, MetricasService, ProyectosService, JwtStrategy,
    { provide: EspaciosService, useValue: spacesService },
    { provide: METRICAS_REPOSITORY, useValue: metricRepo }, { provide: ESPACIO_REPOSITORY, useValue: spaceRepo },
    { provide: PROYECTO_REPOSITORY, useValue: projectRepo }, { provide: ConfigService, useValue: config },
    { provide: USUARIO_REPOSITORY, useValue: { buscarPorId: id => prisma.usuario.findUnique({ where: { id } }) } },
  ] }).compile();
  app = module.createNestApplication({ logger: false }); app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useGlobalFilters(new HttpExceptionFilter()); await app.listen(0, '127.0.0.1');
  base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`;
  assert.equal(path.basename(process.env.RF22_MOBILE_ROOT), 'Frontend-SamProject');
  assert.equal(path.basename(process.env.RF22_WEB_ROOT), 'AdminWeb-SamProject');
  mobile = cliente(process.env.RF22_MOBILE_ROOT, 'movil')('metricas');
  const webLoad = cliente(process.env.RF22_WEB_ROOT, 'web'); web = webLoad('client'); webMetrics = webLoad('metricas'); webSpaces = webLoad('espacios');
});
after(async () => {
  if (app) await app.close(); await prisma.$disconnect();
  console.log(JSON.stringify({ qa: 'RF29/31', hashes, soloQA: true, clockSQLtest: cut, iaInvocada: false }));
});
test('las cuatro rutas sinJWT401; miembros403 excepto lista admin filtrada; headers/claims no autorizan', async () => {
  for (const route of routes()) {
    assert.equal((await get(route, null)).status, 401);
    assert.equal((await get(route, tokens[member.id], { 'X-Client': 'admin' })).status, 403);
  }
  for (const route of routes().slice(1)) assert.equal((await get(route, tokens[outsider.id])).status, 404);
});
test('lista solo administrados antes de paginar; detalle y listado proyecto wire existentes', async () => {
  const list = await get('/admin/espacios?page=1&pageSize=1'); assert.equal(list.status, 200);
  assert.equal(list.headers.get('cache-control'), 'private, no-store');
  const result = await list.json(); assert.equal(result.meta.total, 1); assert.equal(result.datos[0].id, space.id);
  assert.equal((await (await get(`/admin/espacios/${space.id}`)).json()).miRol, 'ADMINISTRADOR');
  const projects = await (await get(`/admin/espacios/${space.id}/proyectos?q=PROJECT&archivados=true&pageSize=1`)).json();
  assert.deepEqual(projects.datos.map(p => p.id), [project.id]); assert.equal(projects.datos[0].progreso, 33.3);
  assert.deepEqual(plain((await webSpaces.listarEspacios()).datos.map(s => s.id)), [space.id]);
  assert.equal((await webSpaces.obtenerEspacio(space.id)).miRol, 'ADMINISTRADOR');
  assert.deepEqual(plain((await webSpaces.listarProyectos(space.id)).datos.map(p => p.id)), [project.id]);
  assert.equal((await get(`/admin/espacios/${other.id}`)).status, 403, 'ser ADMIN en otro espacio no autoriza');
});
test('proyecto de otro espacio incluso visible404; ajeno/inexistente indistinguibles', async () => {
  const foreign = await prisma.proyecto.create({ data: { nombre: 'QA FOREIGN', espacioId: other.id } });
  const a = await get(`/admin/espacios/${space.id}/proyectos/${foreign.id}/metricas`);
  const b = await get(`/admin/espacios/${space.id}/proyectos/no-existe/metricas`);
  assert.equal(a.status, 404); assert.equal(b.status, 404); assert.deepEqual(await a.json(), await b.json());
});
test('móvil miembro conserva200; dos clientes TS y frontera admin entregan mismo DTO completo/corte SQL fijo', async () => {
  assert.equal((await get(`/proyectos/${project.id}/metricas`, tokens[member.id])).status, 200);
  const m = mobile.validarMetricas(await mobile.obtenerMetricasProyecto(project.id, bearer), project.id);
  const a = await web.request(adminMetricRoute());
  const source = fs.readFileSync(path.join(process.env.RF22_WEB_ROOT, 'src/api/metricas.ts'), 'utf8');
  assert.ok(source.includes('/admin/espacios/'), 'Wrapper AdminWeb debe consumir frontera administrativa, no ruta móvil');
  const w = await webMetrics.obtenerMetricasProyecto(space.id, project.id);
  assert.deepEqual(plain(m), plain(a)); assert.deepEqual(plain(w), plain(a)); assert.equal(m.calculadoEn, cut);
  assert.deepEqual(plain(a), { proyectoId: project.id, calculadoEn: cut, total: 3, hechas: 1, pendientes: 1, enCurso: 1,
    trabajoPendiente: 2, vencidas: 2, progreso: 33.3, ritmo: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } });
  console.log(JSON.stringify({ dtoQA: a, wrapperAdminConFrontera: source.includes('/admin/espacios/'), filtrosMetricas: 'ninguno', periodo: '4 semanas cerradas + actual interno' }));
});
test('no acepta corte/filtros/período arbitrarios en ninguna ruta de métricas', async () => {
  for (const route of [adminMetricRoute(), `/proyectos/${project.id}/metricas`]) for (const query of ['calculadoEn=2026-01-01', 'estado=HECHA', 'desde=2026-01-01', 'periodo=4'])
    assert.equal((await get(`${route}?${query}`)).status, 400);
});
test('archivo conserva cifras y default listado; padre con hijos y último hijo eliminado', async () => {
  const before = await (await get(adminMetricRoute())).json();
  await prisma.proyecto.update({ where: { id: project.id }, data: { archivado: true } });
  assert.deepEqual(await (await get(adminMetricRoute())).json(), before);
  assert.equal((await (await get(`/admin/espacios/${space.id}/proyectos`)).json()).meta.total, 0);
  assert.equal((await (await get(`/admin/espacios/${space.id}/proyectos?archivados=true`)).json()).meta.total, 1);
  await prisma.tarea.deleteMany({ where: { tareaPadreId: parent.id } });
  const m = await (await get(adminMetricRoute())).json(); assert.equal(m.total, 1); assert.equal(m.hechas, 1); assert.equal(m.progreso, 100);
});
test('histograma UTC canónico: inicio incluido, anterior/futuro/REABIERTA/no contable/ajeno excluidos', async () => {
  for (const [date, tipo, contable, projectId] of [
    ['2026-11-09T00:00:00Z', 'FINALIZADA', true, project.id], ['2026-11-08T23:59:59.999Z', 'FINALIZADA', true, project.id],
    ['2026-12-07T00:00:00Z', 'FINALIZADA', true, project.id], [cut, 'FINALIZADA', true, project.id],
    ['2026-12-08T00:00:00Z', 'REABIERTA', true, project.id], ['2026-12-08T00:00:00Z', 'FINALIZADA', false, project.id],
    ['2026-12-08T00:00:00Z', 'FINALIZADA', true, 'ajeno'],
  ]) await prisma.$executeRaw`INSERT INTO eventos_finalizacion_tarea (id,"tareaId","proyectoId","estadoAnterior","estadoNuevo",tipo,"usuarioId",contable,"ocurridoEn")
    VALUES (${crypto.randomUUID()},${'qa-ausente'},${projectId},${tipo === 'REABIERTA' ? 'HECHA' : 'PENDIENTE'}::"EstadoTarea",${tipo === 'REABIERTA' ? 'PENDIENTE' : 'HECHA'}::"EstadoTarea",${tipo}::"TipoEventoFinalizacion",${admin.id},${contable},${date}::timestamptz)`;
  const snapshot = await metricRepo.leerInstantaneaVisible(project.id, admin.id);
  assert.deepEqual(snapshot.historial.grupos.map(g => [g.inicio.toISOString(), g.finalizaciones]), [
    ['2026-11-09T00:00:00.000Z', 1], ['2026-12-07T00:00:00.000Z', 1],
  ]);
  assert.equal(snapshot.historial.evidencia, null);
  assert.deepEqual((await (await get(adminMetricRoute())).json()).ritmo, { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' });
});
test('degradación directa SOLO QA: mismo JWT válido403 siguiente GET de cada recurso; móvil200', async () => {
  await prisma.membresia.update({ where: { usuarioId_espacioId: { usuarioId: admin.id, espacioId: space.id } }, data: { rol: 'MIEMBRO' } });
  for (const route of routes()) assert.equal((await get(route)).status, 403);
  assert.equal((await get(`/proyectos/${project.id}/metricas`)).status, 200);
  await prisma.membresia.delete({ where: { usuarioId_espacioId: { usuarioId: admin.id, espacioId: space.id } } });
  for (const route of routes().slice(1)) assert.equal((await get(route)).status, 404);
});
