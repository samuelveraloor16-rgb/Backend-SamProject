import { promises as fs, constants } from 'node:fs';
import path from 'node:path';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { Client } from 'pg';
import type { PrismaClient } from '../../.artifacts/operacion-global-prisma/client';
import { BarreraLocalGlobal, CustodiaWindowsGlobal, SyncDirectorioGlobal } from '../../src/infraestructura/operacion-global/barrera-local-global';
import { RelojBdGlobal } from '../../src/infraestructura/operacion-global/reloj-bd-global';
import { CriptografiaSeguridadGlobal, TotpSeguridadGlobal, type AlgoritmoTotpGlobal } from '../../src/infraestructura/operacion-global/criptografia-seguridad-global';
import { BcryptPasswordHasher } from '../../src/infraestructura/seguridad/bcrypt-password-hasher';
import { PrismaUnidadSeguridadGlobal } from '../../src/infraestructura/operacion-global/prisma-unidad-seguridad-global';
import { SeguridadOperacionGlobal, type ContextoSolicitudGlobal, type CredencialSesionGlobal } from '../../src/aplicacion/operacion-global/seguridad-operacion-global';
import { AutorizacionPrivadaConsultasGlobal } from '../../src/infraestructura/operacion-global/autorizacion-consultas-global';
import { PrismaConsultasOperacionGlobal } from '../../src/infraestructura/operacion-global/prisma-consultas-operacion-global';
import { ProteccionConsultasGlobal } from '../../src/infraestructura/operacion-global/proteccion-consultas-global';
import { ConsultasGlobales } from '../../src/aplicacion/operacion-global/consultas-operacion-global';
import type { PoliticaSeguridadOperacionGlobal } from '../../src/dominio/puertos/seguridad-operacion-global.port';
import type { RegistroFactorTotp } from '../../src/dominio/operacion-global/registros-internos';
import type { ClientePrismaSeguridadGlobal } from '../../src/infraestructura/operacion-global/prisma-seguridad-global.types';
import { exigirPersistenciaAuthB1 } from '../../src/infraestructura/operacion-global/compatibilidad-auth-b1';

