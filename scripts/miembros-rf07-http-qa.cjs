'use strict';
// Dos actores QA existentes DPAPI. Solo espacio RF07 nuevo y exclusivo;
// nunca modifica los espacios de invitaciones aprobadas, usuarios, tareas o IA.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),privateFile=path.join(root,'.artifacts/qa-invitaciones-protegida/miembros-http.private.json');
const {conectar}=require('./asistente-local-sandbox.cjs'),{ip}=require(path.join(root,'.expo-go-sandbox-b679e217/mvp-private-policy.cjs'));
let db,phase='GUARD',requests=0;
async function req(actor,method,route,body){requests++;const r=await fetch(`http://${ip}:3007/api/v1${route}`,{method,headers:{'content-type':'application/json',...(actor?.token?{authorization:'Bearer '+actor.token}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});return {status:r.status,data:await r.json().catch(()=>null),cache:r.headers.get('cache-control')};}
async function actor(which){const script=which==='A'?'.artifacts/qa-fase4-protegida/custodia.ps1':'scripts/qa-invitaciones-custodia.ps1';const run=action=>cp.spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-File',path.join(root,script),'-Action',action],{encoding:'utf8',timeout:20000});assert.equal(run('Check').stdout,'PASS');const r=run('Open');assert.equal(r.status,0);const s=JSON.parse(r.stdout);assert.equal(s.synthetic,true);assert.ok(s.email.endsWith('@example.invalid'));const auth=await req(null,'POST','/auth/login',{email:s.email,contrasena:s.contrasena});assert.equal(auth.status,200);return {id:auth.data.usuario.id,email:s.email,token:auth.data.accessToken};}
async function snapshot(old){const result={};for(const [t,col,ids]of [['espacios_de_trabajo','id',[old.aceptacion,old.rechazo]],['membresias','espacioId',[old.aceptacion,old.rechazo]],['invitaciones','espacioId',[old.aceptacion,old.rechazo]]])result[t]=(await db.query(`SELECT md5(coalesce(string_agg(row_to_json(t)::text,',' ORDER BY row_to_json(t)::text),'')) h FROM "${t}" t WHERE "${col}"=ANY($1::text[])`,[ids])).rows[0].h;return result;}
async function main(){
  db=(await conectar()).client;const old=JSON.parse(fs.readFileSync(path.join(root,'.artifacts/qa-invitaciones-protegida/fixture.private.json')));assert.equal(old.synthetic,true);
  const [A,B]=await Promise.all([actor('A'),actor('B')]);assert.equal(A.id,old.actors.A);assert.equal(B.id,old.actors.B);
  const m=fs.existsSync(privateFile)?JSON.parse(fs.readFileSync(privateFile)):{synthetic:true,purpose:'RF07_ONLY',completed:[],protectedBefore:await snapshot(old)};assert.equal(m.purpose,'RF07_ONLY');const save=()=>fs.writeFileSync(privateFile,JSON.stringify(m,null,2));save();
  if(!m.space){const r=await req(A,'POST','/espacios',{nombre:'QA RF07 miembros exclusivo'});assert.equal(r.status,201);assert.equal(r.data.miRol,'ADMINISTRADOR');m.space=r.data.id;save();}
  const e=m.space;assert.ok(![old.aceptacion,old.rechazo].includes(e));
  const route=id=>`/espacios/${e}/miembros/${id}`;
  const patch=(actor,id,rol)=>req(actor,'PATCH',route(id),{rol});
  async function check(name,fn){if(m.completed.includes(name))return;phase=name;await fn();m.completed.push(name);save();}
  await check('SIN_JWT401_Y_AJENO404_ANTES_DE_ADMISION',async()=>{
    assert.equal((await req(null,'GET',`/espacios/${e}/miembros`)).status,401);
    for(const method of ['GET','PATCH','DELETE']){const r=await req(B,method,`/espacios/${e}/miembros`+(method==='GET'?'':'/'+A.id),method==='PATCH'?{rol:'MIEMBRO'}:undefined);assert.equal(r.status,404);}
  });
  async function admitir(key){if(!m[key]){const r=await req(A,'POST',`/espacios/${e}/invitaciones`,{email:B.email});assert.equal(r.status,201);m[key]=r.data.id;save();}const r=await req(B,'POST',`/invitaciones/recibidas/${m[key]}/aceptar`);assert.equal(r.status,200);assert.equal(r.data.espacio.miRol,'MIEMBRO');}
  await check('ADMISION_INTERNA_B_MIEMBRO_EN_ESPACIO_EXCLUSIVO',()=>admitir('i1'));
  await check('DIRECTORIO_A_B_NOMBRE_CORREO_ROL_PAGINACION',async()=>{
    for(const actor of [A,B]){const r=await req(actor,'GET',`/espacios/${e}/miembros?pageSize=100`);assert.equal(r.status,200);assert.equal(r.cache,'private, no-store');assert.equal(r.data.meta.total,2);for(const who of [A,B]){const row=r.data.datos.find(x=>x.usuarioId===who.id);assert.ok(row);assert.equal(row.email,who.email);assert.ok(row.nombre);assert.deepEqual(Object.keys(row).sort(),['usuarioId','nombre','email','rol'].sort());}}
    const p1=await req(B,'GET',`/espacios/${e}/miembros?pageSize=1&page=1`),p2=await req(B,'GET',`/espacios/${e}/miembros?pageSize=1&page=2`);assert.equal(p1.data.meta.totalPaginas,2);assert.notEqual(p1.data.datos[0].usuarioId,p2.data.datos[0].usuarioId);
    assert.equal((await req(B,'GET',`/espacios/${e}/miembros?page=0`)).status,400);assert.equal((await req(B,'GET',`/espacios/${e}/miembros?usuarioId=${A.id}`)).status,400);
  });
  await check('MIEMBRO403_ADMIN_TARGET404_DTO400_Y_PERSONAL400',async()=>{
    assert.equal((await patch(B,A.id,'MIEMBRO')).status,403);assert.equal((await req(B,'DELETE',route(A.id))).status,403);assert.equal((await patch(B,'externo-fixture','ADMINISTRADOR')).status,403);
    assert.equal((await patch(A,'externo-fixture','MIEMBRO')).status,404);assert.equal((await req(A,'DELETE',route('externo-fixture'))).status,404);
    assert.equal((await req(A,'PATCH',route(B.id),{rol:'MIEMBRO',actorId:B.id})).status,400);assert.equal((await patch(A,B.id,'GLOBAL')).status,400);
    const personal=(await req(A,'GET','/espacios?pageSize=100')).data.datos.find(x=>x.esPersonal);assert.ok(personal);
    assert.equal((await req(A,'DELETE',`/espacios/${personal.id}/miembros/me`)).status,400);assert.equal((await req(A,'DELETE',`/espacios/${personal.id}/miembros/${A.id}`)).status,400);assert.equal((await req(B,'GET',`/espacios/${personal.id}/miembros`)).status,404);
  });
  await check('ULTIMO_ADMIN_NO_DEGRADAR_QUITAR_SALIR409',async()=>{
    assert.equal((await patch(A,A.id,'MIEMBRO')).status,409);assert.equal((await req(A,'DELETE',route(A.id))).status,409);assert.equal((await req(A,'DELETE',route('me'))).status,409);
  });
  await check('QUITAR_B204_READMISION_NUEVA_INTERNA_SIN_PROMOCION',async()=>{
    assert.equal((await req(A,'DELETE',route(B.id))).status,204);assert.equal((await req(B,'GET',`/espacios/${e}/miembros`)).status,404);await admitir('i2');
  });
  await check('PROMOVER_DEGRADAR_PROMOVER_B_200_REFLEJA_ROL',async()=>{
    for(const rol of ['ADMINISTRADOR','MIEMBRO','ADMINISTRADOR']){const r=await patch(A,B.id,rol);assert.equal(r.status,200);assert.deepEqual(r.data,{usuarioId:B.id,espacioId:e,rol});const d=await req(B,'GET',`/espacios/${e}/miembros`);assert.equal(d.data.datos.find(x=>x.usuarioId===B.id).rol,rol);}
  });
  await check('A_SALE204_B_QUEDA_ADMIN_A_PIERDE_ACCESO',async()=>{
    assert.equal((await req(A,'DELETE',route('me'))).status,204);assert.equal((await req(A,'GET',`/espacios/${e}/miembros`)).status,404);assert.equal((await patch(A,B.id,'MIEMBRO')).status,404);
  });
  await check('B_SOLO_ULTIMO_ADMIN_409_Y_SQL_COUNTS',async()=>{
    assert.equal((await req(B,'DELETE',route('me'))).status,409);assert.equal((await patch(B,B.id,'MIEMBRO')).status,409);assert.equal((await req(B,'DELETE',route(B.id))).status,409);
    const rows=(await db.query('SELECT "usuarioId",rol FROM membresias WHERE "espacioId"=$1',[e])).rows;assert.equal(rows.length,1);assert.equal(rows[0].usuarioId,B.id);assert.equal(rows[0].rol,'ADMINISTRADOR');const d=await req(B,'GET',`/espacios/${e}/miembros`);assert.equal(d.data.meta.total,1);
    assert.equal((await db.query('SELECT count(*)::int n FROM proyecto_miembros pm JOIN proyectos p ON p.id=pm."proyectoId" WHERE p."espacioId"=$1',[e])).rows[0].n,0);assert.equal((await db.query('SELECT count(*)::int n FROM tareas t JOIN proyectos p ON p.id=t."proyectoId" WHERE p."espacioId"=$1',[e])).rows[0].n,0);
  });
  assert.deepEqual(await snapshot(old),m.protectedBefore);m.pass=true;save();
  const report={pass:true,checks:m.completed.length,results:m.completed,authenticatedExistingActors:2,newAccounts:0,httpRequestsThisRun:requests,finalSQLMemberships:1,finalSQLAdmins:1,automaticProjectMemberships:0,fixtureTasks:0,approvedInvitationSpacesUnchanged:true,externalCalls:0,assistantCalls:0,syntheticFixtureRetained:true};const out=path.join(root,'.artifacts/miembros-rf07');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'http-qa.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}
main().catch(e=>{console.error(JSON.stringify({pass:false,phase,type:e.constructor?.name,actualStatus:typeof e.actual==='number'?e.actual:undefined,expectedStatus:typeof e.expected==='number'?e.expected:undefined,sourceLine:Number(e.stack?.match(/miembros-rf07-http-qa\.cjs:(\d+)/)?.[1])||undefined,detailsWithheld:true,noAutomaticRetry:true}));process.exitCode=1;}).finally(async()=>{if(db)await db.end();});
