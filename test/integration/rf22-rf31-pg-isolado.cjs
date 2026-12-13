/** RF22/31 histórico: solo export limpio metricas-src + clúster QA conocido. Sin AppModule,
 * workers/proveedores/SMTP, datos reales ni cambios en clientes. Transporte TS real móvil;
 * el cliente AdminWeb individual por espacio (RF31) fue retirado y no forma parte de esta
 * comparación. Configuración/token QA. No acredita AdminWeb global ni UI de ningún cliente.
 * Distintas peticiones tienen cortes distintos: se compara población estable, no MVCC común.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const root = path.resolve((process.env.SAM_QA_ROOT || (() => { throw new Error('SAM_QA_ROOT_REQUIRED'); })()));
assert.equal(path.resolve(process.cwd()).toLowerCase(), path.resolve(root, 'metricas-src').toLowerCase());
assert.ok(!fs.existsSync('.env'));
const { Client } = require('pg');
const ts = require('typescript');
const password = fs.readFileSync(path.join(root, 'pw'), 'utf8');
const dbUrl = `postgresql://qa_sam_isolated:${encodeURIComponent(password)}@127.0.0.1:55433/sam_rfqa_push`;
const { Test } = require('@nestjs/testing');
const { ConfigService } = require('@nestjs/config');
const { ValidationPipe } = require('@nestjs/common');
const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const jwt = require('jsonwebtoken');
const compiled = name => require(path.join(process.cwd(), 'qa-dist', name));
const { MetricasService } = compiled('aplicacion/metricas/metricas.service.js');
const { PrismaMetricasRepository } = compiled('infraestructura/repositorios/prisma-metricas.repository.js');
const { MetricasController } = compiled('interfaces/http/metricas.controller.js');
const { JwtStrategy } = compiled('interfaces/http/jwt.strategy.js');
const { HttpExceptionFilter } = compiled('interfaces/http/http-exception.filter.js');
const { USUARIO_REPOSITORY } = compiled('dominio/puertos/usuario.repository.js');
const { METRICAS_REPOSITORY } = compiled('dominio/puertos/metricas.repository.js');
const prisma = new PrismaClient({ adapter: new PrismaPg(dbUrl) });
const repo = new PrismaMetricasRepository(prisma);
const secret = crypto.randomBytes(32).toString('hex');
const run = crypto.randomBytes(8).toString('hex');
let app, base, actor, member, outsider, space, project, parent, children, tokens, bearer;
let movil;
const hashes = {};
const fields = ['total', 'hechas', 'pendientes', 'enCurso', 'trabajoPendiente', 'vencidas', 'progreso', 'tareasPrincipales', 'subtareas', 'ritmo'];
const counts = value => Object.fromEntries(fields.map(k => [k, value[k]]));
/** §11 v1.8.2: los conteos son físicos (padres incluidos) y `total` sigue siendo
 * hojas contables; NO se exige ni se presume `tareasPrincipales + subtareas = total`.
 * Se contrastan ambos conteos con la base QA para detectar desviaciones. */
