import type { Client } from 'pg';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { PrismaClient } from '../../.artifacts/operacion-global-pg-local-prisma/client';
import type { PrismaClient as QueryPrismaClient } from '../../.artifacts/operacion-global-prisma/client';
import { must, validateConfig, type ConfigPgRunner } from './config';
import type { Db } from './catalog';
import type { Snapshot } from './evidence';
import type { TxRelojGlobal } from '../../src/infraestructura/operacion-global/reloj-bd-global';

export type Role = 'creatorRole' | 'ownerRole' | 'appRole' | 'verifierRole';
const cargar = createRequire(__filename);
export interface ConnectedDb extends Db { end(): Promise<void> }
/** SOLO se invocan despues de validar config/procedencia en entry. Sin .env,
 * conexion por import, reconnect loop, retry de query/transaccion ni fallback. */
export async function openDb(c: ConfigPgRunner, role: Role, password: string, maintenance = false): Promise<ConnectedDb> {
  validateConfig(c,c.authorization.phase);
  const allowed:Record<string,Role[]>={preflight:['creatorRole'],create:['creatorRole'],schema:['ownerRole'],exercise:['ownerRole','appRole','verifierRole'],verify:['verifierRole']};
  must(allowed[c.authorization.phase]?.includes(role)&&password.length > 0 && (maintenance ? role === 'creatorRole'&&['preflight','create'].includes(c.authorization.phase) : !['preflight','create'].includes(c.authorization.phase)));
  const { Client: PgClient }: { Client: typeof Client } = cargar('pg');
  const db = new PgClient({ host: c.target.host, port: c.target.port, database: maintenance ? 'postgres' : c.target.database,
    user: c.target[role], password, connectionTimeoutMillis: 5000, query_timeout: 15000, statement_timeout: 10000,
    application_name: 'samproject-pg-local-private', options: '-c search_path=public,pg_catalog -c timezone=UTC' });
  db.on('error', () => { void db.end().catch(() => {}); });
  try { await db.connect(); await identity(db, c, role, maintenance); return db; }
  catch { await db.end().catch(() => {}); throw Error('STOP_PG_LOCAL_CONNECTION'); }
}
export function makePrisma(c: ConfigPgRunner, root: string, role: 'appRole' | 'ownerRole', password: string): PrismaClient {
  validateConfig(c,'exercise');
  must(c.target.databaseOid && c.target.database === `samproject_g0_pg_${c.nonce}` && c.authorization.executionApproved === true);
  const { PrismaClient: PrivateClient }: { PrismaClient: typeof PrismaClient } = cargar(path.join(root,'.artifacts/operacion-global-pg-local-prisma/client'));
  const { PrismaPg }: typeof import('@prisma/adapter-pg') = cargar('@prisma/adapter-pg');
  return new PrivateClient({ adapter: new PrismaPg({ host: c.target.host, port: c.target.port, database: c.target.database,
    user: c.target[role], password, max: 3, connectionTimeoutMillis: 5000, query_timeout: 15000, statement_timeout: 10000,
    application_name: 'samproject-pg-local-prisma', options: '-c search_path=public,pg_catalog -c timezone=UTC' }),
    transactionOptions: { maxWait: 5000, timeout: 20000 }, log: [] });
}
/** El repositorio de consultas usa su cliente privado original (tipos nominales
 * de Prisma). Se compone REAL sobre el mismo destino; no casts ni repos nuevos. */
export function makeQueryPrisma(c: ConfigPgRunner, root: string, password: string): QueryPrismaClient {
  validateConfig(c,'exercise');
  must(c.target.databaseOid && c.target.database===`samproject_g0_pg_${c.nonce}`&&c.authorization.executionApproved===true);
  const {PrismaClient: QueryClient}: {PrismaClient:typeof QueryPrismaClient}=cargar(path.join(root,'.artifacts/operacion-global-prisma/client'));
  const {PrismaPg}: typeof import('@prisma/adapter-pg')=cargar('@prisma/adapter-pg');
  return new QueryClient({adapter:new PrismaPg({host:c.target.host,port:c.target.port,database:c.target.database,user:c.target.appRole,password,max:1,
    connectionTimeoutMillis:5000,query_timeout:15000,statement_timeout:10000,application_name:'samproject-pg-local-query',options:'-c search_path=public,pg_catalog -c timezone=UTC'}),
    transactionOptions:{maxWait:5000,timeout:20000},log:[]});
}
export async function identity(db: Db, c: ConfigPgRunner, role: Role, maintenance = false) {
  const r = await db.query(`SELECT current_database() AS db,session_user AS login,current_user AS role,
    inet_server_addr()::text AS host,inet_server_port() AS port,current_setting('data_directory') AS data,
    (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) AS system_id,
    (SELECT oid::int FROM pg_catalog.pg_database WHERE datname=current_database()) AS oid,
    (SELECT pg_catalog.pg_get_userbyid(datdba) FROM pg_catalog.pg_database WHERE datname=current_database()) AS dbowner,
    pg_catalog.pg_is_in_recovery() AS recovery,current_setting('fsync') AS fsync,
    current_setting('synchronous_commit') AS sync,current_setting('full_page_writes') AS fpw`);
  must(r.rowCount===1);assertIdentityRows(r.rows,c,role,maintenance);
}
function assertIdentityRows(rows:Record<string,unknown>[],c:ConfigPgRunner,role:Role,maintenance:boolean) {
  const f=rows[0],t=c.target;
  must(rows.length === 1 && f && f.db === (maintenance ? 'postgres' : t.database) && f.login === t[role] && f.role === t[role]
    && f.host === t.host && f.port === t.port && f.data === t.dataDirectory && f.system_id === t.systemId
    && (maintenance || f.oid === t.databaseOid && f.dbowner===t.ownerRole) && f.recovery === false && f.fsync === 'on' && f.sync === 'on' && f.fpw === 'on');
}
/** El pool puede abrir otra conexion: validar identidad/DATA DENTRO del tx que
 * va a escribir/leer, no presentar un preflight de otra conexion como binding. */
