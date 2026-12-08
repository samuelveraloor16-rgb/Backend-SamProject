'use strict';
// Default NO-OP. Ningun import de PG/Prisma/runner, conexion o .env por defecto.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {spawnSync} = require('node:child_process');
const root=path.resolve(__dirname,'..');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function exigirCompatibilidadB1() { throw Error('STOP_AUTH_B1_PERSISTENCE_INCOMPATIBLE'); }
function artifacts(){
  const a=require('./global-private-sql.cjs').load(root);
  const manifest=fs.readFileSync(path.join(root,'../docs/orquestacion/MANIFIESTO_BD_AISLADA_EXPO_GO.md'),'utf8');
  const prefix=[...manifest.matchAll(/\| (\d+) \| `(\d{14}_[^`]+)` \| `([A-F0-9]{64})` \|/g)].map(m=>({order:Number(m[1]),name:m[2],sha256:m[3].toLowerCase()}));
  if(prefix.length!==11||prefix.some((p,i)=>p.order!==i+1||hash(fs.readFileSync(path.join(root,'prisma/migrations',p.name,'migration.sql')))!==p.sha256))throw Error('Prefix mismatch');
  const source=fs.readFileSync(path.join(root,'harness/operacion-global/ejecutar.ts'));
  return {...a,prefix:prefix.map(({name,sha256})=>({name,sha256})),sourceSha256:hash(source),scriptSha256:hash(fs.readFileSync(__filename))};
}
function privateClientFiles(){
  const dir=path.join(root,'.artifacts/operacion-global-prisma');
  const source=fs.readFileSync(path.join(root,'prisma/schema.prisma'),'utf8');
  const expected=source.replace('generator client {\n  provider = "prisma-client-js"\n}', 'generator client {\n  provider = "prisma-client-js"\n  output = "./client"\n}');
  if(fs.readFileSync(path.join(dir,'schema.prisma'),'utf8')!==expected)throw Error('Private source schema mismatch');
  // Prisma format reordena @@unique/@@index; comparar bloques completos, no solo
  // nombres. Mantener orden de valores ENUM y de columnas dentro de atributos.
  const canonical=s=>[...s.replace(/\/\/[^\n]*/g,'').matchAll(/\b(model|enum|datasource)\s+(\w+)\s*\{([^}]+)\}/g)]
    .map(m=>({kind:m[1],name:m[2],lines:m[3].split('\n').map(x=>x.replace(/\s+/g,'')).filter(Boolean)}))
    .map(m=>({...m,lines:m.kind==='enum'?m.lines:m.lines.sort()})).sort((a,b)=>a.name.localeCompare(b.name));
  if(JSON.stringify(canonical(source))!==JSON.stringify(canonical(fs.readFileSync(path.join(dir,'client/schema.prisma'),'utf8'))))throw Error('Private generated schema mismatch');
  return ['schema.prisma','client/index.js','client/index.d.ts','client/schema.prisma'].map(file=>({file,sha256:hash(fs.readFileSync(path.join(dir,file)))}));
}
async function main(args){
  const phase=args[0];
  if(!phase||phase==='plan'&&args.length===1){console.log(JSON.stringify({status:phase?'OFFLINE_PLAN_BLOCKED_B1':'NO_OP',runtimeExecuted:false,runImplementado:false,
    blockers:['AUTH_B1_SCHEMA_CLIENT_INCOMPATIBLE']}));return;}
  exigirCompatibilidadB1(); // Antes de manifests/secretos/build/PG.
  if(phase==='prepare'&&args.length===1){
    artifacts();
    if(!fs.existsSync(path.join(root,'.artifacts/operacion-global-prisma/client/index.js')))throw Error('Private client missing');
    const env={};for(const k of ['SystemRoot','WINDIR','TEMP','TMP','PATH','PATHEXT','COMSPEC','LOCALAPPDATA','APPDATA','USERPROFILE'])if(process.env[k]!==undefined)env[k]=process.env[k];
    const r=spawnSync(process.execPath,[path.join(root,'node_modules/typescript/bin/tsc'),'--project',path.join(root,'harness/operacion-global/tsconfig.json')],{cwd:root,env,stdio:'inherit'});
    if(r.status!==0||r.error)throw Error('Isolated build failed');
    const a=artifacts();const out=path.join(root,'.artifacts/operacion-global-harness');
    // Todos los JS compilados quedan ligados al hash de sus bytes y fuentes.
    const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);
    const files=walk(out).filter(f=>f.endsWith('.js')).map(f=>({file:path.relative(out,f),sha256:hash(fs.readFileSync(f))}));
    const sourceFiles=walk(path.join(root,'src')).filter(f=>f.endsWith('.ts')).map(f=>({file:path.relative(root,f),sha256:hash(fs.readFileSync(f))}));
    const supportFiles=['scripts/global-private-sql.cjs','scripts/collect-global-private-directory.ps1','harness/operacion-global/tsconfig.json','tsconfig.json','prisma/schema.prisma']
      .map(file=>({file,sha256:hash(fs.readFileSync(path.join(root,file)))}));
    const build=path.join(out,'build-receipt.json');
    fs.writeFileSync(build,JSON.stringify({sourceSha256:a.sourceSha256,scriptSha256:a.scriptSha256,files,sourceFiles,supportFiles,privateClient:privateClientFiles()})+'\n');
    console.log(JSON.stringify({status:'ISOLATED_BUILD_ONLY_NO_DB',buildSha256:hash(fs.readFileSync(build))}));return;
  }
  if(phase!=='exercise'||args.length!==3||args[1]!=='--config'||!path.isAbsolute(args[2]))throw Error('Explicit phase/config required');
  const a=artifacts();const out=path.join(root,'.artifacts/operacion-global-harness');const b=JSON.parse(fs.readFileSync(path.join(out,'build-receipt.json'),'utf8'));
  if(b.sourceSha256!==a.sourceSha256||b.scriptSha256!==a.scriptSha256||!b.files.length||!b.sourceFiles.length||!b.supportFiles.length)throw Error('Stale build');
  if(JSON.stringify(b.privateClient)!==JSON.stringify(privateClientFiles()))throw Error('Stale private client');
  for(const f of b.files){const target=path.resolve(out,f.file);if(!target.startsWith(out+path.sep)||hash(fs.readFileSync(target))!==f.sha256)throw Error('Stale build');}
  for(const f of b.sourceFiles){const target=path.resolve(root,f.file);if(!target.startsWith(root+path.sep)||hash(fs.readFileSync(target))!==f.sha256)throw Error('Stale source');}
  for(const f of b.supportFiles){const target=path.resolve(root,f.file);if(!target.startsWith(root+path.sep)||hash(fs.readFileSync(target))!==f.sha256)throw Error('Stale support');}
  // El config NO contiene passwords ni semillas. stdin solo via launcher privado,
  // nunca terminal interactivo con eco, argv/env/archivo default.
  const info=fs.lstatSync(args[2]);if(!info.isFile()||info.isSymbolicLink()||info.nlink!==1||info.size>65536)throw Error('Config rejected');
  const config=JSON.parse(fs.readFileSync(args[2],'utf8'));
  const runner=require(path.join(out,'harness/operacion-global/ejecutar.js'));
  runner.validarConfigEnsayoGlobal(config);
  if(process.stdin.isTTY)throw Error('Private non-echo input pipe required');
  let input='';for await(const part of process.stdin){input+=part;if(Buffer.byteLength(input)>16384)throw Error('Input too large');}
  const passwords=JSON.parse(input);
  // No key material real hasta permiso/fase explicita. PrismaClient privado SOLO
  // aqui, nunca compartido ni PrismaService/AppModule ni constructor en import.
  const {PrismaClient}=require(path.join(root,'.artifacts/operacion-global-prisma/client'));
  const {PrismaPg}=require('@prisma/adapter-pg');
  const create=(role,password)=>new PrismaClient({adapter:new PrismaPg({host:config.target.host,port:config.target.port,database:config.target.database,user:role,password,
    max:3,connectionTimeoutMillis:5000,statement_timeout:10000,query_timeout:15000,options:'-c search_path=public,pg_catalog -c timezone=UTC'}),log:[]});
  const result=await runner.ejecutarEnsayoGlobal(config,passwords,root,{...a,buildSha256:hash(fs.readFileSync(path.join(out,'build-receipt.json')))},create,args[2]);console.log(JSON.stringify(result));
}
if(require.main===module)main(process.argv.slice(2)).catch(()=>{console.error(JSON.stringify({status:'STOP_PRIVATE_E2E',detail:'Sin reintento; conservar evidencia privada. No se imprimen errores de dependencias.'}));process.exitCode=1;});
module.exports={main,artifacts};