function exigir(v: unknown): asserts v { if (!v) throw new Error('Ensayo privado bloqueado'); }
function claves(v: object, nombres: string[]) { exigir(v && typeof v==='object' && !Array.isArray(v) && Object.keys(v).sort().join('|')===nombres.sort().join('|')); }
const hash = (v: string | Buffer) => createHash('sha256').update(v).digest('hex');
const REF = /^[A-Za-z0-9_-]{1,96}$/;
export interface ConfigEnsayoGlobal {
  version: 1; approvalId: string; nonce: string;
  target: { host: '127.0.0.1'; port: number; database: string; appRole: string; ownerRole: string; databaseOid: number; systemId: string; dataDirectory: string };
  custody: { approvalId: string; ancestorWriterSids: string[]; gateDirectory: string; evidenceDirectory: string };
  provenance: { receiptPath: string; sha256: string; globalSqlSha256: string; buildSha256: string };
  phases: ['seed', 'run', 'verify', 'terminal-failure'];
  policy: { approvalId: string; origin: string; csrfMax: number; inputMax: number; bootstrapOrigin: number; bootstrapContext: number; bootstrapPeriodMs: number;
    failureAggregation: 'COMPARTIDA'; challengeAttempt: 'SOLO_FALLO';
    window: 'MOVIL_EXCLUYE_BORDE'; delaysMs: [number,number,number,number,number]; collision: 'MAYOR_ESTRICTAMENTE_MAYOR_QUE_MARCA'; totp: { algoritmo: AlgoritmoTotpGlobal; t0: 0 } };
  terminalFailure: 'audit-insert-denied' | 'commit-ack-suppressed';
  acknowledge: 'SYNTHETIC_NEW_DB_ONLY_NO_HTTP_NO_RESUME';
}
/** Validacion pura: ni archivo de credenciales ni DB, tambien en tests offline. */
export function validarConfigEnsayoGlobal(c: ConfigEnsayoGlobal) {
  claves(c,['version','approvalId','nonce','target','custody','provenance','phases','policy','terminalFailure','acknowledge']);
  exigir(c && c.version === 1 && REF.test(c.approvalId) && /^[a-f0-9]{32}$/.test(c.nonce));
  const t = c.target;
  claves(t,['host','port','database','appRole','ownerRole','databaseOid','systemId','dataDirectory']);
  exigir(t && t.host === '127.0.0.1' && Number.isInteger(t.port) && t.port > 0 && t.port < 65536
    && t.database === `samproject_g0_${c.nonce}` && /^[a-z][a-z0-9_]{0,31}$/.test(t.appRole)
    && /^[a-z][a-z0-9_]{0,31}$/.test(t.ownerRole) && t.ownerRole !== t.appRole
    && Number.isSafeInteger(t.databaseOid) && t.databaseOid > 0 && /^\d+$/.test(t.systemId) && path.isAbsolute(t.dataDirectory));
  exigir(c.acknowledge === 'SYNTHETIC_NEW_DB_ONLY_NO_HTTP_NO_RESUME'
    && JSON.stringify(c.phases) === JSON.stringify(['seed','run','verify','terminal-failure'])
    && ['audit-insert-denied','commit-ack-suppressed'].includes(c.terminalFailure));
  exigir(c.custody && REF.test(c.custody.approvalId) && Array.isArray(c.custody.ancestorWriterSids) && c.custody.ancestorWriterSids.length > 0);
  claves(c.custody,['approvalId','ancestorWriterSids','gateDirectory','evidenceDirectory']);
  claves(c.provenance,['receiptPath','sha256','globalSqlSha256','buildSha256']);
  for (const p of [c.custody.gateDirectory, c.custody.evidenceDirectory, c.provenance.receiptPath]) exigir(path.isAbsolute(p) && !/^\\\\/.test(p));
  exigir(path.basename(c.custody.gateDirectory)===`gate-${c.nonce}` && path.basename(c.custody.evidenceDirectory)===`evidence-${c.nonce}`
    && c.provenance.receiptPath.includes(c.nonce));
  for (const p of [c.custody.gateDirectory,c.custody.evidenceDirectory,c.provenance.receiptPath]) exigir(!/samproject_expo|samproject_restore|\.expo-go-sandbox/i.test(p));
  exigir(c.custody.gateDirectory !== c.custody.evidenceDirectory && /^[a-f0-9]{64}$/.test(c.provenance.sha256)
    && /^[a-f0-9]{64}$/.test(c.provenance.globalSqlSha256) && /^[a-f0-9]{64}$/.test(c.provenance.buildSha256));
  const p = c.policy;
  claves(p,['approvalId','origin','csrfMax','inputMax','bootstrapOrigin','bootstrapContext','bootstrapPeriodMs','failureAggregation','challengeAttempt','window','delaysMs','collision','totp']);
  claves(p.totp,['algoritmo','t0']);
  exigir(p && REF.test(p.approvalId) && new URL(p.origin).protocol === 'https:' && new URL(p.origin).origin === p.origin
    && p.window === 'MOVIL_EXCLUYE_BORDE' && p.collision === 'MAYOR_ESTRICTAMENTE_MAYOR_QUE_MARCA'
    && p.failureAggregation === 'COMPARTIDA' && p.challengeAttempt === 'SOLO_FALLO'
    && p.totp && p.totp.t0 === 0 && p.totp.algoritmo === 'sha1'
    && Array.isArray(p.delaysMs) && p.delaysMs.length === 5);
  exigir(p.csrfMax === 128 && p.inputMax === 8192);
  exigir(p.bootstrapOrigin === 10 && p.bootstrapContext === 5 && p.bootstrapPeriodMs === 300000);
  exigir(JSON.stringify(p.delaysMs) === '[1000,2000,4000,8000,16000]');
  let anterior=0;for(const n of p.delaysMs){exigir(Number.isFinite(n)&&n>0&&n>=anterior&&n<=30000);anterior=n;}
}

export function parsearJsonlGlobal(texto: string): Record<string, unknown>[] {
  exigir(texto.length <= 1024 * 1024 && texto.endsWith('\n'));
  return texto.split('\n').filter(Boolean).map(linea => { const v: unknown = JSON.parse(linea); exigir(v && typeof v === 'object' && !Array.isArray(v)); return v as Record<string, unknown>; });
}
type Inventario = { enums: Record<string,string[]>; tables: Record<string,{ columns: Record<string,{ type:string;notNull:boolean;default:null }>; pk:string[];pkName:string }>;
  indexes: {name:string;table:string;fields:string[];unique:boolean}[]; fks: {name:string;table:string;fields:string[];foreignTable:string;foreignFields:string[];onDelete:string;onUpdate:string}[] };
