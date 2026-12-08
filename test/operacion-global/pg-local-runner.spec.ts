/** SOLO DOBLES de DB/IPC/FS. Ningun worker, socket, PG o E2E real. */
import path from 'node:path';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import childProcess from 'node:child_process';
import { EventEmitter } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import { validateConfig, validateSecrets, scopeHash, EXCLUSIONS, SCENARIOS, type ConfigPgRunner, type Phase } from '../../harness/pg-local/config';
import { record, parseJsonl, type Snapshot } from '../../harness/pg-local/evidence';
import { checkAst, verifyCatalog, type Inventory, type Db } from '../../harness/pg-local/catalog';
import { assertOutcome, exerciseFlow } from '../../harness/pg-local/flow';
import { bindParentLoss, ownedWorker, safeEnv, validateInit, validateWorkerEvent, type Init, type OwnedWorker, type WorkerEvent } from '../../harness/pg-local/ipc';
import { FaultController, fixture as provisionFixture, fixtureCode, newMaterial, wipeMaterial } from '../../harness/pg-local/scenarios';
import * as resources from '../../harness/pg-local/resources';
import * as evidence from '../../harness/pg-local/evidence';
import * as catalog from '../../harness/pg-local/catalog';
import * as flow from '../../harness/pg-local/flow';
import { runPhase, type RuntimeArtifacts } from '../../harness/pg-local/entry';
import { PgLocalDoble } from './dobles-pg-local';
import { aprobacionPgDoble } from './dobles-pg-local';
import { NucleoProtocoloPgLocal } from '../../src/infraestructura/operacion-global/pg-local/protocolo-pg-local';
import type { TransaccionSeguridadGlobal } from '../../src/dominio/puertos/seguridad-operacion-global.port';
import { RelojBdGlobal } from '../../src/infraestructura/operacion-global/reloj-bd-global';
const cli: {main(args:string[]):Promise<Record<string,unknown>>;mode(args:string[]):string;artifacts():RuntimeArtifacts} = createRequire(__filename)('../../scripts/global-pg-local-runner.cjs');

function config(phase:Phase='exercise'):ConfigPgRunner {
  const nonce='b'.repeat(32);
  return {version:1,protocol:'PG_UNICO_STORE_LOCAL_SINTETICO_V1',nonce,scenario:'success',
    authorization:{phase,executionApproved:true,profileApproved:true,reference:'DOBLE_NO_APROBACION_REAL',profileReference:'perfil-doble',exclusions:EXCLUSIONS,
      custodianReference:'custodio-doble',rolesReference:'roles-doble',targetReference:'destino-doble',ddlReference:'ddl-doble',fixtureReference:'fixture-doble',
      ramKeysReference:'ram-doble',faultReference:'fallo-doble',permittedDirectoryReference:'ruta-doble'},
    target:{host:'127.0.0.1',port:5432,database:`samproject_g0_pg_${nonce}`,databaseOid:['preflight','create'].includes(phase)?null:123,
      systemId:'1234567890123456789',dataDirectory:path.resolve('DATA-FICTICIA-NO-LEIDA'),maintenanceDatabase:'postgres',creatorRole:'creator_fixture',ownerRole:'owner_fixture',appRole:'app_fixture',verifierRole:'verify_fixture'},
    paths:{approvedDirectory:path.resolve(`pg-local-${nonce}`)},
    provenance:{buildSha256:'a'.repeat(64),globalV2Sha256:'c'.repeat(64),deltaSha256:'d'.repeat(64),receipts:{preflight:'e'.repeat(64),create:'e'.repeat(64),schema:'e'.repeat(64),exercise:'e'.repeat(64)}},
    policy:{approvedForTrial:true,approvalReference:'politica-doble',origin:'https://localhost:8443',csrfMax:128,inputMax:8192,bootstrapOrigin:10,bootstrapContext:5,bootstrapPeriodMs:300000,
      failureAggregation:'COMPARTIDA',challengeAttempt:'SOLO_FALLO',window:'MOVIL_EXCLUYE_BORDE',collision:'MAYOR_ESTRICTAMENTE_MAYOR_QUE_MARCA',delaysMs:[1000,2000,4000,8000,16000],totp:{algoritmo:'sha1',t0:0}}};
}
const empty = ():Snapshot=>({users:0,spaces:0,operators:0,sessions:0,revoked:0,unrevoked:0,contexts:0,limits:0,projects:0,memberships:0,
  maxWatermark:0,provisions:0,starts:0,mfas:0,reads:0,logouts:0,denials:0,gates:0,intents:0,prepared:0,confirmed:0,sealed:0,active:0});
