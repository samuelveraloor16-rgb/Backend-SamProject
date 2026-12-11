'use strict';
// QA focal de avisos internos (in-app) y lecturas de espacio personal/equipo.
// Regla vigente: el aviso interno se genera siempre para eventos existentes y NO
// depende de preferencias por evento (esas solo gobiernan canales externos, hoy OFF).
// Actores sintéticos existentes con custodia DPAPI. Sin SMTP, sin push, sin IA.
// Crea UNA tarea QA, un aviso interno y su outbox; elimina exactamente eso al final.
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const { conectar } = require('./asistente-local-sandbox.cjs');
const { ip } = require(path.join(root, '.expo-go-sandbox-b679e217/mvp-private-policy.cjs'));
const outDir = path.join(root, '.artifacts/avisos-internos');
const manifestFile = path.join(outDir, 'private-ids.json');
const reportFile = path.join(outDir, 'report.json');
const espacioQa = 'QA invitaciones internas aceptacion';
const marca = 'QA aviso interno sin preferencia';
const sha256 = t => crypto.createHash('sha256').update(String(t)).digest('hex');

let db;
let requests = 0;
const solicitudes = [];

async function req(token, method, route, body, headers = {}) {
  requests++;
  const r = await fetch(`http://${ip}:3007/api/v1${route}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15000),
  });
  const texto = await r.text();
  let json = null;
  try { json = texto ? JSON.parse(texto) : null; } catch { json = null; }
  solicitudes.push({ method, route: route.replace(/[0-9a-z]{20,}/gi, '<id>'), status: r.status });
  return { status: r.status, json };
}

function actor(quien) {
  const archivo = quien === 'A' ? '.artifacts/qa-fase4-protegida/custodia.ps1' : 'scripts/qa-invitaciones-custodia.ps1';
  const run = accion => cp.spawnSync('powershell.exe',
    ['-NoProfile', '-NonInteractive', '-File', path.join(root, archivo), '-Action', accion],
    { encoding: 'utf8', timeout: 20000 });
  assert.equal(run('Check').stdout, 'PASS', 'custodia QA no verificada');
  const abierto = run('Open');
  assert.equal(abierto.status, 0, 'custodia QA no disponible');
  const s = JSON.parse(abierto.stdout);
  assert.equal(s.synthetic, true);
  assert.ok(String(s.email).endsWith('@example.invalid'));
  return { email: s.email, contrasena: s.contrasena };
}

async function login(quien) {
  const { email, contrasena } = actor(quien);
  const r = await req(null, 'POST', '/auth/login', { email, contrasena });
  assert.equal(r.status, 200, 'login QA ' + quien);
  return { id: r.json.usuario.id, token: r.json.accessToken };
}

async function contar() {
  const uno = async sql => Number((await db.query(sql)).rows[0].n);
  return {
    notificaciones: await uno('SELECT count(*)::int n FROM notificaciones'),
    identidades: await uno('SELECT count(*)::int n FROM identidades_aviso'),
    outbox: await uno('SELECT count(*)::int n FROM push_outbox'),
    dispositivos: await uno('SELECT count(*)::int n FROM dispositivos'),
  };
}

async function limpiar(ids) {
  const borrado = { tarea: null, notificacionesRetiradas: 0, identidadesRetiradas: 0, outboxRetirados: 0 };
  if (ids?.tareaId) {
    const r = await req(ids.tokenB, 'DELETE', `/tareas/${ids.tareaId}`);
    borrado.tarea = r.status;
  }
  const sobrantes = await db.query('SELECT "id" FROM notificaciones WHERE "id" = ANY($1::text[])', [ids?.notificacionIds ?? []]);
  for (const fila of sobrantes.rows) {
    // Solo avisos identificados como propios de esta prueba (IDs en manifiesto privado).
    const d = await db.query('DELETE FROM notificaciones WHERE "id" = $1', [fila.id]);
    borrado.notificacionesRetiradas += d.rowCount;
  }
  if (ids?.digest) {
    const d = await db.query('DELETE FROM identidades_aviso WHERE "digest" = $1', [ids.digest]);
    borrado.identidadesRetiradas += d.rowCount;
  }
  if (ids?.outboxId) {
    const d = await db.query('DELETE FROM push_outbox WHERE "id" = $1 AND "estado" = \'PENDIENTE\'', [ids.outboxId]);
    borrado.outboxRetirados += d.rowCount;
  }
  return borrado;
}

async function principal() {
  assert.equal(fs.existsSync(manifestFile), false, 'Existe manifiesto previo: inspeccionar antes de repetir');
  db = (await conectar()).client;
  const antes = await contar();
  const A = await login('A');
  const B = await login('B');

  // Preferencias efectivas del destinatario: sin fila persistida (no opt-in).
  const preferencias = await req(A.token, 'GET', '/perfil/preferencias-notificaciones');
  assert.equal(preferencias.status, 200);
  const filasPref = await db.query('SELECT count(*)::int n FROM preferencias_notificaciones WHERE "usuarioId" = $1', [A.id]);
  const inApp = Object.fromEntries(preferencias.json.preferencias.map(p => [p.tipo, p.inApp]));

  // Espacios de B (administrador) y localización del espacio QA de equipo.
  const espaciosB = await req(B.token, 'GET', '/espacios?page=1&pageSize=50');
  assert.equal(espaciosB.status, 200);
  const equipo = espaciosB.json.datos.find(e => e.nombre === espacioQa);
  assert.ok(equipo, 'espacio QA de equipo no disponible');

  // Lecturas de espacio personal y de equipo, sin mutar nada.
  const espaciosA = await req(A.token, 'GET', '/espacios?page=1&pageSize=50');
  assert.equal(espaciosA.status, 200);
  const personalA = espaciosA.json.datos.find(e => e.esPersonal);
  assert.ok(personalA, 'A no tiene espacio personal');
  const directorioPersonalA = await req(A.token, 'GET', `/espacios/${personalA.id}/miembros?page=1&pageSize=20`);
  assert.equal(directorioPersonalA.status, 200);
  const directorioEquipo = await req(A.token, 'GET', `/espacios/${equipo.id}/miembros?page=1&pageSize=20`);
  assert.equal(directorioEquipo.status, 200);
  const directorioPersonalAjeno = await req(B.token, 'GET', `/espacios/${personalA.id}/miembros?page=1&pageSize=20`);
  assert.equal(directorioPersonalAjeno.status, 404);
  const bandeja = await db.query(
    'SELECT p."id" FROM "proyectos" p JOIN "espacios_de_trabajo" e ON e."id" = p."espacioId" WHERE e."id" = $1 AND p."esBandejaDeEntrada" LIMIT 1',
    [equipo.id]);
  assert.equal(bandeja.rowCount, 1, 'bandeja de entrada del espacio QA no disponible');

  // Evento existente: B crea una tarea asignada a A (TAREA_ASIGNADA, inApp por defecto false).
  const creada = await req(B.token, 'POST', `/proyectos/${bandeja.rows[0].id}/tareas`, {
    titulo: `${marca} ${new Date().toISOString()}`, prioridad: 'MEDIA', responsableId: A.id,
  });
  assert.equal(creada.status, 201, 'creación de tarea QA');
  const tareaId = creada.json.id;

  const avisos = await req(A.token, 'GET', '/notificaciones?page=1&pageSize=50');
  assert.equal(avisos.status, 200);
  const aviso = avisos.json.datos.find(n => n.tipo === 'TAREA_ASIGNADA' && n.datos && n.datos.tareaId === tareaId);
  assert.ok(aviso, 'el aviso interno no aparece en la bandeja del destinatario');

  const filasNotif = await db.query(
    'SELECT "id","tipo","leida" FROM "notificaciones" WHERE "usuarioId" = $1 AND "tareaId" = $2', [A.id, tareaId]);
  assert.equal(filasNotif.rowCount, 1);
  const identidad = await db.query('SELECT "digest" FROM "identidades_aviso"');
  assert.equal(identidad.rowCount, 1);
  const outbox = await db.query('SELECT "id","estado","intentos" FROM "push_outbox" WHERE "tareaId" = $1', [tareaId]);
  assert.equal(outbox.rowCount, 1);
  assert.equal(outbox.rows[0].estado, 'PENDIENTE');
  assert.equal(Number(outbox.rows[0].intentos), 0);

  const ids = {
    tareaId, tokenB: B.token, digest: identidad.rows[0].digest, outboxId: outbox.rows[0].id,
    notificacionIds: filasNotif.rows.map(r => r.id),
  };
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(manifestFile, JSON.stringify({ ...ids, tokenB: undefined, creadoEn: new Date().toISOString() }, null, 2), { mode: 0o600 });

  const limpieza = await limpiar(ids);
  fs.rmSync(manifestFile, { force: true });
  const despues = await contar();

  const reporte = {
    pass: true,
    regla: 'aviso interno no depende de preferencias por evento',
    preferenciasDestinatario: { filasPersistidas: Number(filasPref.rows[0].n), efectivasInApp: inApp },
    espacioEquipo: { encontrado: true, rolActorB: equipo.miRol },
    directorios: {
      personalActor: { status: directorioPersonalA.status, total: directorioPersonalA.json.meta.total, totalAdministradores: directorioPersonalA.json.meta.totalAdministradores },
      equipo: { status: directorioEquipo.status, total: directorioEquipo.json.meta.total, totalAdministradores: directorioEquipo.json.meta.totalAdministradores },
      PersonalAjeno: { status: directorioPersonalAjeno.status },
    },
    evento: { tipo: 'TAREA_ASIGNADA', tareaCreada: creada.status, avisoVisible: Boolean(aviso), avisoTipo: aviso.tipo },
    postgres: { avisoFilas: filasNotif.rowCount, identidadFilas: identidad.rowCount, outboxFilas: outbox.rowCount, outboxEstado: outbox.rows[0].estado, outboxIntentos: Number(outbox.rows[0].intentos) },
    conteos: { antes, despues },
    limpieza,
    solicitudes: { total: requests, detalle: solicitudes },
    sinCorreo: true, sinPush: true, sinIA: true, sinDatosReales: true,
  };
  fs.writeFileSync(reportFile, JSON.stringify(reporte, null, 2));
  console.log(JSON.stringify({ pass: true, preferenciasDestinatario: reporte.preferenciasDestinatario, directorios: reporte.directorios, evento: reporte.evento, postgres: reporte.postgres, conteos: reporte.conteos, limpieza, solicitudes: requests }));
}

async function soloLimpiar() {
  db = (await conectar()).client;
  assert.equal(fs.existsSync(manifestFile), true, 'No hay manifiesto de prueba que limpiar');
  const ids = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  const limpieza = await limpiar(ids);
  fs.rmSync(manifestFile, { force: true });
  console.log(JSON.stringify({ pass: true, limpieza, conteos: await contar() }));
}

const modo = process.argv[2] === 'cleanup' ? soloLimpiar : principal;
modo().catch(e => {
  console.error(JSON.stringify({ pass: false, type: e.constructor?.name, mensaje: String(e.message).slice(0, 200) }));
  process.exitCode = 1;
}).finally(async () => { if (db) { try { await db.end(); } catch { /* ya cerrado */ } } });