export type ArtefactosEnsayo = { inventory: Inventario; sha256: string; prefix: {name:string;sha256:string}[]; sourceSha256: string; scriptSha256: string; buildSha256: string };
export type CrearPrismaPrivado = (role: string, password: string) => PrismaClient;

async function identidad(db: Client, c: ConfigEnsayoGlobal, role: string) {
  const r = await db.query(`SELECT current_database() AS db, session_user AS login, current_user AS role,
    inet_server_addr()::text AS host, inet_server_port() AS port,
    (SELECT oid::int FROM pg_catalog.pg_database WHERE datname=current_database()) AS oid,
    (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) AS system_id,
    current_setting('data_directory') AS data_directory`);
  const f = r.rows[0]; const t = c.target;
  exigir(r.rowCount === 1 && f.db === t.database && f.login === role && f.role === role && f.host === t.host && f.port === t.port
    && f.oid === t.databaseOid && f.system_id === t.systemId && path.resolve(f.data_directory) === path.resolve(t.dataDirectory));
}
async function catalogo(db: Client, inventario: Inventario) {
  const tablas = Object.keys(inventario.tables);
  const cols = await db.query(`SELECT c.relname AS tabla,a.attname AS columna,pg_catalog.format_type(a.atttypid,a.atttypmod) AS tipo,
    a.attnotnull AS required, pg_catalog.pg_get_expr(d.adbin,d.adrelid) AS defecto
    FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid=a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum
    WHERE n.nspname='public' AND c.relname=ANY($1::text[]) AND a.attnum>0 AND NOT a.attisdropped`, [tablas]);
  const normal = (t: string) => t.replace('timestamp(3) with time zone','TIMESTAMPTZ(3)').replace(/\btext\b/g,'TEXT').replace(/\binteger\b/g,'INTEGER').replace(/\bboolean\b/g,'BOOLEAN');
  exigir(cols.rowCount === Object.values(inventario.tables).reduce((n,t)=>n+Object.keys(t.columns).length,0));
  for (const f of cols.rows) {
    const e = inventario.tables[f.tabla]?.columns[f.columna];
    exigir(e && normal(f.tipo) === e.type && f.required === e.notNull && f.defecto === null);
  }
  const enums = await db.query(`SELECT t.typname,e.enumlabel FROM pg_catalog.pg_type t JOIN pg_catalog.pg_namespace n ON n.oid=t.typnamespace
    JOIN pg_catalog.pg_enum e ON e.enumtypid=t.oid WHERE n.nspname='public' AND t.typname=ANY($1::text[]) ORDER BY t.typname,e.enumsortorder`, [Object.keys(inventario.enums)]);
  for (const [tipo, esperado] of Object.entries(inventario.enums)) exigir(JSON.stringify(enums.rows.filter(f=>f.typname===tipo).map(f=>f.enumlabel))===JSON.stringify(esperado));
  const indices = await db.query(`SELECT ci.relname AS nombre,ct.relname AS tabla,i.indisunique AS unico,i.indisprimary AS primaria,
    array_agg(a.attname ORDER BY k.ord)::text[] AS campos
    FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class ci ON ci.oid=i.indexrelid JOIN pg_catalog.pg_class ct ON ct.oid=i.indrelid
    JOIN pg_catalog.pg_namespace n ON n.oid=ct.relnamespace CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY k(att,ord)
    JOIN pg_catalog.pg_attribute a ON a.attrelid=ct.oid AND a.attnum=k.att
    WHERE n.nspname='public' AND ct.relname=ANY($1::text[]) AND i.indisvalid AND i.indpred IS NULL AND i.indexprs IS NULL
    GROUP BY ci.relname,ct.relname,i.indisunique,i.indisprimary`, [tablas]);
  exigir(indices.rowCount === inventario.indexes.length + tablas.length);
  for (const [tabla,t] of Object.entries(inventario.tables)) exigir(indices.rows.some(f=>f.nombre===t.pkName && f.tabla===tabla && f.primaria && f.unico && JSON.stringify(f.campos)===JSON.stringify(t.pk)));
  for (const e of inventario.indexes) exigir(indices.rows.some(f=>f.nombre===e.name && f.tabla===e.table && f.unico===e.unique && !f.primaria && JSON.stringify(f.campos)===JSON.stringify(e.fields)));
  const fk = await db.query(`SELECT con.conname AS nombre,cl.relname AS tabla,ref.relname AS destino,con.confdeltype,con.confupdtype,
    ARRAY(SELECT a.attname::text FROM unnest(con.conkey) WITH ORDINALITY k(att,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=cl.oid AND a.attnum=k.att ORDER BY k.ord) AS campos,
    ARRAY(SELECT a.attname::text FROM unnest(con.confkey) WITH ORDINALITY k(att,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=ref.oid AND a.attnum=k.att ORDER BY k.ord) AS referencias
    FROM pg_catalog.pg_constraint con JOIN pg_catalog.pg_class cl ON cl.oid=con.conrelid JOIN pg_catalog.pg_namespace n ON n.oid=cl.relnamespace
    JOIN pg_catalog.pg_class ref ON ref.oid=con.confrelid WHERE n.nspname='public' AND cl.relname=ANY($1::text[]) AND con.contype='f'`, [tablas]);
  exigir(fk.rowCount===inventario.fks.length);
  for (const e of inventario.fks) exigir(fk.rows.some(f=>f.nombre===e.name && f.tabla===e.table && f.destino===e.foreignTable && f.confdeltype==='r' && f.confupdtype==='r'
    && JSON.stringify(f.campos)===JSON.stringify(e.fields) && JSON.stringify(f.referencias)===JSON.stringify(e.foreignFields)));
}