const completed = ():Snapshot=>({...empty(),users:2,spaces:2,operators:1,projects:4,memberships:2,sessions:1,revoked:1,maxWatermark:1000,provisions:1,starts:1,mfas:1,reads:4,logouts:1,denials:1,gates:1,intents:8,sealed:8});
function afterFault(c:ConfigPgRunner,before:Snapshot):Snapshot {
  const commit=['ack-t2','ack-t3','kill-t2'].includes(c.scenario),n=commit?1:0;
  return {...before,intents:before.intents+1,sessions:before.sessions+n,mfas:before.mfas+n,maxWatermark:before.maxWatermark+n*7,unrevoked:n,
    prepared:commit?0:1,confirmed:commit&&c.scenario!=='ack-t3'?1:0,sealed:before.sealed+(c.scenario==='ack-t3'?1:0),active:c.scenario==='ack-t3'?0:1};
}
afterEach(()=>jest.restoreAllMocks());

describe('CLI/config PG local: default no conecta y alcance nunca se infiere',()=>{
  it.each([{challengeAttempt:'TODA_VERIFICACION'}, {collision:'MAYOR_NO_CONSUMIDO_SIN_MONOTONIA'}, {failureAggregation:'POR_FACTOR'},
    {csrfMax:4096}, {inputMax:4096}, {bootstrapContext:10}, {bootstrapPeriodMs:60000}, {totp:{algoritmo:'sha256',t0:0}}])('perfil histórico %j no satisface B0', cambio => {
    const c = config(); Object.assign(c.policy, cambio); expect(() => validateConfig(c, 'exercise')).toThrow();
  });
  it('import/NO_OP/plan no invocan constructor DB, worker o Prisma',async()=>{
    const spy=jest.spyOn(resources,'openDb').mockRejectedValue(Error('NO_DB'));
    const fork=jest.spyOn(childProcess,'fork').mockImplementation(()=>{throw Error('NO_WORKER');});
    expect(await cli.main([])).toMatchObject({status:'NO_OP'});
    expect(await cli.main(['plan'])).toMatchObject({runtimeExecuted:false,runnerPrepared:true,runImplementado:true});expect(spy).not.toHaveBeenCalled();expect(fork).not.toHaveBeenCalled();
  });
  it.each(['run','apply','drop','reset','seed','fixture','scenarios','--enable','--private-pg-local-worker','exercise'])('modo incompleto/peligroso %s se rechaza sin runtime',mode=>{
    expect(()=>cli.mode([mode])).toThrow();
  });
  it.each(['preflight','create','schema','exercise','verify'] as Phase[])('fase %s tiene modo explicito y aprobacion coincidente',phase=>{
    expect(cli.mode([phase,'--config',path.resolve('config-ficticia.json')])).toBe(phase);expect(()=>validateConfig(config(phase),phase)).not.toThrow();
  });
  it.each(['phase','flag','profile','exclusions','host','database','oid','roles','custody','policy','totp','receipt','extra','scenario','profileFlag','policyFlag'])(
    'config %s insegura falla ANTES de abrir archivos/clientes',async field=>{
      const c=config();
      if(field==='phase')c.authorization.phase='create';if(field==='flag')Object.assign(c.authorization,{executionApproved:false});
      if(field==='profile')c.authorization.profileReference='';if(field==='exclusions')Object.assign(c.authorization,{exclusions:'aceptar-todo'});
      if(field==='host')Object.assign(c.target,{host:'192.168.1.1'});if(field==='database')c.target.database='samproject_expo';
      if(field==='oid')c.target.databaseOid=null;if(field==='roles')c.target.appRole=c.target.ownerRole;
      if(field==='custody')c.paths.approvedDirectory=path.resolve('AdminWeb-SamProject');if(field==='policy')c.policy.approvalReference='';
      if(field==='totp')Object.assign(c.policy.totp,{algoritmo:'default'});if(field==='receipt')delete c.provenance.receipts.schema;
      if(field==='extra')Object.assign(c,{allowRecovery:true});
      if(field==='scenario')Object.assign(c,{scenario:'physical-disconnect'});
      if(field==='profileFlag')Object.assign(c.authorization,{profileApproved:false});
      if(field==='policyFlag')Object.assign(c.policy,{approvedForTrial:false});
      const spy=jest.spyOn(resources,'openDb').mockRejectedValue(Error('NO_DB'));
      await expect(runPhase(process.cwd(),'exercise',c,{creatorPassword:'',ownerPassword:'sintetico',appPassword:'sintetico',verifierPassword:'sintetico'},{} as RuntimeArtifacts)).rejects.toThrow();
      expect(spy).not.toHaveBeenCalled();
    });
  it('template no es config activa ni aprobacion: executionApproved=false y placeholders fallan',()=>{
    const sample=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../harness/pg-local/config.example.json'),'utf8')) as ConfigPgRunner;
    expect(()=>validateConfig(sample,'exercise')).toThrow();
  });
  it('scope no cambia al anadir OID/fase, pero cambia con politica/escenario/DATA/destino',()=>{
    const c=config('create'),s=config('schema');expect(scopeHash(c)).toBe(scopeHash(s));s.policy.totp.algoritmo='sha256';expect(scopeHash(c)).not.toBe(scopeHash(s));
  });
  it('secretos son por fase/pipe; exige vacios los no usados y rechaza campos/semillas extras',()=>{
    const s={creatorPassword:'ficticio',ownerPassword:'',appPassword:'',verifierPassword:''};expect(()=>validateSecrets(s,'create')).not.toThrow();
    expect(()=>validateSecrets(s,'verify')).toThrow();expect(()=>validateSecrets({...s,seed:'NO'} as typeof s,'create')).toThrow();
  });
  it('resources rechaza destino/rol/fase inseguros antes de require(pg)/constructores',async()=>{
    const c=config();Object.assign(c.target,{host:'LAN'});
    await expect(resources.openDb(c,'appRole','ficticio')).rejects.toThrow();expect(()=>resources.makePrisma(c,process.cwd(),'appRole','ficticio')).toThrow();
    await expect(resources.openDb(config('verify'),'creatorRole','ficticio',true)).rejects.toThrow();
  });
  it.each(['system_id','data','host','oid','dbowner'] as const)('identidad %s distinta nunca se acepta por alias/coercion',async field=>{
    const c=config(),f={db:c.target.database,login:c.target.appRole,role:c.target.appRole,host:c.target.host,port:c.target.port,data:c.target.dataDirectory,
      system_id:c.target.systemId,oid:123,dbowner:c.target.ownerRole,recovery:false,fsync:'on',sync:'on',fpw:'on'};Object.assign(f,{[field]:'ajeno'});
    await expect(resources.identity({query:async()=>({rows:[f],rowCount:1})},c,'appRole')).rejects.toThrow();
  });
  it('binding dentro del tx pooled detecta DATA distinto aunque preflight de otra conexion fuera valido',async()=>{
    const c=config(),f={db:c.target.database,login:c.target.appRole,role:c.target.appRole,host:c.target.host,port:c.target.port,data:'DATA_AJENO',
      system_id:c.target.systemId,oid:123,dbowner:c.target.ownerRole,recovery:false,fsync:'on',sync:'on',fpw:'on'};
    let calls=0;const tx={$queryRaw:async<T>()=>{calls++;return [f] as T;}};
    await expect(resources.identityTx(tx,c,'appRole')).rejects.toThrow();f.data=c.target.dataDirectory;
    await expect(resources.identityTx(tx,c,'appRole')).resolves.toBeUndefined();expect(calls).toBe(2);
  });
  it('fixture real sobre TX DOBLE con identidad incorrecta aborta antes de primer create, sin fallback',async()=>{
    const c=config(),create=jest.fn(),m=newMaterial('FICTICIO');
    const tx={$queryRaw:async()=>[{db:'samproject_expo'}],operadorGlobal:{create}};
    const owner={$transaction:async(work:(tx:unknown)=>Promise<unknown>)=>work(tx)} as unknown as ReturnType<typeof resources.makePrisma>;
    try{await expect(provisionFixture(c,m,owner)).rejects.toThrow();expect(create).not.toHaveBeenCalled();}finally{wipeMaterial(m);}
  });
});

