'use strict';
// Harness focal. No arranque/reinicio, .env, cuentas, servicios ni clúster principal.
const fs = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');
const root = path.resolve(__dirname, '..');
const expectedData = path.join(root, '.expo-go-sandbox-b679e217', 'postgres-data');
async function conectar() {
  const c = JSON.parse(fs.readFileSync(path.join(root, '.expo-go-sandbox-b679e217/private/credentials.json'), 'utf8'));
  const client = new Client({ host: '127.0.0.1', port: 55432, user: c.bootstrap.user,
    password: c.bootstrap.password, database: 'samproject_expo', connectionTimeoutMillis: 3000,
    application_name: 'asistente_local_identity_guard' });
  await client.connect();
  try { return { client, identity: await verificarDestino(client) }; }
  catch (e) { await client.end(); throw e; }
}
async function verificarDestino(client) {
  const { rows } = await client.query(`SELECT current_database() db,
    (SELECT oid::text FROM pg_database WHERE datname=current_database()) oid,
    system_identifier::text sysid,current_setting('data_directory') data,
    current_setting('port') port,host(inet_server_addr()) host FROM pg_control_system()`);
  const r = rows[0];
  if (!r || r.db !== 'samproject_expo' || r.oid !== '24577' || r.sysid !== '7714437010241724400' ||
    r.host !== '127.0.0.1' || r.port !== '55432' || path.resolve(r.data) !== expectedData) {
    throw new Error('IDENTITY_MISMATCH');
  }
  return r;
}
async function verificarConexionAplicacion(client) {
  // samapp no puede leer data_directory (42501). NO conceder pg_read_all_settings.
  // sysid se acredita EN LA CONEXIÓN Prisma; el loader existente verifica DATA
  // por bootstrap y ambas conexiones deben pertenecer al mismo postmaster.
  const row=(await client.query(`SELECT current_database() db,
      (SELECT oid::text FROM pg_database WHERE datname=current_database()) oid,
      system_identifier::text sysid,current_setting('port') port,
      host(inet_server_addr()) host,pg_postmaster_start_time()::text started FROM pg_control_system()`)).rows[0];
  if(!row||row.db!=='samproject_expo'||row.oid!=='24577'||row.sysid!=='7714437010241724400'||row.host!=='127.0.0.1'||row.port!=='55432'||typeof row.started!=='string')throw Error('IDENTITY_MISMATCH');
  const {client:guard,identity}=await conectar();
  try {
    await guard.query('BEGIN READ ONLY');
    const expected=(await guard.query('SELECT pg_postmaster_start_time()::text started')).rows[0];
    if(!row||['db','oid','sysid','port','host'].some(k=>row[k]!==identity[k])||row.started!==expected.started)throw Error('IDENTITY_MISMATCH');
    await verificarDestino(guard);
    return {identidadVerificada:true,dataVerificadoPorGuard:true};
  } finally {try{await guard.query('ROLLBACK');}finally{await guard.end();}}
}
module.exports = { conectar, verificarDestino, verificarConexionAplicacion };
if (require.main === module) (async () => {
  const { client, identity } = await conectar();
  try {
    const tables = await client.query(`SELECT to_regclass('public.cuotas_asistente_diarias')::text cuota,
      to_regclass('public.asistente_tokens_dia_local')::text tokens,
      to_regclass('public.asistente_reservas_local')::text reservas`);
    let ddl = 0;
    if (process.argv.includes('--apply-assistant-only')) {
      await client.query('BEGIN');
      try {
        await verificarDestino(client);
        // Destino ya verificado en ESTA conexión. Solo los tres objetos de asistente.
        const t = tables.rows[0];
        if (!t.cuota) { await client.query(fs.readFileSync(path.join(root,
          'prisma/migrations/20261130180000_asistente_cuota_diaria_17c/migration.sql'), 'utf8')); ddl++; }
        if (Boolean(t.tokens) !== Boolean(t.reservas)) throw new Error('PARTIAL_SCHEMA');
        if (!t.tokens) { await client.query(fs.readFileSync(path.join(root, 'prisma/asistente-local-presupuesto.sql'), 'utf8')); ddl += 2; }
        await client.query('COMMIT');
      } catch (e) { await client.query('ROLLBACK'); throw e; }
    }
    const haveTables = process.argv.includes('--apply-assistant-only') || Object.values(tables.rows[0]).every(Boolean);
    const counts = haveTables ? await client.query(`SELECT (SELECT count(*) FROM cuotas_asistente_diarias)::int cuotas,
      (SELECT count(*) FROM asistente_tokens_dia_local)::int tokens,
      (SELECT count(*) FROM asistente_reservas_local)::int reservas`) : { rows: [null] };
    console.log(JSON.stringify({ identity, tablesBefore: tables.rows[0], ddl, counts: counts.rows[0],
      applied: process.argv.includes('--apply-assistant-only') }));
  } finally { await client.end(); }
})().catch(() => { console.error('SANDBOX_PREFLIGHT_FAILED (details withheld)'); process.exitCode = 1; });
