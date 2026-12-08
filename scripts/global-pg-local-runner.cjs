'use strict';
// NUEVA CLI. Default/plan/build NO importan pg/Prisma ni runner. Ninguna lectura
// de .env, secretos/env, conexion, servicio, ACL/NTFS u otro cliente de app.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname,'..');
const out = path.join(root,'.artifacts/pg-local-runner');
const hash = v => crypto.createHash('sha256').update(v).digest('hex');
const PHASES = ['preflight','create','schema','exercise','verify'];
function exigirCompatibilidadB1() { throw Error('STOP_AUTH_B1_PERSISTENCE_INCOMPATIBLE'); }
function demand(v) { if (!v) throw Error('STOP_PG_LOCAL_RUNNER'); }
function files(dir) { return fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name)).flatMap(e=>e.isDirectory()?files(path.join(dir,e.name)):[path.join(dir,e.name)]); }
function artifacts() {
  const p = require('./global-pg-local-plan.cjs');const plan=p.plan();
  const base=require('./global-private-sql.cjs').load(root);
  const fragment=fs.readFileSync(path.join(root,'prisma/ensayo-pg-local.prisma'),'utf8');
  const delta=fs.readFileSync(path.join(root,'docs/borradores/PG_LOCAL_BARRERA_v1.NO_EJECUTAR.sql'),'utf8');
  const baseEnums={...base.inventory.enums,DominioUsoAeadGlobal:['PREAUTH','DESAFIO_MFA','SESION','TOTP']};
  const extra=p.inspect(fragment,delta,baseEnums);
  const inventory={enums:{...base.inventory.enums,...extra.enums},tables:{...base.inventory.tables,...extra.tables},
    indexes:[...base.inventory.indexes,...extra.indexes],fks:[...base.inventory.fks,...extra.fks],checks:p.checkExpressions()};
  const sql=plan.prefix.map((f,i)=>({name:`prefix-${String(i+1).padStart(2,'0')}`,sha256:f.sha256,text:fs.readFileSync(path.join(root,'prisma/migrations',f.name,'migration.sql'),'utf8')}));
  sql.push({name:'global-v2',sha256:plan.baselineGlobalV2,text:base.sql},{name:'delta-pg-v1',sha256:plan.deltaSha256,text:delta});
  demand(sql.length===13&&sql.every(f=>hash(f.text)===f.sha256));
  return {plan,inventory,sql,globalV2Sha256:plan.baselineGlobalV2,deltaSha256:plan.deltaSha256};
}
function privateClient() {
  const dir=path.join(root,'.artifacts/operacion-global-pg-local-prisma');
  const expected=fs.readFileSync(path.join(root,'prisma/schema.prisma'),'utf8').replace('generator client {\n  provider = "prisma-client-js"\n}',
    'generator client {\n  provider = "prisma-client-js"\n  output = "./client"\n}')+'\n'+fs.readFileSync(path.join(root,'prisma/ensayo-pg-local.prisma'),'utf8');
  demand(fs.readFileSync(path.join(dir,'schema.prisma'),'utf8')===expected);
  const canonical=s=>[...s.replace(/\/\/[^\n]*/g,'').matchAll(/\b(model|enum|datasource)\s+(\w+)\s*\{([^}]+)\}/g)].map(m=>({kind:m[1],name:m[2],lines:m[3].split('\n').map(l=>l.replace(/\s+/g,'')).filter(Boolean)}))
    .map(m=>({...m,lines:m.kind==='enum'?m.lines:m.lines.sort()})).sort((a,b)=>a.name.localeCompare(b.name));
  demand(JSON.stringify(canonical(expected))===JSON.stringify(canonical(fs.readFileSync(path.join(dir,'client/schema.prisma'),'utf8'))));
  const baseDir=path.join(root,'.artifacts/operacion-global-prisma');
  const baseExpected=fs.readFileSync(path.join(root,'prisma/schema.prisma'),'utf8').replace('generator client {\n  provider = "prisma-client-js"\n}',
    'generator client {\n  provider = "prisma-client-js"\n  output = "./client"\n}');
  demand(fs.readFileSync(path.join(baseDir,'schema.prisma'),'utf8')===baseExpected
    &&JSON.stringify(canonical(baseExpected))===JSON.stringify(canonical(fs.readFileSync(path.join(baseDir,'client/schema.prisma'),'utf8'))));
  return [...files(dir),...files(baseDir)].map(f=>({file:path.relative(root,f),sha256:hash(fs.readFileSync(f))}));
}
function sourceFiles() {
  const support=['harness/pg-local/tsconfig.json','tsconfig.json','scripts/global-pg-local-runner.cjs','scripts/global-pg-local-launcher.ps1','scripts/global-pg-local-plan.cjs','scripts/global-private-sql.cjs',
    'scripts/global-private-e2e.cjs','scripts/generate-global-pg-local-client.cjs','prisma/schema.prisma','prisma/ensayo-pg-local.prisma','docs/borradores/G2_4_operacion_global.NO_EJECUTAR.sql',
    'docs/borradores/PG_LOCAL_BARRERA_v1.NO_EJECUTAR.sql','../docs/orquestacion/MANIFIESTO_BD_AISLADA_EXPO_GO.md','package-lock.json'];
  return [...files(path.join(root,'src')).filter(f=>f.endsWith('.ts')),...files(path.join(root,'harness/pg-local')).filter(f=>f.endsWith('.ts')&&!f.endsWith('tsconfig.json')),...support.map(f=>path.join(root,f))]
    .sort().map(f=>({file:path.relative(root,f),sha256:hash(fs.readFileSync(f))}));
}
function safeEnv() {const e={};for(const k of ['SystemRoot','WINDIR','TEMP','TMP','PATH','PATHEXT','COMSPEC','LOCALAPPDATA','APPDATA','USERPROFILE'])if(process.env[k]!==undefined)e[k]=process.env[k];return e;}
function build() {
  exigirCompatibilidadB1();
  artifacts();privateClient();
  // SOLO directorio generado propio. No dist/LAN, ningun servicio ni BD.
  demand(out===path.join(root,'.artifacts','pg-local-runner'));fs.rmSync(out,{recursive:true,force:true});
  const result=spawnSync(process.execPath,[path.join(root,'node_modules/typescript/bin/tsc'),'--project',path.join(root,'harness/pg-local/tsconfig.json')],{cwd:root,env:safeEnv(),stdio:'inherit'});
  demand(result.status===0&&!result.error);
  const manifest={version:1,sources:sourceFiles(),client:privateClient(),outputs:files(out).filter(f=>f.endsWith('.js')).map(f=>({file:path.relative(out,f),sha256:hash(fs.readFileSync(f))}))};
  demand(manifest.outputs.length>0);fs.writeFileSync(path.join(out,'build-receipt.json'),JSON.stringify(manifest)+'\n');
  return {status:'ISOLATED_BUILD_ONLY_NO_DB',buildSha256:hash(fs.readFileSync(path.join(out,'build-receipt.json')))};
}
function verifyBuild() {
  exigirCompatibilidadB1();
  const bytes=fs.readFileSync(path.join(out,'build-receipt.json'));const m=JSON.parse(bytes);
  demand(m.version===1&&JSON.stringify(m.sources)===JSON.stringify(sourceFiles())&&JSON.stringify(m.client)===JSON.stringify(privateClient()));
  demand(Array.isArray(m.outputs)&&m.outputs.length>0);
  for(const f of m.outputs){const p=path.resolve(out,f.file);demand(p.startsWith(out+path.sep)&&hash(fs.readFileSync(p))===f.sha256);}
  return hash(bytes);
}
function mode(args) {
  if(args.length===0)return 'NO_OP';
  if(args.length===1&&['plan','build'].includes(args[0]))return args[0];
  demand(args.length===3&&PHASES.includes(args[0])&&args[1]==='--config'&&path.isAbsolute(args[2]));return args[0];
}
/** Runtime injectable SOLO para pruebas del dispatcher; la CLI no acepta flags
// ni config para mocks. El main real siempre elige modulos/build verificados. */
async function main(args, runtime) {
  const phase=mode(args);
  if(phase==='NO_OP')return {status:'NO_OP',runImplementado:false,runtimeExecuted:false,runnerPrepared:false,
    blockers:['AUTH_B1_SCHEMA_CLIENT_INCOMPATIBLE','AEAD_T1_RESERVATION_MISSING','AUDIT_COVERAGE_SLOTS_MISSING'],phases:['plan']};
  if(phase==='plan')return {status:'OFFLINE_NO_DB',runImplementado:true,runtimeExecuted:false,runnerPrepared:true,
    blockers:['AUTH_B1_SCHEMA_CLIENT_INCOMPATIBLE','AEAD_T1_RESERVATION_MISSING','AUDIT_COVERAGE_SLOTS_MISSING'],phases:['plan']};
  // Antes de manifests, build, config, secretos, fs de evidencia o imports runtime.
  // Ningún hash/catálogo heredado certifica el contrato B1-a actual.
  exigirCompatibilidadB1();
  if(phase==='build')return build();
  const buildSha256=verifyBuild(), a=artifacts();
  const configModule=require(path.join(out,'harness/pg-local/config.js'));
  const evidence=require(path.join(out,'harness/pg-local/evidence.js'));
  await evidence.localPath(args[2],false);
  demand(fs.statSync(args[2]).size<=65536);
  const c=JSON.parse(fs.readFileSync(args[2],'utf8'));configModule.validateConfig(c,phase);
  demand(path.dirname(args[2])===c.paths.approvedDirectory&&c.provenance.buildSha256===buildSha256
    && c.provenance.globalV2Sha256===a.globalV2Sha256&&c.provenance.deltaSha256===a.deltaSha256);
  const input=runtime?.readSecrets?await runtime.readSecrets():await readSecrets();
  configModule.validateSecrets(input,phase);
  const runner=runtime?.runPhase?runtime:require(path.join(out,'harness/pg-local/entry.js'));
  await runner.runPhase(root,phase,c,input,{...a,buildSha256});
  return {status:'PHASE_OBSERVED_RETAIN_DATABASE',phase,receiptSha256:hash(fs.readFileSync(path.join(c.paths.approvedDirectory,`${phase}.jsonl`)))};
}
async function readSecrets() {
  demand(!process.stdin.isTTY);let input='';
  for await(const chunk of process.stdin){input+=chunk;demand(Buffer.byteLength(input)<=16384);}
  const value=JSON.parse(input);return value;
}
if(require.main===module)main(process.argv.slice(2)).then(v=>console.log(JSON.stringify(v))).catch(()=>{
  console.error(JSON.stringify({status:'STOP_PG_LOCAL_RUNNER',detail:'Sin retry ni cleanup; conservar evidencia.'}));process.exitCode=1;
});
module.exports={main,mode,artifacts,build,verifyBuild,safeEnv};