describe('Diario/crypto/IPC offline: sin secretos en evidencia o control',()=>{
  it('JSONL se parsea linea por linea y no acepta linea parcial; formatter allowlist no copia secretos',()=>{
    const c=config(),r=record(c,'exercise','STEP',{step:'ficticio',seed:'SECRETO_SINTETICO'} as {step:string});
    const text=JSON.stringify(r)+'\n';expect(text).not.toContain('SECRETO_SINTETICO');expect(parseJsonl(text+text)).toHaveLength(2);
    expect(()=>parseJsonl(text.trim())).toThrow();expect(()=>record(c,'exercise','PASS',{after:{...empty(),password:'SINTETICO'} as unknown as Snapshot})).toThrow();
  });
  it.each([
    ['sha1','12345678901234567890','94287082'],['sha256','12345678901234567890123456789012','46119246'],
    ['sha512','1234567890123456789012345678901234567890123456789012345678901234','90693936'],
  ] as const)('generador independiente fixture RFC6238 %s, vector publico, NO key real', (alg,seed,expected)=>{
    expect(fixtureCode(Buffer.from(seed),1,alg,8)).toBe(expected);
  });
  it('material RAM separado; IPC solo init privado permite secretos, eventos/reportes jamas',()=>{
    const m=newMaterial('password-FICTICIO');validateInit({kind:'INIT',mode:'actor',config:config(),material:m});
    expect(()=>validateWorkerEvent({kind:'DONE',result:'CHAIN_PASS',token:'NO'} as unknown as WorkerEvent)).toThrow();
    expect(()=>validateInit({kind:'INIT',mode:'probe',config:config(),appPassword:'ficticio',seed:m.seed} as Init)).toThrow();
    wipeMaterial(m);expect(Object.values(m).every(v=>v==='')).toBe(true);
  });
  it('env hijos no hereda PG/DATABASE/NODE_OPTIONS; shutdown solo handle propio (DOBLE, no proceso real)',async()=>{
    process.env.PGPASSWORD='FICTICIO';process.env.NODE_OPTIONS='--inspect';expect(safeEnv()).not.toHaveProperty('PGPASSWORD');expect(safeEnv()).not.toHaveProperty('NODE_OPTIONS');
    delete process.env.PGPASSWORD;delete process.env.NODE_OPTIONS;
    const child=new EventEmitter() as ChildProcess;Object.assign(child,{pid:123456,connected:true,stdout:new EventEmitter(),stderr:new EventEmitter(),send:jest.fn()});
    child.kill=jest.fn(()=>{child.emit('exit',null,'SIGKILL');return true;});
    const w=ownedWorker(child,{kind:'INIT',mode:'probe',config:config(),appPassword:'ficticio'});
    child.emit('message',{kind:'READY'});await w.terminateOwn();expect(child.kill).toHaveBeenCalledWith('SIGKILL');expect(w.pid).toBe(123456);
  });
  it('texto de hijo se descarta y corta solo ese hijo; no lo imprime',async()=>{
    const child=new EventEmitter() as ChildProcess;Object.assign(child,{pid:789,connected:true,stdout:new EventEmitter(),stderr:new EventEmitter(),send:jest.fn()});
    child.kill=jest.fn(()=>true);const w=ownedWorker(child,{kind:'INIT',mode:'probe',config:config(),appPassword:'ficticio'});
    child.stdout!.emit('data',Buffer.from('SINTETICO_SECRETO_NO_LOG'));await expect(w.next()).rejects.toThrow();expect(child.kill).toHaveBeenCalledTimes(1);
  });
  it('perdida de IPC padre para solo el worker propio, una vez; sin exit/proceso real en test',()=>{
    const channel=new EventEmitter(),stopSelf=jest.fn();bindParentLoss(channel,stopSelf);channel.emit('disconnect');channel.emit('disconnect');expect(stopSelf).toHaveBeenCalledTimes(1);
  });
});