/** Generador fixture independiente del verificador: HMAC RFC, codigo solo RAM.
 * No firma falsa, reloj host ni semilla fija en modo real. */
function codigoFixture(seed: Buffer, step: number, alg: AlgoritmoTotpGlobal) {
  const contador=Buffer.alloc(8); contador.writeBigUInt64BE(BigInt(step)); const h=createHmac(alg,seed).update(contador).digest();
  try { const o=h[h.length-1]!&15; return String((h.readUInt32BE(o)&0x7fffffff)%1000000).padStart(6,'0'); }
  finally { contador.fill(0);h.fill(0); }
}
async function rechazo(p: Promise<unknown>, codigo: number) {
  try { await p; } catch(e) { exigir((e as {codigo?:number}).codigo===codigo); return; } throw new Error('Rechazo ausente');
}

/** No se invoca al importar. SOLO CLI autorizada, BD nueva ya preparada.
 * No create/schema/restore/cleanup; provisioning fixture y permisos terminales
 * son escrituras EXPLICITAS de esta fase, nunca enrollment productivo. */
export async function ejecutarEnsayoGlobal(c: ConfigEnsayoGlobal, passwords: { appPassword: string; ownerPassword: string },
  root: string, artefactos: ArtefactosEnsayo, crearPrisma: CrearPrismaPrivado, configPath: string) {
  // Contrato B1-a no representable por cliente/schema heredados. Sin ejecutar
  // config, custodia, evidencia ni conexiones de este harness histórico.
  exigirPersistenciaAuthB1();
  validarConfigEnsayoGlobal(c);
  claves(passwords,['appPassword','ownerPassword']);
  exigir(passwords && typeof passwords.appPassword==='string' && passwords.appPassword.length>0 && typeof passwords.ownerPassword==='string' && passwords.ownerPassword.length>0);
  exigir(c.provenance.globalSqlSha256===artefactos.sha256 && c.provenance.buildSha256===artefactos.buildSha256);
  const custodia = new CustodiaWindowsGlobal(path.join(root,'scripts/collect-global-private-directory.ps1'), c.custody.ancestorWriterSids);
  await custodia.verificar(c.custody.gateDirectory); await custodia.verificar(c.custody.evidenceDirectory);
  await custodia.verificarArchivo(configPath);await custodia.verificarArchivo(c.provenance.receiptPath);
  // La copia autorizada no puede cambiar entre lectura CLI y verificacion OS.
  exigir(hash(JSON.stringify(JSON.parse(await fs.readFile(configPath,'utf8'))))===hash(JSON.stringify(c)));
  const prueba = await fs.lstat(c.provenance.receiptPath); exigir(prueba.isFile() && !prueba.isSymbolicLink() && prueba.nlink===1 && prueba.size<=1024*1024);
  const recibo = await fs.readFile(c.provenance.receiptPath); exigir(hash(recibo)===c.provenance.sha256);
  const procedencia = parsearJsonlGlobal(recibo.toString('utf8')).at(-1);
  exigir(procedencia?.kind==='schema-confirmed-synthetic-new' && procedencia.nonce===c.nonce && procedencia.database===c.target.database
    && procedencia.databaseOid===c.target.databaseOid && procedencia.systemId===c.target.systemId
    && procedencia.globalSqlSha256===artefactos.sha256 && procedencia.commitKnown===true && procedencia.postSelect===true
    && JSON.stringify(procedencia.prefix)===JSON.stringify(artefactos.prefix));
  exigir((await fs.readdir(c.custody.gateDirectory)).length===0);
  const barrera = new BarreraLocalGlobal(c.custody.gateDirectory,custodia,new SyncDirectorioGlobal());
  // Antes de conectar, acreditar sincronizacion de directorios y claim durable.
  const primerCierre = await barrera.adquirir();
  const runId=randomUUID(); const evidencePath=path.join(c.custody.evidenceDirectory,`${runId}.jsonl`);
  const evidence=await fs.open(evidencePath,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL,0o600);
  const registro=async (phase:string,status:string) => {
    await evidence.writeFile(JSON.stringify({version:1,runId,approvalId:c.approvalId,phase,status,sourceSha256:artefactos.sourceSha256,
      scriptSha256:artefactos.scriptSha256,sqlSha256:artefactos.sha256,buildSha256:artefactos.buildSha256,configSha256:hash(JSON.stringify(c))})+'\n'); await evidence.sync();
    await new SyncDirectorioGlobal().sincronizar(c.custody.evidenceDirectory);
  };
  const conexion = (role:string,password:string) => new Client({host:c.target.host,port:c.target.port,database:c.target.database,user:role,password,
    connectionTimeoutMillis:5000,query_timeout:15000,statement_timeout:10000,application_name:'samproject-g0-private-one-shot',options:'-c search_path=public,pg_catalog -c timezone=UTC'});
  const owner=conexion(c.target.ownerRole,passwords.ownerPassword); let app: PrismaClient | undefined; let ownerPrisma: PrismaClient | undefined;
  const seed=randomBytes(20),securityRoot=randomBytes(32),queryRoot=randomBytes(32); let fixturePassword=randomBytes(32).toString('base64url');
  try {
    await registro('preflight','intent-no-db-writes'); await owner.connect();
    await owner.query('BEGIN READ ONLY'); await identidad(owner,c,c.target.ownerRole);
    await catalogo(owner,artefactos.inventory);
    const permisos=await owner.query(`SELECT r.rolsuper,r.rolcreaterole,r.rolcreatedb,r.rolbypassrls,
      pg_catalog.pg_has_role($1,$2,'MEMBER') AS owner_member,
      pg_catalog.has_table_privilege($1,'public.eventos_auditoria_operacion_global','INSERT') AS append,
      pg_catalog.has_table_privilege($1,'public.eventos_auditoria_operacion_global','UPDATE') AS edit,
      pg_catalog.has_table_privilege($1,'public.eventos_auditoria_operacion_global','DELETE') AS erase,
      EXISTS(SELECT 1 FROM pg_catalog.pg_namespace n, LATERAL pg_catalog.aclexplode(COALESCE(n.nspacl,pg_catalog.acldefault('n',n.nspowner))) a
        WHERE n.nspname='public' AND a.grantee=0 AND a.privilege_type='CREATE') AS public_writer
      FROM pg_catalog.pg_roles r WHERE r.rolname=$1`,[c.target.appRole,c.target.ownerRole]);
    const p=permisos.rows[0]; exigir(p && !p.rolsuper && !p.rolcreaterole && !p.rolcreatedb && !p.rolbypassrls && !p.owner_member && p.append && !p.edit && !p.erase && !p.public_writer);
    const empty=await owner.query(`SELECT (SELECT count(*)::int FROM public.usuarios) AS users,
      (SELECT count(*)::int FROM public.espacios_de_trabajo) AS spaces,(SELECT count(*)::int FROM public.operadores_globales) AS operators,
      (SELECT count(*)::int FROM public.eventos_auditoria_operacion_global) AS events,
      (SELECT count(*)::int FROM public.contextos_temporales_globales) AS contexts,(SELECT count(*)::int FROM public.limites_globales) AS limits`);
    exigir(Object.values(empty.rows[0]).every(n=>n===0));
    await owner.query('COMMIT');
    await primerCierre.confirmarCommit(); // preflight SOLO lecturas, commit conocido
    app=crearPrisma(c.target.appRole,passwords.appPassword); ownerPrisma=crearPrisma(c.target.ownerRole,passwords.ownerPassword);
    const appIdentity=conexion(c.target.appRole,passwords.appPassword);
    try { await appIdentity.connect(); await identidad(appIdentity,c,c.target.appRole); } finally { await appIdentity.end(); }
    const clock=new RelojBdGlobal();
    // NTFS no acredita una reserva T1 PG-local: no fabricar un claim PG ni
    // conservar la antigua reserva sin gate. Sin adaptador externo acreditado,
    // reservarSellados falla cerrado (además del guard incondicional de entrada).
    const crypto=new CriptografiaSeguridadGlobal({activa:{referencia:'ram-fixture',version:'v1'},claves:[{referencia:'ram-fixture',version:'v1',material:securityRoot}]});
    const totp=new TotpSeguridadGlobal(crypto,c.policy.totp); const bcrypt=new BcryptPasswordHasher();
    const passwordHash=await bcrypt.hash(fixturePassword);
    const op=`fixture_${c.nonce}`, grant=`grant_${c.nonce}`;
    await registro('seed','intent-authorized-synthetic'); const seedGate=await barrera.adquirir();
    const permisoSellado=await crypto.reservarSellados('sobre-totp',1);
    await ownerPrisma.$transaction(async tx=>{
      const now=await clock.ahora(tx); const prev=Math.floor(now.getTime()/30000)-1; exigir(prev>=0);
      const sealed=crypto.protegerFactor(seed,op,1,permisoSellado);
      const f:RegistroFactorTotp={operadorReferencia:op,version:1,secreto:sealed,creadoEn:now,confirmadoEn:now,revocadoEn:null,ultimoPasoAceptado:null};
      exigir((await totp.pasosCoincidentes({factor:f,codigo:codigoFixture(seed,prev,c.policy.totp.algoritmo),ahora:now,digitos:6,pasoSegundos:30,ventanaPasos:1})).includes(prev));
      await tx.operadorGlobal.create({data:{referencia:op,identificadorInterno:op,passwordHash,credencialVersion:1,creadoEn:now}});
      await tx.factorTotpGlobal.create({data:{operadorReferencia:op,version:1,creadoEn:now,confirmadoEn:now,ultimoPasoAceptado:prev,
        secretoSobreCifrado:sealed.sobreCifrado,secretoFormatoVersion:sealed.formatoVersion,secretoClaveReferencia:sealed.claveReferencia,secretoClaveVersion:sealed.claveVersion}});
      await tx.concesionGlobal.create({data:{concesionReferencia:grant,operadorReferencia:op,version:1,capacidades:['RESUMEN_LEER','USUARIOS_LEER_MASCARADO','ESPACIOS_LEER_ESTRUCTURA'],concedidaEn:now,revisadaEn:now}});
      for(const i of [1,2]){
        const user=`user_${c.nonce}_${i}`,space=`space_${c.nonce}_${i}`;
        await tx.usuario.create({data:{id:user,email:`fixture${i}@example.invalid`,nombre:`Ficticio ${i}`,passwordHash,creadoEn:now}});
        await tx.espacioDeTrabajo.create({data:{id:space,nombre:`Sintetico ${i}`,esPersonal:i===1,creadoEn:now,membresias:{create:{usuarioId:user,rol:'ADMINISTRADOR'}}}});
        await tx.proyecto.create({data:{id:`project_${c.nonce}_${i}`,nombre:'Ficticio',espacioId:space,archivado:i===2,creadoEn:now}});
        await tx.proyecto.create({data:{id:`inbox_${c.nonce}_${i}`,nombre:'Bandeja de entrada',espacioId:space,esBandejaDeEntrada:true,creadoEn:now}});
      }
      await tx.eventoAuditoriaOperacionGlobal.create({data:{operadorReferencia:op,operacion:'PROVISION',ocurridoEn:now,ambitoCategoria:'OPERADOR',resultado:'ACEPTADO',codigo:204,
        requestId:randomUUID(),actoCliReferencia:c.approvalId,actoCliAutorizacionReferencia:c.approvalId,actoCliEjecutorReferencia:c.custody.approvalId}});
    },{isolationLevel:'Serializable'});
    await seedGate.confirmarCommit(); await registro('seed','commit-known');
    const policy:PoliticaSeguridadOperacionGlobal={referencia:c.policy.approvalId,origenExactoHttps:c.policy.origin,maxLongitudCsrf:c.policy.csrfMax,maxLongitudEntrada:c.policy.inputMax,
      bootstrap:{porOrigen:c.policy.bootstrapOrigin,porContexto:c.policy.bootstrapContext,periodoMs:c.policy.bootstrapPeriodMs},agregacionFallos:c.policy.failureAggregation,intentoDesafio:c.policy.challengeAttempt,
      eventosEnVentana:(events,now,period)=>events.filter(e=>e.getTime()>now.getTime()-period),
      atrasoFalloMs:n=>c.policy.delaysMs[Math.min(5,n)-1]!,seleccionarPaso:pasos=>pasos.length?Math.max(...pasos):null};
    const seguridad=(cliente:ClientePrismaSeguridadGlobal)=>new SeguridadOperacionGlobal({unidad:new PrismaUnidadSeguridadGlobal(cliente,clock,barrera),primitivas:crypto,password:bcrypt,totp,politica:policy,
      autoridadRevocacion:{verificar:async()=>{throw new Error('Revocacion CLI no disponible en ensayo');}},actividad:{verificar:async()=>false}});
    const s=seguridad(app);
    // Contexto INTERNO instrumentado: no demuestra TLS, Origin ni cookies reales.
    const contexto=():ContextoSolicitudGlobal=>({requestId:randomUUID(),tlsVerificado:true,origen:c.policy.origin,fetchSite:'same-origin',origenRedConfiable:`cli_${c.nonce}`});
    let marcaEsperada = 0;
    const login=async()=>{
      const ctx=contexto();const pre=await s.prepararPreauth(ctx);let browser='',csrf='';pre.consumirTransporte(m=>{browser=m.preauth!;csrf=m.csrf!;});
      await rechazo(s.iniciarPassword({...ctx,requestId:randomUUID()},browser,'csrf-ajeno',{identificador:op,contrasena:fixturePassword}),403);
      const d=await s.iniciarPassword({...ctx,requestId:randomUUID()},browser,csrf,{identificador:op,contrasena:fixturePassword});d.consumirTransporte(m=>{csrf=m.csrf!;});
      const now=await app!.$transaction(tx=>clock.ahora(tx));const f=await ownerPrisma!.factorTotpGlobal.findUniqueOrThrow({where:{operadorReferencia_version:{operadorReferencia:op,version:1}},select:{ultimoPasoAceptado:true}});
      const step=[Math.floor(now.getTime()/30000),Math.floor(now.getTime()/30000)+1].find(p=>f.ultimoPasoAceptado === null || p > f.ultimoPasoAceptado);exigir(step!==undefined);
      const code=codigoFixture(seed,step,c.policy.totp.algoritmo);
      const ses=await s.verificarMfa({...ctx,requestId:randomUUID()},browser,csrf,{desafioId:d.respuesta.desafioId,respuestaMfa:code});let token='';ses.consumirTransporte(m=>{token=m.sesion!;});
      marcaEsperada = step;
      await rechazo(s.verificarMfa({...ctx,requestId:randomUUID()},browser,csrf,{desafioId:d.respuesta.desafioId,respuestaMfa:code}),401);
      return {clase:'SESION_OPACA_OPERACION' as const,identificador:token};
    };
    const cred=await login();
    const proteccion=new ProteccionConsultasGlobal({activa:'ram-v1',claves:[{id:'ram-v1',material:queryRoot}]});
    const consulta=(seg:SeguridadOperacionGlobal,credential:CredencialSesionGlobal,ctx=contexto())=>new ConsultasGlobales({autorizacion:new AutorizacionPrivadaConsultasGlobal(seg,ctx,credential),
      consultas:new PrismaConsultasOperacionGlobal(app!,clock,proteccion),cursor:proteccion,minimizacion:proteccion});
    const resumen=await consulta(s,cred).obtenerResumen(); exigir(resumen.totales.usuariosRegistrados===2 && resumen.totales.espaciosExistentes===2
      && resumen.totales.espaciosPersonales===1 && resumen.totales.proyectosActivos===1 && resumen.totales.proyectosArchivados===1 && resumen.totales.bandejasExistentes===2);
    const users=await consulta(s,cred).listarUsuarios({limite:1}); exigir(users.datos.length===1 && users.datos[0]!.emailMascarado==='***@***' && users.meta.siguienteCursor);
    const page2=await consulta(s,cred).listarUsuarios({limite:1,cursor:users.meta.siguienteCursor});exigir(page2.datos.length===1 && page2.meta.siguienteCursor===null);
    const spaces=await consulta(s,cred).listarEspacios(); exigir(spaces.datos.length===2 && spaces.datos.every(e=>e.totalMiembros===1 && e.totalProyectosOrdinarios===1 && e.totalBandejas===1));
    await rechazo(consulta(s,{clase:'SESION_OPACA_OPERACION',identificador:'sesion-ajena-inexistente'}).listarUsuarios({limite:1,cursor:users.meta.siguienteCursor}),401);
    await rechazo(s.autorizarLectura(contexto(),cred,'plataforma:salud:leer',async()=>{throw Error('NO debe leer');}),403);
    const valid=await s.validarSesion(contexto(),cred);await s.salir(contexto(),cred,valid.csrfToken);
    await rechazo(consulta(s,cred).obtenerResumen(),401);
    await registro('run','password-totp-reads-logout-denial-ok');
    const verify=conexion(c.target.ownerRole,passwords.ownerPassword);
    try {
      await verify.connect();await identidad(verify,c,c.target.ownerRole);
      const rows=await verify.query(`SELECT (SELECT count(*)::int FROM public.sesiones_operacion_global WHERE "operadorReferencia"=$1 AND "revocadaEn" IS NOT NULL
        AND "identificadorResumen" IS NULL AND "csrfSobreCifrado" IS NULL) AS revoked,
        (SELECT count(*)::int FROM public.eventos_auditoria_operacion_global WHERE "operadorReferencia"=$1 AND operacion='LECTURA' AND codigo=200) AS reads,
        (SELECT "ultimoPasoAceptado" FROM public.factores_totp_globales WHERE "operadorReferencia"=$1 AND version=1) AS watermark`,[op]);
      exigir(rows.rows[0].revoked===1 && rows.rows[0].reads>=4 && rows.rows[0].watermark===marcaEsperada);
    } finally {await verify.end();}
    await registro('verify','independent-postselect-ok');
    const finalCred=await login(); const finalCtx=contexto(); let selected=false;
    if(c.terminalFailure==='audit-insert-denied'){
      // Permiso REAL revocado por owner, no mock de auditoria; queda revocado.
      await registro('terminal-failure','intent-revoke-audit-insert');
      await owner.query(`REVOKE INSERT ON public.eventos_auditoria_operacion_global FROM "${c.target.appRole}"`);
      const permiso=await owner.query(`SELECT pg_catalog.has_table_privilege($1,'public.eventos_auditoria_operacion_global','INSERT') AS allowed`,[c.target.appRole]);exigir(permiso.rows[0].allowed===false);
      await rechazo(s.autorizarLectura(finalCtx,finalCred,'plataforma:resumen:leer',async()=>{
        const v=await new PrismaConsultasOperacionGlobal(app!,clock,proteccion).enInstantanea(tx=>tx.resumen());selected=true;return v;
      }),503);
    } else {
      await registro('terminal-failure','intent-suppress-real-commit-ack');
      const real=app;
      const suppress:ClientePrismaSeguridadGlobal={$transaction:async(trabajo,opciones)=>{
        await real.$transaction(trabajo,opciones); throw new Error('Fallo controlado de entrega de confirmacion');
      }};
      await rechazo(seguridad(suppress).autorizarLectura(finalCtx,finalCred,'plataforma:resumen:leer',async()=>{
        const v=await new PrismaConsultasOperacionGlobal(app!,clock,proteccion).enInstantanea(tx=>tx.resumen());selected=true;return v;
      }),503);
    }
    exigir(selected);await rechazo(barrera.adquirir(),503);
    await rechazo(new BarreraLocalGlobal(c.custody.gateDirectory,custodia,new SyncDirectorioGlobal()).adquirir(),503);
    const post=conexion(c.target.ownerRole,passwords.ownerPassword);
    try {await post.connect();await identidad(post,c,c.target.ownerRole);
      const e=await post.query(`SELECT count(*)::int AS n FROM public.eventos_auditoria_operacion_global WHERE "requestId"=$1`,[finalCtx.requestId]);
      exigir(e.rows[0].n===(c.terminalFailure==='commit-ack-suppressed'?1:0));
    } finally {await post.end();}
    await registro('terminal-failure',`${c.terminalFailure}-postselect-closed-no-delivery`);
    return {status:'SYNTHETIC_E2E_OBSERVED_NO_HTTP',terminalFailure:c.terminalFailure,runId};
  } catch {try{await registro('stop','failed-or-uncertain-no-retry');}catch{/* nunca sustituir evidencia por exito */}throw new Error('Ensayo bloqueado; conservar evidencia privada y reconciliar');}
  finally {seed.fill(0);securityRoot.fill(0);queryRoot.fill(0);fixturePassword='';passwords.appPassword='';passwords.ownerPassword='';
    await app?.$disconnect().catch(()=>{});await ownerPrisma?.$disconnect().catch(()=>{});await owner.end().catch(()=>{});await evidence.close();}
}
