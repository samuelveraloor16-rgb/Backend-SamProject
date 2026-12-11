'use strict';
// QA de conteo RF07: solo lecturas/locks y login de dos QA existentes DPAPI.
// Usa fixtures de propósito conocidas sin alterar membresías, filas ni esquema.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client'),{PrismaPg}=require('@prisma/adapter-pg'),{Client}=require('pg');
const {conectar,verificarConexionAplicacion}=require('./asistente-local-sandbox.cjs');
const root=path.resolve(__dirname,'..'),out=path.join(root,'.artifacts/rf07-total-administradores'),priv=path.join(root,'.artifacts/qa-invitaciones-protegida');
const {ip}=require(path.join(root,'.expo-go-sandbox-b679e217/mvp-private-policy.cjs'));
let db,prisma,phase='GUARD',requests=0;
async function req(actor,route,body){requests++;const r=await fetch(`http://${ip}:3007/api/v1${route}`,{method:body?'POST':'GET',headers:{'content-type':'application/json',...(actor?.token?{authorization:'Bearer '+actor.token}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});return {status:r.status,data:await r.json().catch(()=>null)};}
async function login(who){const script=who==='A'?'.artifacts/qa-fase4-protegida/custodia.ps1':'scripts/qa-invitaciones-custodia.ps1';const run=action=>cp.spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-File',path.join(root,script),'-Action',action],{encoding:'utf8',timeout:20000});assert.equal(run('Check').stdout,'PASS');const r=run('Open');assert.equal(r.status,0);const s=JSON.parse(r.stdout);assert.equal(s.synthetic,true);assert.ok(s.email.endsWith('@example.invalid'));const a=await req(null,'/auth/login',{email:s.email,contrasena:s.contrasena});assert.equal(a.status,200);return {id:a.data.usuario.id,token:a.data.accessToken};}
async function main(){
  const mode=process.argv[2];assert.ok(['sql','http'].includes(mode));db=(await conectar()).client;await db.query('BEGIN READ ONLY');
  const approved=JSON.parse(fs.readFileSync(path.join(priv,'fixture.private.json'))),two=JSON.parse(fs.readFileSync(path.join(priv,'rol-propio-http.private.json')));assert.equal(approved.synthetic,true);assert.equal(two.synthetic,true);assert.equal(two.pass,true);
  const [A,B]=[approved.actors.A,approved.actors.B];const members=(await db.query('SELECT "usuarioId",rol FROM membresias WHERE "espacioId"=$1',[two.space])).rows;assert.equal(members.length,2);assert.ok([A,B].every(id=>members.some(m=>m.usuarioId===id&&m.rol==='ADMINISTRADOR')));
  const personal=(await db.query('SELECT e.id FROM espacios_de_trabajo e JOIN membresias m ON m."espacioId"=e.id WHERE e."esPersonal" AND m."usuarioId"=$1 ORDER BY e.id LIMIT 1',[A])).rows[0].id;
  assert.equal((await db.query('SELECT count(*)::int n FROM membresias WHERE "espacioId"=$1 AND "usuarioId"=$2',[personal,B])).rows[0].n,0);
  const ordinary=(await db.query('SELECT rol FROM membresias WHERE "espacioId"=$1 AND "usuarioId"=$2',[approved.aceptacion,B])).rows[0];assert.equal(ordinary.rol,'MIEMBRO');
  const counts=async space=>(await db.query('SELECT count(*)::int total,count(*) FILTER(WHERE rol=\'ADMINISTRADOR\')::int "totalAdministradores" FROM membresias WHERE "espacioId"=$1',[space])).rows[0];
  const scope=[two.space,approved.aceptacion,personal];const fingerprint=async()=> (await db.query(`SELECT md5(coalesce(string_agg(row_to_json(m)::text,',' ORDER BY m.id),'')) h FROM membresias m WHERE "espacioId"=ANY($1::text[])`,[scope])).rows[0].h;const before=await fingerprint();
  const results=[];async function check(name,fn){phase=name;await fn();results.push(name);}
  if(mode==='sql'){
    const cred=JSON.parse(fs.readFileSync(path.join(root,'.expo-go-sandbox-b679e217/private/app-credentials.json')));const c=new Client(cred);await c.connect();try{await verificarConexionAplicacion(c);assert.equal((await c.query('SELECT rolsuper FROM pg_roles WHERE rolname=current_user')).rows[0].rolsuper,false);}finally{await c.end();}
    prisma=new PrismaClient({adapter:new PrismaPg(cred),log:[]});const {PrismaEspacioRepository}=require(path.join(root,'.artifacts/rf07-admin-count-build/src/infraestructura/repositorios/prisma-espacio.repository.js'));const repo=new PrismaEspacioRepository(prisma);
    await check('DOS_ADMINS_PAGINAS1_2_Y_VACIA_COUNT2',async()=>{for(const page of [1,2,3]){const r=await repo.listarMiembros(two.space,A,page,1);assert.equal(r.datos.length,page===3?0:1);assert.deepEqual({total:r.total,totalAdministradores:r.totalAdministradores},await counts(two.space));assert.equal(r.totalAdministradores,2);assert.ok(Number.isInteger(r.totalAdministradores));}});
    await check('MIEMBRO_RECIBE_CONTEO_DEL_ESPACIO_NO_GLOBAL',async()=>{const r=await repo.listarMiembros(approved.aceptacion,B,1,1);assert.equal(r.totalAdministradores,1);assert.deepEqual({total:r.total,totalAdministradores:r.totalAdministradores},await counts(approved.aceptacion));});
    await check('AJENO404_SIN_CONTEO',async()=>{await assert.rejects(()=>repo.listarMiembros(personal,B,1,1),e=>e.getStatus()===404);});
  }else{
    const [a,b]=await Promise.all([login('A'),login('B')]);assert.equal(a.id,A);assert.equal(b.id,B);
    await check('HTTP_DOS_ADMINS_PAGINAS1_2_VACIA_COUNT2',async()=>{for(const actor of [a,b])for(const page of [1,2,3]){const r=await req(actor,`/espacios/${two.space}/miembros?page=${page}&pageSize=1`);assert.equal(r.status,200);assert.equal(r.data.datos.length,page===3?0:1);assert.equal(r.data.meta.totalAdministradores,2);assert.equal(r.data.meta.total,2);assert.ok(Number.isInteger(r.data.meta.totalAdministradores));}});
    await check('HTTP_MIEMBRO_COUNT1_SOLO_SU_ESPACIO',async()=>{const r=await req(b,`/espacios/${approved.aceptacion}/miembros?pageSize=1`);assert.equal(r.status,200);assert.equal(r.data.meta.totalAdministradores,1);assert.equal(r.data.meta.total,(await counts(approved.aceptacion)).total);});
    await check('HTTP_AJENO404_GUEST401_SIN_METADATOS',async()=>{const r=await req(b,`/espacios/${personal}/miembros?pageSize=1`);assert.equal(r.status,404);assert.equal(r.data.meta,undefined);assert.equal((await req(null,`/espacios/${two.space}/miembros`)).status,401);});
  }
  assert.equal(await fingerprint(),before);await db.query('ROLLBACK');const report={pass:true,mode,checks:results.length,results,httpRequests:requests,adminCountWithPageSizeOne:2,emptyPageAdminCount:2,ordinaryMemberAdminCount:1,outsiderDenied:404,existingMembershipsUnchanged:true,businessDML:0,DDL:0,deletedRows:0,newAccounts:0,assistantCalls:0};fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,mode+'.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}
main().catch(e=>{console.error(JSON.stringify({pass:false,phase,type:e.constructor?.name,actualNumber:typeof e.actual==='number'?e.actual:undefined,expectedNumber:typeof e.expected==='number'?e.expected:undefined,sourceLine:Number(e.stack?.match(/rf07-total-administradores-qa\.cjs:(\d+)/)?.[1])||undefined,detailsWithheld:true}));process.exitCode=1;}).finally(async()=>{if(db)await db.query('ROLLBACK').catch(()=>{});await Promise.allSettled([prisma?.$disconnect(),db?.end()]);});