describe('CHECK/catalogo exactos sobre DOBLES, NO PostgreSQL',()=>{
  it('parser Boolean/default estricto y dependencias PG-local→AUTH sin declaraciones duplicadas',()=>{
    const parser:{inspect(fragment:string,sql:string,enums:Record<string,string[]>):Inventory}=createRequire(__filename)('../../scripts/global-pg-local-plan.cjs');
    const fragment=fs.readFileSync('prisma/ensayo-pg-local.prisma','utf8'),sql=fs.readFileSync('docs/borradores/PG_LOCAL_BARRERA_v1.NO_EJECUTAR.sql','utf8');
    const auth=fs.readFileSync('docs/borradores/B1_B_AUTH_PRIVADA.NO_EJECUTAR.sql','utf8');
    const enums={DominioUsoAeadGlobal:['PREAUTH','DESAFIO_MFA','SESION','TOTP']};
    expect(parser.inspect(fragment,sql,enums).tables.intentos_ensayo_pg_local!.columns.cierreDiario).toEqual({type:'BOOLEAN',notNull:true,default:'false'});
    for(const replacement of ['Boolean @default(true)','Boolean','String @default(false)','Boolean @default(now())','Decimal @default(false)','Boolean @ignore'])
      expect(()=>parser.inspect(fragment.replace('Boolean @default(false)',replacement),sql,enums)).toThrow();
    for(const replacement of ['BOOLEAN NOT NULL DEFAULT true','BOOLEAN NOT NULL','TEXT NOT NULL DEFAULT false','BOOLEAN NOT NULL DEFAULT arbitrary()'])
      expect(()=>parser.inspect(fragment,sql.replace('BOOLEAN NOT NULL DEFAULT false',replacement),enums)).toThrow();
    expect(()=>parser.inspect(fragment,sql.replace('COMMIT;','SELECT 1; COMMIT;'),enums)).toThrow();
    expect((sql+auth).match(/CREATE TYPE "DominioUsoAeadGlobal"/g)).toHaveLength(1);
    for(const name of ['cierreDiario','aeadRaizPosicion','aeadDominio','aeadCantidad','aeadDesde','aeadHasta']) {
      expect(sql).toContain(`"${name}"`);expect(auth).not.toContain(`ADD COLUMN "${name}"`);
    }
    expect(auth).toContain('ADD CONSTRAINT "intento_reserva_aead"');
  });
  it('conserva precedencia/grupos; unquoted/casts/ANY PG18 equivalen a SQL revisado',()=>{
    expect(checkAst('CHECK ((id = 1) AND (secuencia >= 0))')).toBe(checkAst('"id"=1 AND "secuencia">=0'));
    expect(checkAst(`CHECK (estado = ANY (ARRAY['INCIERTA'::"EstadoIntentoPgLocal",'FALLIDA_CONOCIDA'::"EstadoIntentoPgLocal"]))`))
      .toBe(checkAst(`"estado" IN ('INCIERTA','FALLIDA_CONOCIDA')`));
    expect(checkAst(`estado = ANY ('{INCIERTA,FALLIDA_CONOCIDA}'::"EstadoIntentoPgLocal"[])`)).toBe(checkAst(`"estado" IN ('INCIERTA','FALLIDA_CONOCIDA')`));
    expect(checkAst('id=1 AND (secuencia=2 OR secuencia=3)')).not.toBe(checkAst('(id=1 AND secuencia=2) OR secuencia=3'));
    expect(()=>checkAst('arbitrary_function(id)')).toThrow();
  });
  function catalogDb(inv:Inventory):{db:Db;mutate:(kind:string)=>void} {
    let mutation='';return {mutate:k=>{mutation=k;},db:{query:async(sql)=>{
      let rows:Record<string,unknown>[];
      if(sql.includes('a.attnotnull')) rows=Object.entries(inv.tables).flatMap(([tabla,t])=>Object.entries(t.columns).map(([columna,c])=>({tabla,columna,tipo:c.type,required:c.notNull,defecto:c.default??null})));
      else if(sql.includes('e.enumlabel'))rows=Object.entries(inv.enums).flatMap(([typname,values])=>values.map(enumlabel=>({typname,enumlabel})));
      else if(sql.includes('i.indisunique'))rows=[...Object.entries(inv.tables).map(([tabla,t])=>({nombre:t.pkName,tabla,unico:true,primaria:true,valida:true,parcial:false,expresion:false,campos:t.pk})),
        ...inv.indexes.map(e=>({nombre:e.name,tabla:e.table,unico:e.unique,primaria:false,valida:true,parcial:false,expresion:false,campos:e.fields}))];
      else rows=[...inv.fks.map(e=>({nombre:e.name,tabla:e.table,destino:e.foreignTable,contype:'f',convalidated:true,condeferrable:false,confdeltype:'r',confupdtype:'r',campos:e.fields,referencias:e.foreignFields})),
        ...Object.entries(inv.checks??{}).map(([nombre,definicion])=>({nombre,tabla:nombre.startsWith('gate_')?'gate_ensayo_pg_local':'intentos_ensayo_pg_local',contype:'c',convalidated:true,condeferrable:false,definicion:`CHECK (${definicion})`}))];
      if(mutation==='column'&&sql.includes('a.attnotnull'))rows[0]!.required=false;
      if(mutation==='default'&&sql.includes('a.attnotnull'))rows.find(r=>r.columna==='cierreDiario')!.defecto='true';
      if(mutation==='index'&&sql.includes('i.indisunique'))rows[0]!.parcial=true;
      if(mutation==='FK'&&sql.includes('con.contype'))rows[0]!.confdeltype='c';
      if(mutation==='CHECK'&&sql.includes('con.contype'))rows.find(r=>r.contype==='c')!.definicion='CHECK (id=2)';
      if(mutation==='enum'&&sql.includes('e.enumlabel'))rows.pop();
      return {rows,rowCount:rows.length};
    }}};
  }
  it('compara las nueve tablas de artifacts sin SQL real',async()=>{const a=cli.artifacts(),d=catalogDb(a.inventory);await verifyCatalog(d.db,a.inventory);});
  it.each(['column','default','index','FK','CHECK','enum'])('mutacion %s no hace PASS',async kind=>{const a=cli.artifacts(),d=catalogDb(a.inventory);d.mutate(kind);await expect(verifyCatalog(d.db,a.inventory)).rejects.toThrow();});
});

