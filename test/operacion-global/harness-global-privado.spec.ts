import { parsearJsonlGlobal, validarConfigEnsayoGlobal, type ConfigEnsayoGlobal } from '../../harness/operacion-global/ejecutar';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const root=path.resolve(__dirname,'../..');
/** Config PUBLICO inerte. Ninguna base/rol/directorio/autoridad se crea o acredita. */
function config():ConfigEnsayoGlobal {
  const nonce='a'.repeat(32);
  return {version:1,approvalId:'public-test-not-approval',nonce,target:{host:'127.0.0.1',port:1,database:`samproject_g0_${nonce}`,appRole:'fixture_app',ownerRole:'fixture_owner',databaseOid:1,systemId:'1',dataDirectory:path.resolve('inert-data')},
    custody:{approvalId:'public-test-not-approval',ancestorWriterSids:['S-1-5-21-1-2-3-1000'],gateDirectory:path.resolve(`inert/gate-${nonce}`),evidenceDirectory:path.resolve(`inert/evidence-${nonce}`)},
    provenance:{receiptPath:path.resolve(`inert-${nonce}/receipt.jsonl`),sha256:'0'.repeat(64),globalSqlSha256:'0'.repeat(64),buildSha256:'0'.repeat(64)},phases:['seed','run','verify','terminal-failure'],
    policy:{approvalId:'public-test-policy-not-approval',origin:'https://fixture.invalid',csrfMax:128,inputMax:8192,bootstrapOrigin:10,bootstrapContext:5,bootstrapPeriodMs:300000,
      failureAggregation:'COMPARTIDA',challengeAttempt:'SOLO_FALLO',window:'MOVIL_EXCLUYE_BORDE',delaysMs:[1000,2000,4000,8000,16000],collision:'MAYOR_ESTRICTAMENTE_MAYOR_QUE_MARCA',totp:{algoritmo:'sha1',t0:0}},
    terminalFailure:'audit-insert-denied',acknowledge:'SYNTHETIC_NEW_DB_ONLY_NO_HTTP_NO_RESUME'};
}
describe('harness preparacion offline: sin PG, claves de ejecucion ni provisioning',()=>{
  test('config explicito valida solo formato, no acredita autorizacion/privilegios',()=>{expect(()=>validarConfigEnsayoGlobal(config())).not.toThrow();});
  test.each(['samproject_expo','samproject_restore','samproject_g0_old','postgres','samproject'])('rechaza destino existente/protegido %s',database=>{
    const c=config();c.target.database=database;expect(()=>validarConfigEnsayoGlobal(c)).toThrow();
  });
  test.each(['nonce','approval','host','role','phases','ack','totp','custody','policy'])('falla cerrado %s',field=>{
    const c=config();
    if(field==='nonce')c.nonce='bad'; if(field==='approval')c.approvalId='';if(field==='host')c.target.host='0.0.0.0' as '127.0.0.1';
    if(field==='role')c.target.appRole=c.target.ownerRole;if(field==='phases')c.phases=[] as unknown as ConfigEnsayoGlobal['phases'];
    if(field==='ack')c.acknowledge='' as ConfigEnsayoGlobal['acknowledge'];if(field==='totp')c.policy.totp=undefined!;
    if(field==='custody')c.custody.approvalId='';if(field==='policy')c.policy.approvalId='';
    expect(()=>validarConfigEnsayoGlobal(c)).toThrow();
  });
  test('JSONL se interpreta linea por linea, no JSON unico',()=>{
    expect(parsearJsonlGlobal('{"phase":"a"}\n{"phase":"b"}\n')).toEqual([{phase:'a'},{phase:'b'}]);
    expect(()=>parsearJsonlGlobal('{"phase":"a"}')).toThrow();
    expect(()=>parsearJsonlGlobal('[]\n')).toThrow();expect(()=>parsearJsonlGlobal('{\n')).toThrow();
  });
  test('CLI default no-op, no conexion ni build por import',()=>{
    const r=spawnSync(process.execPath,['scripts/global-private-e2e.cjs'],{cwd:root,encoding:'utf8',timeout:10000});
    expect(r.status).toBe(0);expect(JSON.parse(r.stdout).status).toBe('NO_OP');
  });
  test('CLI plan solo parsing/hash offline contra manifiesto prefijo11',()=>{
    const r=spawnSync(process.execPath,['scripts/global-private-e2e.cjs','plan'],{cwd:root,encoding:'utf8',timeout:10000});
    expect(r.status).toBe(0);const p=JSON.parse(r.stdout);expect(p).toEqual({status:'OFFLINE_PLAN_BLOCKED_B1',runtimeExecuted:false,runImplementado:false,blockers:['AUTH_B1_SCHEMA_CLIENT_INCOMPATIBLE']});
  });
  test.each(['create','schema','seed','run','verify','exercise'])('fase inexistente o incompleta %s no conecta',phase=>{
    const r=spawnSync(process.execPath,['scripts/global-private-e2e.cjs',phase],{cwd:root,encoding:'utf8',timeout:10000});
    expect(r.status).toBe(1);expect(JSON.parse(r.stderr).status).toBe('STOP_PRIVATE_E2E');expect(r.stderr).not.toMatch(/password|postgresql:\/\//);
  });
});