export async function identityTx(tx:TxRelojGlobal,c:ConfigPgRunner,role:'ownerRole'|'appRole') {
  const rows=await tx.$queryRaw<Record<string,unknown>[]>`SELECT current_database() AS db,session_user AS login,current_user AS role,
    inet_server_addr()::text AS host,inet_server_port() AS port,current_setting('data_directory') AS data,
    (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) AS system_id,
    (SELECT oid::int FROM pg_catalog.pg_database WHERE datname=current_database()) AS oid,
    (SELECT pg_catalog.pg_get_userbyid(datdba) FROM pg_catalog.pg_database WHERE datname=current_database()) AS dbowner,
    pg_catalog.pg_is_in_recovery() AS recovery,current_setting('fsync') AS fsync,
    current_setting('synchronous_commit') AS sync,current_setting('full_page_writes') AS fpw`;
  assertIdentityRows(rows,c,role,false);
}
export async function verifyRoles(db: Db, c: ConfigPgRunner, maintenance: boolean) {
  const t = c.target;
  const r = await db.query(`SELECT rolname,rolcanlogin,rolsuper,rolcreatedb,rolcreaterole,rolbypassrls FROM pg_catalog.pg_roles WHERE rolname=ANY($1::text[])`,
    [[t.creatorRole,t.ownerRole,t.appRole,t.verifierRole]]);
  must(r.rowCount === 4 && r.rows.every(f => f.rolcanlogin === true && f.rolsuper === false && f.rolcreaterole === false && f.rolbypassrls === false
    && f.rolcreatedb === (f.rolname === t.creatorRole)));
  const membership = await db.query(`SELECT pg_catalog.pg_has_role($1,$2,'SET') AS can_create_owner,
    pg_catalog.pg_has_role($3,$2,'MEMBER') AS app_owner,pg_catalog.pg_has_role($4,$2,'MEMBER') AS verifier_owner`,[t.creatorRole,t.ownerRole,t.appRole,t.verifierRole]);
  must(membership.rows[0]?.can_create_owner === true && membership.rows[0]?.app_owner === false && membership.rows[0]?.verifier_owner === false);
  if (maintenance) return;
  const p = await db.query(`SELECT pg_catalog.has_table_privilege($1,'public.eventos_auditoria_operacion_global','INSERT') AS append,
    pg_catalog.has_table_privilege($1,'public.eventos_auditoria_operacion_global','SELECT') AS read,
    pg_catalog.has_table_privilege($1,'public.eventos_auditoria_operacion_global','UPDATE,DELETE,TRUNCATE') AS edit,
    pg_catalog.has_table_privilege($2,'public.eventos_auditoria_operacion_global','SELECT') AS verify,
    pg_catalog.has_table_privilege($2,'public.eventos_auditoria_operacion_global','INSERT,UPDATE,DELETE,TRUNCATE') AS verifier_write,
    pg_catalog.has_schema_privilege($1,'public','CREATE') AS app_ddl,pg_catalog.has_schema_privilege($2,'public','CREATE') AS verifier_ddl,
    EXISTS(SELECT 1 FROM pg_catalog.pg_namespace n, LATERAL pg_catalog.aclexplode(COALESCE(n.nspacl,pg_catalog.acldefault('n',n.nspowner))) a
      WHERE n.nspname='public' AND a.grantee=0 AND a.privilege_type='CREATE') AS public_writer`,[t.appRole,t.verifierRole]);
  must(p.rows[0]?.append === true && p.rows[0]?.read === true && p.rows[0]?.edit === false && p.rows[0]?.public_writer === false
    &&p.rows[0]?.verify===true&&p.rows[0]?.verifier_write===false&&p.rows[0]?.app_ddl===false&&p.rows[0]?.verifier_ddl===false);
  // Permisos completos de todas las tablas usadas se verifican antes del fixture.
  for (const table of ['operadores_globales','concesiones_globales','factores_totp_globales','sesiones_operacion_global','contextos_temporales_globales','limites_globales','gate_ensayo_pg_local','intentos_ensayo_pg_local']) {
    const grant = await db.query(`SELECT pg_catalog.has_table_privilege($1,$2,'SELECT') AS r,
      pg_catalog.has_table_privilege($1,$2,'INSERT') AS i,pg_catalog.has_table_privilege($1,$2,'UPDATE') AS u,
      pg_catalog.has_table_privilege($1,$2,'DELETE,TRUNCATE') AS erase,pg_catalog.has_table_privilege($3,$2,'SELECT') AS verify,
      pg_catalog.has_table_privilege($3,$2,'INSERT,UPDATE,DELETE,TRUNCATE') AS verifier_write`,[t.appRole,`public.${table}`,t.verifierRole]);
    const insert = !['operadores_globales','concesiones_globales','factores_totp_globales'].includes(table);
    must(grant.rows[0]?.r === true && grant.rows[0]?.i === insert && grant.rows[0]?.u === true && grant.rows[0]?.erase === false
      && grant.rows[0]?.verify === true && grant.rows[0]?.verifier_write === false);
  }
  for(const table of ['usuarios','espacios_de_trabajo','membresias','proyectos']) {
    const g=await db.query(`SELECT pg_catalog.has_table_privilege($1,$2,'SELECT') AS r,pg_catalog.has_table_privilege($1,$2,'INSERT,UPDATE,DELETE,TRUNCATE') AS w,
      pg_catalog.has_table_privilege($3,$2,'SELECT') AS verify,pg_catalog.has_table_privilege($3,$2,'INSERT,UPDATE,DELETE,TRUNCATE') AS verifier_write`,[t.appRole,`public.${table}`,t.verifierRole]);
    must(g.rows[0]?.r===true&&g.rows[0]?.w===false&&g.rows[0]?.verify===true&&g.rows[0]?.verifier_write===false);
  }
}
export async function snapshot(db: Db): Promise<Snapshot> {
  const r = await db.query(`SELECT (SELECT count(*)::int FROM public.usuarios) AS users,(SELECT count(*)::int FROM public.espacios_de_trabajo) AS spaces,
    (SELECT count(*)::int FROM public.contextos_temporales_globales) AS contexts,(SELECT count(*)::int FROM public.limites_globales) AS limits,
    (SELECT count(*)::int FROM public.proyectos) AS projects,(SELECT count(*)::int FROM public.membresias) AS memberships,
    (SELECT count(*)::int FROM public.operadores_globales) AS operators,(SELECT count(*)::int FROM public.sesiones_operacion_global) AS sessions,
    (SELECT count(*)::int FROM public.sesiones_operacion_global WHERE "revocadaEn" IS NOT NULL AND "identificadorResumen" IS NULL AND "csrfSobreCifrado" IS NULL) AS revoked,
    (SELECT count(*)::int FROM public.sesiones_operacion_global WHERE "revocadaEn" IS NULL) AS unrevoked,
    (SELECT COALESCE(max("ultimoPasoAceptado"),0)::int FROM public.factores_totp_globales) AS "maxWatermark",
    (SELECT count(*)::int FROM public.eventos_auditoria_operacion_global WHERE operacion='PROVISION' AND codigo=204) AS provisions,
    (SELECT count(*)::int FROM public.eventos_auditoria_operacion_global WHERE operacion='INICIO' AND codigo=202) AS starts,
    (SELECT count(*)::int FROM public.eventos_auditoria_operacion_global WHERE operacion='MFA' AND codigo=200) AS mfas,
    (SELECT count(*)::int FROM public.eventos_auditoria_operacion_global WHERE operacion='LECTURA' AND codigo=200) AS reads,
    (SELECT count(*)::int FROM public.eventos_auditoria_operacion_global WHERE operacion='LOGOUT' AND codigo=204) AS logouts,
    (SELECT count(*)::int FROM public.eventos_auditoria_operacion_global WHERE operacion='SESION' AND codigo=401) AS denials,
    (SELECT count(*)::int FROM public.gate_ensayo_pg_local) AS gates,(SELECT count(*)::int FROM public.intentos_ensayo_pg_local) AS intents,
    (SELECT count(*)::int FROM public.intentos_ensayo_pg_local WHERE estado='PREPARADA') AS prepared,
    (SELECT count(*)::int FROM public.intentos_ensayo_pg_local WHERE estado='CONFIRMADA') AS confirmed,
    (SELECT count(*)::int FROM public.intentos_ensayo_pg_local WHERE estado='SELLADA') AS sealed,
    (SELECT count(*)::int FROM public.gate_ensayo_pg_local WHERE "activaReferencia" IS NOT NULL) AS active`);
  must(r.rowCount === 1); const f = r.rows[0]!;
  must(Object.values(f).every(v => Number.isSafeInteger(v) && Number(v) >= 0)); return f as unknown as Snapshot;
}