describe('FaultController real sobre transacciones DOBLES: no retry/entrega ambigua',()=>{
  const trabajo = (db: PgLocalDoble) => async (tx: TransaccionSeguridadGlobal) => {
    await tx.auditoria.anexar({actor:{preauthReferenciaNoReversible:'actor_doble'},operacion:'PREAUTH',capacidad:null,
      ocurridoEn:db.seguridad.reloj,ambito:{categoria:'AUTENTICACION',referenciaOpaca:null},resultado:'ACEPTADO',codigo:200,requestId:'request_doble',actoCli:null}); return 123;
  };
  it.each(['ack-t1','ack-t2','ack-t3'] as const)('%s suprime SOLO despues de promise confirmada; no es red fisica',async mode=>{
    const db=new PgLocalDoble(),hook=jest.fn(async()=>{}),f=new FaultController(db,hook);f.arm(mode);
    const unidad = new NucleoProtocoloPgLocal(f.client, new RelojBdGlobal(), aprobacionPgDoble());
    await unidad.conocida(async()=>123); // T0 no desplaza el fault de la intención.
    const target=Number(mode.at(-1));
    await expect(unidad.ejecutar(trabajo(db))).rejects.toMatchObject({codigo:503});expect(db.calls).toBe(target+1);
    expect(hook).toHaveBeenCalledWith(`known-t${target}`);
    await expect(unidad.ejecutar(trabajo(db))).rejects.toMatchObject({codigo:503});expect(db.calls).toBe(target+1);
  });
  it('rollback T2 entra una vez y arroja dentro del callback; hook anterior al COMMIT',async()=>{
    const db=new PgLocalDoble(),hook=jest.fn(async()=>{}),f=new FaultController(db,hook);f.arm('rollback-t2');
    const unidad = new NucleoProtocoloPgLocal(f.client, new RelojBdGlobal(), aprobacionPgDoble());
    await expect(unidad.ejecutar(trabajo(db))).rejects.toMatchObject({codigo:503});expect(db.calls).toBe(2);expect(hook).toHaveBeenCalledWith('rollback-t2');
    expect(db.estado.intentos[0]?.estado).toBe('PREPARADA');expect(db.estado.eventos).toHaveLength(0);
  });
});