const verificarFisicos = async (value, proyectoId) => {
  assert.ok(Number.isInteger(value.tareasPrincipales) && value.tareasPrincipales >= 0);
  assert.ok(Number.isInteger(value.subtareas) && value.subtareas >= 0);
  const [real] = await prisma.$queryRaw`
    SELECT count(*) FILTER (WHERE "tareaPadreId" IS NULL)::integer AS principales,
           count(*) FILTER (WHERE "tareaPadreId" IS NOT NULL)::integer AS subtareas
    FROM tareas WHERE "proyectoId" = ${proyectoId}`;
  assert.equal(value.tareasPrincipales, real.principales, 'tareasPrincipales != físicas DB');
  assert.equal(value.subtareas, real.subtareas, 'subtareas != físicas DB');
};
const plain = value => JSON.parse(JSON.stringify(value));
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
      assert.equal(dep, './client', 'Solo dependencia técnica del transporte');
      return load('client');
    };
    vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
      { exports, require: deps, URLSearchParams, AbortController, setTimeout, clearTimeout, Error,
        fetch: (url, options) => {
          assert.ok(url.startsWith(`${base}/proyectos/`), 'Sin egreso fuera del QA de métricas');
          return fetch(url, options);
        } }, { filename: file });
    cache.set(name, exports);
    return exports;
  }
  return load;
}
const get = (id = project.id, token = bearer, suffix = '') => fetch(`${base}/proyectos/${id}/metricas${suffix}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
before(async () => {
  const pg = new Client({ connectionString: dbUrl });
  await pg.connect();
  try {
    const r = (await pg.query(`SELECT current_user usr,current_database() db,current_setting('data_directory') dir,inet_server_port() port,system_identifier::text sysid FROM pg_control_system()`)).rows[0];
    assert.equal(r.usr, 'qa_sam_isolated'); assert.equal(r.db, 'sam_rfqa_push'); assert.equal(r.port, 55433);
    assert.equal(r.sysid, (process.env.SAM_QA_SYSTEM_IDENTIFIER || (() => { throw new Error('SAM_QA_SYSTEM_IDENTIFIER_REQUIRED'); })()));
    assert.equal(path.resolve(r.dir).toLowerCase(), path.resolve(root, 'pgdata').toLowerCase());
  } finally { await pg.end(); }
  await prisma.$connect();
  const user = label => prisma.usuario.create({ data: { nombre: `QA ${label}`, email: `qa-rf22-${label}-${run}@invalid.test`, passwordHash: 'fixture-no-login' } });
  actor = await user('admin'); member = await user('member'); outsider = await user('foreign');
  space = await prisma.espacioDeTrabajo.create({ data: { nombre: 'QA RF22', membresias: { create: [
    { usuarioId: actor.id, rol: 'ADMINISTRADOR' }, { usuarioId: member.id, rol: 'MIEMBRO' },
  ] } } });
  project = await prisma.proyecto.create({ data: { nombre: 'QA RF22', espacioId: space.id } });
  parent = await prisma.tarea.create({ data: { titulo: 'Padre no contable', estado: 'HECHA', proyectoId: project.id } });
  children = [];
  for (const estado of ['HECHA', 'PENDIENTE', 'EN_CURSO']) children.push(await prisma.tarea.create({ data: {
    titulo: `QA ${estado}`, estado, proyectoId: project.id, tareaPadreId: parent.id, fechaLimite: new Date('2020-01-01T00:00:00Z'),
  } }));
  tokens = Object.fromEntries([actor, member, outsider].map(u => [u.id, jwt.sign({ sub: u.id, tokenVersion: 0 }, secret, { expiresIn: '10m' })]));
  bearer = tokens[actor.id];
  const module = await Test.createTestingModule({ controllers: [MetricasController], providers: [MetricasService, JwtStrategy,
    { provide: METRICAS_REPOSITORY, useValue: repo }, { provide: ConfigService, useValue: { get: key => key === 'JWT_SECRET' ? secret : undefined } },
    { provide: USUARIO_REPOSITORY, useValue: { buscarPorId: id => prisma.usuario.findUnique({ where: { id } }) } },
  ] }).compile();
  app = module.createNestApplication({ logger: false }); app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useGlobalFilters(new HttpExceptionFilter());
  await app.listen(0, '127.0.0.1'); // Puerto efímero exclusivo; nunca sustituye al host activo.
  base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`;
  const mobileRoot = process.env.RF22_MOBILE_ROOT;
  assert.equal(path.basename(mobileRoot), 'Frontend-SamProject');
  movil = cliente(mobileRoot, 'movil')('metricas');
});
after(async () => {
  if (app) await app.close();
  await prisma.$disconnect();
  console.log(JSON.stringify({ qa: 'RF22/31', clienteHashes: hashes, soloQA: true, iaInvocada: false, snapshotCompartidoEntreHTTP: false }));
});
test('SQL contables + Nest/JWT + clientes TS reales conservan cifras en fixture estable', async () => {
  const rows = await prisma.$queryRaw`SELECT estado FROM tareas t WHERE t."proyectoId"=${project.id} AND NOT EXISTS (SELECT 1 FROM tareas h WHERE h."tareaPadreId"=t.id)`;
  assert.equal(rows.length, 3);
  const mobile = movil.validarMetricas(await movil.obtenerMetricasProyecto(project.id, bearer), project.id);
  const canonical = await app.get(MetricasService).obtener(project.id, actor.id);
  const [clock] = await prisma.$queryRaw`SELECT extract(epoch from clock_timestamp())*1000 AS ms`;
  assert.ok(Math.abs(Number(clock.ms) - Date.parse(mobile.calculadoEn)) < 10000, 'Corte UTC corresponde a reloj BD');
  const expected = { total: 3, hechas: 1, pendientes: 1, enCurso: 1, trabajoPendiente: 2, vencidas: 2, progreso: 33.3,
    tareasPrincipales: 1, subtareas: 3,
    ritmo: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } };
  for (const value of [mobile, canonical]) { assert.deepEqual(plain(counts(value)), expected); await verificarFisicos(value, project.id); }
  assert.equal(typeof mobile.calculadoEn, 'string');
  console.log(JSON.stringify({ ejemploQA: expected, cortesIndependientes: true }));
});
test('roles actuales móvil: MIEMBRO200 sin ProyectoMiembro; ajeno404; sinJWT401; reloj/filtros ajenos400', async () => {
  assert.equal(await prisma.proyectoMiembro.count({ where: { proyectoId: project.id } }), 0);
  assert.equal((await get(project.id, tokens[member.id])).status, 200);
  const foreign = await get(project.id, tokens[outsider.id]);
  const missing = await get('qa-id-inexistente');
  assert.equal(foreign.status, 404); assert.equal(missing.status, 404);
  assert.deepEqual(await foreign.json(), await missing.json());
  assert.equal((await get(project.id, null)).status, 401);
  for (const query of ['calculadoEn=2026-01-01', 'espacioId=ajeno', 'estado=HECHA']) assert.equal((await get(project.id, bearer, `?${query}`)).status, 400);
});
test('RF15 límites antes/igual/después de inicio local, null y HECHA, no vencimiento horario', async () => {
  const snapshot = await repo.leerInstantaneaVisible(project.id, actor.id);
  const day = new Date(snapshot.calculadoEn); day.setHours(0, 0, 0, 0);
  const created = [];
  try {
    for (const [estado, fechaLimite] of [
      ['PENDIENTE', new Date(day.getTime() - 1)], ['PENDIENTE', day],
      ['PENDIENTE', new Date(day.getTime() + 1)], ['PENDIENTE', null],
      ['HECHA', new Date(day.getTime() - 1)],
    ]) created.push(await prisma.tarea.create({ data: { proyectoId: project.id, titulo: 'QA límite', estado, fechaLimite } }));
    const m = await (await get()).json();
    assert.deepEqual(counts(m), { total: 8, hechas: 2, pendientes: 5, enCurso: 1, trabajoPendiente: 6, vencidas: 3, progreso: 25,
      tareasPrincipales: 6, subtareas: 3,
      ritmo: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } });
    await verificarFisicos(m, project.id);
  } finally { await prisma.tarea.deleteMany({ where: { id: { in: created.map(t => t.id) } } }); }
});
test('revocación de membresía actual deniega próxima lectura aunque el JWT siga vigente', async () => {
  await prisma.membresia.delete({ where: { usuarioId_espacioId: { usuarioId: member.id, espacioId: space.id } } });
  assert.equal((await get(project.id, tokens[member.id])).status, 404);
});
test('archivo conserva conteos; eliminado lógico oculta; vacío no inventa ritmo cero', async () => {
  const before = await (await get()).json();
  await prisma.proyecto.update({ where: { id: project.id }, data: { archivado: true } });
  assert.deepEqual(counts(await (await get()).json()), counts(before));
  await prisma.proyecto.update({ where: { id: project.id }, data: { eliminadoEn: new Date() } });
  assert.equal((await get()).status, 404);
  await prisma.proyecto.update({ where: { id: project.id }, data: { eliminadoEn: null, archivado: false } });
  const empty = await prisma.proyecto.create({ data: { nombre: 'QA vacío', espacioId: space.id } });
  const m = await (await get(empty.id)).json();
  assert.deepEqual(counts(m), { total: 0, hechas: 0, pendientes: 0, enCurso: 0, trabajoPendiente: 0, vencidas: 0, progreso: 0, tareasPrincipales: 0, subtareas: 0, ritmo: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } });
  await verificarFisicos(m, empty.id);
  await verificarFisicos(before, project.id);
  // Bandeja de entrada: proyecto no eliminable con flag real; misma población/partición.
  const bandeja = await prisma.proyecto.create({ data: { nombre: 'QA bandeja', espacioId: space.id, esBandejaDeEntrada: true } });
  await prisma.tarea.create({ data: { proyectoId: bandeja.id, titulo: 'QA bandeja simple' } });
  const b = await (await get(bandeja.id)).json();
  assert.deepEqual(counts(b), { total: 1, hechas: 0, pendientes: 1, enCurso: 0, trabajoPendiente: 1, vencidas: 0, progreso: 0, tareasPrincipales: 1, subtareas: 0, ritmo: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } });
  await verificarFisicos(b, bandeja.id);
});
test('histograma interno UTC: ventana [inicio,corte), FINALIZADA contable, sin joins actuales; ritmo público protegido', async () => {
  const initial = await repo.leerInstantaneaVisible(project.id, actor.id);
  const monday = new Date(initial.calculadoEn); monday.setUTCHours(0, 0, 0, 0);
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  const week = 7 * 86400000;
  const start = new Date(monday.getTime() - 4 * week);
  const previous = new Date(monday.getTime() - week);
  const records = [
    [start, 'FINALIZADA', true, project.id],
    [new Date(start.getTime() - 1), 'FINALIZADA', true, project.id],
    [previous, 'FINALIZADA', true, project.id],
    [previous, 'REABIERTA', true, project.id],
    [previous, 'FINALIZADA', false, project.id],
    [previous, 'FINALIZADA', true, 'qa-proyecto-ajeno'],
    [new Date(monday.getTime() + 1), 'FINALIZADA', true, project.id],
    [new Date(initial.calculadoEn.getTime() + week), 'FINALIZADA', true, project.id],
  ];
  for (const [date, tipo, contable, proyectoId] of records) {
    // Solo QA: eventos sintéticos, NO evidencia de captura/cobertura real.
    const anterior = tipo === 'REABIERTA' ? 'HECHA' : 'PENDIENTE';
    const nuevo = tipo === 'REABIERTA' ? 'PENDIENTE' : 'HECHA';
    await prisma.$executeRaw`INSERT INTO eventos_finalizacion_tarea (id,"tareaId","proyectoId","estadoAnterior","estadoNuevo",tipo,"usuarioId",contable,"ocurridoEn")
      VALUES (${crypto.randomUUID()},${'qa-tarea-ya-ausente'},${proyectoId},${anterior}::"EstadoTarea",${nuevo}::"EstadoTarea",${tipo}::"TipoEventoFinalizacion",${actor.id},${contable},${date.toISOString()}::timestamptz)`;
  }
  const snapshot = await repo.leerInstantaneaVisible(project.id, actor.id);
  assert.deepEqual(snapshot.historial.grupos.map(g => ({ inicio: g.inicio.toISOString(), finalizaciones: g.finalizaciones })), [
    { inicio: start.toISOString(), finalizaciones: 1 }, { inicio: previous.toISOString(), finalizaciones: 1 },
    { inicio: monday.toISOString(), finalizaciones: 1 },
  ]);
  assert.equal(snapshot.historial.evidencia, null);
  const m = await (await get()).json();
  assert.deepEqual(m.ritmo, { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' });
});
test('padre + 2 hijas + principal suelta: principales físicas 2, subtareas 2, total 3 sin doble conteo', async () => {
  const p = await prisma.proyecto.create({ data: { nombre: 'QA canónico', espacioId: space.id } });
  try {
    const raiz = await prisma.tarea.create({ data: { titulo: 'Padre canónico', estado: 'PENDIENTE', proyectoId: p.id } });
    await prisma.tarea.create({ data: { titulo: 'Hija hecha', estado: 'HECHA', proyectoId: p.id, tareaPadreId: raiz.id } });
    await prisma.tarea.create({ data: { titulo: 'Hija pendiente', estado: 'PENDIENTE', proyectoId: p.id, tareaPadreId: raiz.id } });
    await prisma.tarea.create({ data: { titulo: 'Principal suelta', estado: 'PENDIENTE', proyectoId: p.id } });
    const m = await (await get(p.id)).json();
    assert.deepEqual(counts(m), { total: 3, hechas: 1, pendientes: 2, enCurso: 0, trabajoPendiente: 2, vencidas: 0, progreso: 33.3,
      tareasPrincipales: 2, subtareas: 2, ritmo: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } });
    // La invariante v1.8.1 está deprecada: la suma física (4) no es `total` (3).
    assert.equal(m.tareasPrincipales + m.subtareas, 4);
    assert.notEqual(m.tareasPrincipales + m.subtareas, m.total);
    await verificarFisicos(m, p.id);
  } finally {
    await prisma.tarea.deleteMany({ where: { proyectoId: p.id } });
    await prisma.proyecto.delete({ where: { id: p.id } });
  }
});
test('última subtarea eliminada vuelve contable al padre, sin doble conteo', async () => {
  await prisma.tarea.deleteMany({ where: { tareaPadreId: parent.id } });
  const m = await (await get()).json();
  assert.deepEqual(counts(m), { total: 1, hechas: 1, pendientes: 0, enCurso: 0, trabajoPendiente: 0, vencidas: 0, progreso: 100, tareasPrincipales: 1, subtareas: 0, ritmo: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } });
  await verificarFisicos(m, project.id);
});
