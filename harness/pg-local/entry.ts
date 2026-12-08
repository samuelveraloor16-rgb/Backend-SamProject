import path from 'node:path';
import { fork } from 'node:child_process';
import { must, validateConfig, validateSecrets, type ConfigPgRunner, type Phase, type SecretsPgRunner } from './config';
import { localPath, openEvidence, prior, record } from './evidence';
import { verifyCatalog, type Inventory } from './catalog';
import { identity, makePrisma, openDb, snapshot, verifyRoles, type ConnectedDb, type Role } from './resources';
import { fixture, newMaterial, wipeMaterial } from './scenarios';
import { ownedWorker, safeEnv } from './ipc';
import { exerciseFlow, assertOutcome } from './flow';
import { exigirPersistenciaAuthB1 } from '../../src/infraestructura/operacion-global/compatibilidad-auth-b1';

export interface RuntimeArtifacts {
  buildSha256:string;globalV2Sha256:string;deltaSha256:string;inventory:Inventory;
  sql:{name:string;sha256:string;text:string}[];
}
/** Entra SOLO por CLI explicita despues de verificar build/config/input. No main,
 * constructor de PG/Prisma, red ni filesystem en el nivel superior del modulo. */
export async function runPhase(root:string, phase:Phase, c:ConfigPgRunner, secrets:SecretsPgRunner, artifacts:RuntimeArtifacts) {
   // Incluso preflight abre PG: no es el plan/inventario offline.
   exigirPersistenciaAuthB1();
  validateConfig(c,phase);validateSecrets(secrets,phase);
  must(c.provenance.buildSha256===artifacts.buildSha256&&c.provenance.globalV2Sha256===artifacts.globalV2Sha256&&c.provenance.deltaSha256===artifacts.deltaSha256);
  await localPath(c.paths.approvedDirectory,true);
  const required:Partial<Record<Phase,Phase[]>>={create:['preflight'],schema:['create'],exercise:['schema'],verify:['schema','exercise']};
  for(const previous of required[phase]??[]) {
    const receipt=await prior(c,previous,phase==='verify'&&previous==='exercise');
    if(previous==='create'||previous==='schema')must(receipt.databaseOid===c.target.databaseOid);
  }
  const evidence=await openEvidence(c,phase);const connections:ConnectedDb[]=[];
  const note=async(step:string)=>evidence.append(record(c,phase,'STEP',{step}));
  const connect=async(role:Role,maintenance=false)=>{
    const field=role.replace('Role','Password') as keyof SecretsPgRunner;
    const db=await openDb(c,role,secrets[field],maintenance);connections.push(db);return db;
  };
  try {
    await evidence.append(record(c,phase,'INTENT'));
    if(phase==='preflight'||phase==='create') {
      const db=await connect('creatorRole',true);await verifyRoles(db,c,true);
      const exists=await db.query('SELECT oid::int AS oid FROM pg_catalog.pg_database WHERE datname=$1',[c.target.database]);must(exists.rowCount===0);
      if(phase==='preflight'){await evidence.append(record(c,phase,'PASS',{step:'identity-roles-new-target-absent'}));return;}
      await note('create-database-intent');
      // Identificadores de config strict allowlist, jamais parametre SQL libre.
      await db.query(`CREATE DATABASE "${c.target.database}" OWNER "${c.target.ownerRole}" TEMPLATE template0 ENCODING 'UTF8'`);
      const post=await db.query('SELECT oid::int AS oid,pg_catalog.pg_get_userbyid(datdba) AS owner FROM pg_catalog.pg_database WHERE datname=$1',[c.target.database]);
      must(post.rowCount===1&&post.rows[0]?.owner===c.target.ownerRole&&Number.isSafeInteger(post.rows[0]?.oid)&&Number(post.rows[0]?.oid)>0);
      await evidence.append(record(c,phase,'PASS',{step:'new-database-commit-known-postselect',databaseOid:Number(post.rows[0]!.oid)}));return;
    }
    if(phase==='schema') {
      const db=await connect('ownerRole');
      const empty=await db.query(`SELECT count(*)::int AS n FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S')`);
      must(empty.rows[0]?.n===0);
      for(const artifact of artifacts.sql) {
        await evidence.append(record(c,phase,'STEP',{step:`intent-${artifact.name}`,artifactSha256:artifact.sha256}));
        await db.query(artifact.text); // Literales completos: respeta BEGIN/COMMIT internos del prefijo.
        await evidence.append(record(c,phase,'STEP',{step:`confirmed-${artifact.name}`,artifactSha256:artifact.sha256}));
      }
      await identity(db,c,'ownerRole');await verifyCatalog(db,artifacts.inventory);
      await evidence.append(record(c,phase,'PASS',{step:'schema-nine-models-postselect',databaseOid:c.target.databaseOid!}));return;
    }
    const verifier=await connect('verifierRole');await verifyCatalog(verifier,artifacts.inventory);
    if(phase==='verify') {
      const previous=await prior(c,'exercise',true),after=await snapshot(verifier);
      if(previous.kind!=='PASS'){await evidence.append(record(c,phase,'STOP',{step:'observed-uncertain-no-unlock',after}));throw Error('EXERCISE_UNCERTAIN');}
      assertOutcome(c,previous.before,after);must(JSON.stringify(after)===JSON.stringify(previous.after));
      await evidence.append(record(c,phase,'PASS',{step:'independent-readonly-confirmed',after,databaseOid:c.target.databaseOid!}));return;
    }
    const owner=await connect('ownerRole');await verifyRoles(owner,c,false);
    const appIdentity=await connect('appRole');await identity(appIdentity,c,'appRole');
    const material=newMaterial(secrets.appPassword),ownerPrisma=makePrisma(c,root,'ownerRole',secrets.ownerPassword);
    try {
      const observed=await exerciseFlow(c,material,{
        snapshot:async()=>{
          // Fence de observacion, NO DML ni reconciliacion/unlock. Espera a que
          // cualquier T1/T2/T3 anterior termine antes del SELECT independiente.
          // Si no se obtiene el lock, STOP; ausencia sola NO decide rollback.
          await owner.query('SELECT "id" FROM public.gate_ensayo_pg_local WHERE "id"=1 FOR UPDATE');
          return snapshot(verifier);
        },fixture:()=>fixture(c,material,ownerPrisma),note,
        revokeAuditInsert:async()=>{
          must(c.scenario==='audit-denied');await identity(owner,c,'ownerRole');
          await owner.query(`REVOKE INSERT ON public.eventos_auditoria_operacion_global FROM "${c.target.appRole}"`);
          const r=await verifier.query(`SELECT pg_catalog.has_table_privilege($1,'public.eventos_auditoria_operacion_global','INSERT') AS allowed`,[c.target.appRole]);must(r.rows[0]?.allowed===false);
        },
        spawn:init=>ownedWorker(fork(path.join(__dirname,'worker.js'),['--private-pg-local-worker'],{
          execPath:process.execPath,execArgv:[],env:safeEnv(),stdio:['ignore','pipe','pipe','ipc'],serialization:'json',windowsHide:true,
        }),init),
      });
      await evidence.append(record(c,phase,'PASS',{step:'scenario-observed-retain-database',...observed,databaseOid:c.target.databaseOid!}));
    } finally {wipeMaterial(material);await ownerPrisma.$disconnect().catch(()=>{});}
  } catch {
    try{await evidence.append(record(c,phase,'STOP',{step:'failed-or-uncertain-no-retry'}));}catch{/* sin reapertura ni compensacion */}
    throw Error('STOP_PG_LOCAL_NO_RETRY');
  } finally {
    for(const key of Object.keys(secrets) as (keyof SecretsPgRunner)[])secrets[key]='';
    for(const db of connections)await db.end().catch(()=>{});await evidence.close();
  }
}