describe('Flujo escenarios con workers DOBLES; nunca fork/socket/proceso real',()=>{
  it.each(SCENARIOS)('%s orden finito/terminal/denial-probe sin resembrar ni reejecutar',async scenario=>{
    const c=config();c.scenario=scenario;let current=empty(),before:Snapshot|undefined,kill=0,probes=0,fixtureCount=0;
    const notes:string[]=[];const finals=()=>scenario==='success'||scenario==='two-processes'?completed():afterFault(c,before!);
    const p={snapshot:async()=>({...current}),fixture:async()=>{fixtureCount++;current={...empty(),users:2,spaces:2,operators:1,projects:4,memberships:2};},
      revokeAuditInsert:jest.fn(async()=>{}),note:async(s:string)=>{notes.push(s);},
      spawn:(init:Init):OwnedWorker=>{
        if(init.mode==='probe'){probes++;return {pid:100+probes,next:async()=>({kind:'DONE',result:'PROBE_DENIED'}),send:async()=>{},terminateOwn:async()=>{throw Error('NOT_ACTOR');},close:async()=>{}};}
        const events:WorkerEvent[]=[];
        if(scenario==='two-processes')events.push({kind:'CHECKPOINT',point:'parallel-t1'});
        if(scenario!=='success'&&scenario!=='two-processes') {
          events.push({kind:'CHECKPOINT',point:'terminal-ready'});
          const point=scenario==='audit-denied'?'audit-ready':scenario==='rollback-t2'?'rollback-t2':scenario.endsWith('t1')?'known-t1':scenario.endsWith('t2')?'known-t2':'known-t3';
          events.push({kind:'CHECKPOINT',point});
        }
        events.push({kind:'DONE',result:scenario==='success'||scenario==='two-processes'?'CHAIN_PASS':'TERMINAL_503'});
        return {pid:1,next:async()=>{
          const e=events.shift()!;
          if(e.kind==='CHECKPOINT'&&e.point==='parallel-t1')current={...current,provisions:1,maxWatermark:999,gates:1,intents:2,sealed:1,prepared:1,active:1};
          if(e.kind==='CHECKPOINT'&&e.point==='terminal-ready'){current={...completed(),starts:2};before={...current};}
          if(e.kind==='DONE')current=finals();return e;
        },send:async()=>{},terminateOwn:async()=>{kill++;current=finals();},close:async()=>{}};
      }};
    const result=await exerciseFlow(c,newMaterial('FICTICIO'),p);
    expect(fixtureCount).toBe(1);expect(probes).toBe(scenario==='two-processes'?2:1);expect(kill).toBe(scenario.startsWith('kill-')?1:0);
    expect(()=>assertOutcome(c,before,result.after)).not.toThrow();
    expect(p.revokeAuditInsert).toHaveBeenCalledTimes(scenario==='audit-denied'?1:0);
    if(scenario.startsWith('ack-'))expect(notes).toContain('controlled-ack-suppression-not-network-cut');
  });
  it('si fixture queda incierto no inicia worker, escenario, unlock ni otra fixture',async()=>{
    const spawn=jest.fn(),fixture=jest.fn(async()=>{throw Error('COMMIT_UNKNOWN');});
    await expect(exerciseFlow(config(),newMaterial('FICTICIO'),{snapshot:async()=>empty(),fixture,spawn,revokeAuditInsert:async()=>{},note:async()=>{}})).rejects.toThrow();
    expect(fixture).toHaveBeenCalledTimes(1);expect(spawn).not.toHaveBeenCalled();
  });
});

describe('Dispatcher por fase con FS/DB DOBLES; no SQL real',()=>{
  function rig(phase:Phase) {
    const c=config(phase),artifacts:RuntimeArtifacts={buildSha256:c.provenance.buildSha256,globalV2Sha256:c.provenance.globalV2Sha256,deltaSha256:c.provenance.deltaSha256,inventory:{tables:{},enums:{},indexes:[],fks:[]},
      sql:Array.from({length:13},(_,i)=>({name:`prefix-${i}`,sha256:'e'.repeat(64),text:`SQL_DOBLE_${i}`}))};
    const rows:unknown[]=[];jest.spyOn(evidence,'localPath').mockResolvedValue(undefined);
    jest.spyOn(evidence,'prior').mockImplementation(async(_c,p)=>({...record(c,p,'PASS'),databaseOid:123}));
    jest.spyOn(evidence,'openEvidence').mockResolvedValue({append:async r=>{rows.push(r);},close:async()=>{}});
    const query=jest.fn(async(sql:string)=>({rows:sql.includes('count(*)')?[{n:0}]:[],rowCount:sql.startsWith('SELECT oid')?0:1}));
    const db={query,end:jest.fn(async()=>{})};const open=jest.spyOn(resources,'openDb').mockResolvedValue(db);
    jest.spyOn(resources,'verifyRoles').mockResolvedValue(undefined);jest.spyOn(resources,'identity').mockResolvedValue(undefined);jest.spyOn(catalog,'verifyCatalog').mockResolvedValue(undefined);
    const s={creatorPassword:['preflight','create'].includes(phase)?'FICTICIO':'',ownerPassword:['schema','exercise'].includes(phase)?'FICTICIO':'',appPassword:phase==='exercise'?'FICTICIO':'',verifierPassword:['exercise','verify'].includes(phase)?'FICTICIO':''};
    return {c,artifacts,rows,query,db,open,s};
  }
  it.each(['preflight','create','schema','exercise','verify'] as Phase[])('%s bloqueada antes de FS/SQL/Prisma/worker: aprobacion de formato no habilita B1',async phase=>{
    const r=rig(phase),prisma=jest.spyOn(resources,'makePrisma'),run=jest.spyOn(flow,'exerciseFlow'),fork=jest.spyOn(childProcess,'fork');
    await expect(runPhase(process.cwd(),phase,r.c,r.s,r.artifacts)).rejects.toMatchObject({name:'ErrorSeguridadGlobal',codigo:503,message:'Seguridad no verificable'});
    expect(r.open).not.toHaveBeenCalled();expect(r.query).not.toHaveBeenCalled();expect(prisma).not.toHaveBeenCalled();expect(run).not.toHaveBeenCalled();expect(fork).not.toHaveBeenCalled();
    expect(evidence.localPath).not.toHaveBeenCalled();expect(evidence.prior).not.toHaveBeenCalled();expect(evidence.openEvidence).not.toHaveBeenCalled();expect(r.rows).toEqual([]);expect(r.db.end).not.toHaveBeenCalled();
  });
});
