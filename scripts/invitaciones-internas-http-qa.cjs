'use strict';
// SOLO dos actores sintéticos: A reutilizado y B autorizado para colaboración,
// nunca para eludir cuotas IA. No rutas de asistente/consentimiento ni SMTP.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),out=path.join(root,'.artifacts/invitaciones-internas'),dirA=path.join(root,'.artifacts/qa-fase4-protegida'),dirB=path.join(root,'.artifacts/qa-invitaciones-protegida');
const guard=require('./asistente-local-sandbox.cjs'),{snapshot}=require('./invitaciones-internas-aplicar.cjs'),{ip}=require(path.join(root,'.expo-go-sandbox-b679e217/mvp-private-policy.cjs'));
const base=`http://${ip}:3007/api/v1`;let phase='PREFLIGHT',db;const results=[];let httpCount=0;
const custody=(actor,action,input)=>{const file=actor==='A'?path.join(dirA,'custodia.ps1'):path.join(root,'scripts/qa-invitaciones-custodia.ps1');const r=cp.spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-File',file,'-Action',action],{input,encoding:'utf8',timeout:20000,windowsHide:true});assert.equal(r.status,0);return r.stdout;};
async function req(actor,method,route,body){httpCount++;const r=await fetch(base+route,{method,headers:{'content-type':'application/json',...(actor?.token?{authorization:'Bearer '+actor.token}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(25000)});return{status:r.status,data:await r.json().catch(()=>null)};}
async function login(secret){assert.equal(secret.synthetic,true);assert.ok(secret.email.endsWith('@example.invalid'));const r=await req(null,'POST','/auth/login',{email:secret.email,contrasena:secret.contrasena});assert.equal(r.status,200);assert.ok(r.data.accessToken);return{token:r.data.accessToken,id:r.data.usuario.id,email:secret.email};}
async function main(){
  assert.equal(JSON.parse(fs.readFileSync(path.join(root,'.expo-go-sandbox-b679e217/mvp-groq-launch.json'))).egreso,false);
  db=(await guard.conectar()).client;const before=await snapshot(db);const tareasBefore=(await db.query("SELECT count(*)::int n,md5(coalesce(string_agg(row_to_json(t)::text,',' ORDER BY id),'')) h FROM tareas t")).rows[0];
  assert.equal(custody('A','Check'),'PASS');const A=await login(JSON.parse(custody('A','Open')));
  phase='SECOND_SYNTHETIC_CUSTODY';
  const privatePath=path.join(dirB,'fixture.private.json');let m;
  if(!fs.existsSync(path.join(dirB,'receptor.dpapi'))){
    const secret={version:1,synthetic:true,purpose:'COLABORACION_NO_ASISTENTE',email:'qa-colaboracion-'+crypto.randomBytes(12).toString('hex')+'@example.invalid',contrasena:'Q7!'+crypto.randomBytes(24).toString('hex')};assert.equal(custody('B','Seal',JSON.stringify(secret)),'SEALED_AND_ROUNDTRIP_VERIFIED');
  }
  assert.equal(custody('B','Check'),'PASS');const s=JSON.parse(custody('B','Open'));assert.equal(s.purpose,'COLABORACION_NO_ASISTENTE');
  m=fs.existsSync(privatePath)?JSON.parse(fs.readFileSync(privatePath)):{synthetic:true,purpose:'RF06_INTERNA',state:'SEALED'};
  if(m.state==='SEALED'){
    // Con credencial ya sellada: comprobar primero si un registro anterior quedó confirmado.
    const intento=await req(null,'POST','/auth/login',{email:s.email,contrasena:s.contrasena});
    if(intento.status!==200){assert.equal(intento.status,401);const r=await req(null,'POST','/auth/registro',{nombre:'QA colaboración sintética',email:s.email,contrasena:s.contrasena});assert.equal(r.status,201);}
    m.state='REGISTERED';fs.writeFileSync(privatePath,JSON.stringify(m,null,2));
  }
  const B=await login(s);m.actors={A:A.id,B:B.id};m.reauthenticatedBoth=true;fs.writeFileSync(privatePath,JSON.stringify(m,null,2));assert.equal(custody('B','Check'),'PASS');
  async function check(nombre,fn){phase=nombre;await fn();results.push(nombre);}
  async function espacio(key){if(m[key])return m[key];const r=await req(A,'POST','/espacios',{nombre:'QA invitaciones internas '+key});assert.equal(r.status,201);assert.equal(r.data.miRol,'ADMINISTRADOR');assert.equal(r.data.esPersonal,false);m[key]=r.data.id;fs.writeFileSync(privatePath,JSON.stringify(m,null,2));return m[key];}
  const e1=await espacio('aceptacion'),e2=await espacio('rechazo');
  await check('ADMIN_EMITE_INTERNA_REGISTRADO_SIN_TOKEN',async()=>{
    if(!m.i1){const r=await req(A,'POST',`/espacios/${e1}/invitaciones`,{email:'  '+B.email.toUpperCase()+'  '});assert.equal(r.status,201);assert.deepEqual(Object.keys(r.data).sort(),['id','email','rol','expiraEn'].sort());assert.equal(r.data.rol,'MIEMBRO');assert.equal(r.data.email,B.email);m.i1=r.data.id;fs.writeFileSync(privatePath,JSON.stringify(m,null,2));}
  });
  await check('NO_AUTO_DUPLICADA_NI_NO_REGISTRADO',async()=>{
    assert.equal((await req(A,'POST',`/espacios/${e1}/invitaciones`,{email:B.email,rol:'ADMINISTRADOR'})).status,409);
    assert.equal((await req(A,'POST',`/espacios/${e1}/invitaciones`,{email:A.email})).status,409);
    assert.equal((await req(A,'POST',`/espacios/${e1}/invitaciones`,{email:'no-registrado-'+crypto.randomBytes(12).toString('hex')+'@example.invalid'})).status,400);
  });
  await check('RECIBIDAS_ENVIADAS_IDENTIDAD_ACTUAL_SIN_EXTRA_PII',async()=>{
    const rb=await req(B,'GET','/invitaciones/recibidas?page=1&pageSize=100'),ra=await req(A,'GET','/invitaciones/enviadas?page=1&pageSize=100');assert.equal(rb.status,200);assert.equal(ra.status,200);assert.ok(rb.data.datos.some(i=>i.id===m.i1));assert.ok(ra.data.datos.some(i=>i.id===m.i1));
    const fila=rb.data.datos.find(i=>i.id===m.i1);assert.deepEqual(Object.keys(fila).sort(),['id','email','rol','estado','espacio','expiraEn','creadoEn'].sort());assert.equal(fila.espacio.id,e1);assert.equal(fila.estado,'PENDIENTE');
    assert.equal((await req(A,'GET','/invitaciones/recibidas?pageSize=100')).data.datos.some(i=>i.id===m.i1),false);
    assert.equal((await req(B,'GET','/invitaciones/enviadas?pageSize=100')).data.datos.some(i=>i.id===m.i1),false);
    assert.equal((await req(B,'GET','/invitaciones/recibidas?usuarioId='+A.id)).status,400);
  });
  await check('OWNERSHIP_NO_AUTENTICADO_Y_OTRO_ESPACIO',async()=>{
    assert.equal((await req(null,'GET','/invitaciones/recibidas')).status,401);assert.equal((await req(A,'POST',`/invitaciones/recibidas/${m.i1}/aceptar`)).status,404);assert.equal((await req(A,'POST','/invitaciones/recibidas/no-existe/aceptar')).status,404);
    assert.equal((await req(B,'POST',`/espacios/${e1}/invitaciones`,{email:A.email})).status,404);
    const personalB=(await req(B,'GET','/espacios?pageSize=100')).data.datos.find(e=>e.esPersonal);assert.ok(personalB);assert.equal((await req(A,'POST',`/espacios/${personalB.id}/invitaciones`,{email:B.email})).status,404);
  });
  await check('ACEPTAR_ID_REPETIR_Y_CONCURRENTE_REPLAY_MEMBRESIA_UNICA',async()=>{
    const r=await req(B,'POST',`/invitaciones/recibidas/${m.i1}/aceptar`);assert.equal(r.status,200);assert.equal(r.data.espacio.miRol,'MIEMBRO');assert.equal(r.data.espacio.id,e1);
    const replays=await Promise.all([req(B,'POST',`/invitaciones/recibidas/${m.i1}/aceptar`),req(B,'POST',`/invitaciones/recibidas/${m.i1}/aceptar`)]);assert.ok(replays.every(r=>r.status===200&&r.data.espacio.miRol==='MIEMBRO'));
    const espacio=await req(B,'GET',`/espacios/${e1}`);assert.equal(espacio.status,200);assert.equal(espacio.data.miRol,'MIEMBRO');assert.equal(espacio.data.totalMiembros,2);
    assert.ok((await req(B,'GET','/espacios?pageSize=100')).data.datos.some(e=>e.id===e1));assert.equal((await req(B,'POST',`/invitaciones/recibidas/${m.i1}/rechazar`)).status,409);
    assert.equal((await req(B,'POST',`/espacios/${e1}/invitaciones`,{email:A.email})).status,403);
  });
  await check('SEGUNDO_ESPACIO_DOS_EMISIONES_HTTP_UNA201_UNA409',async()=>{
    if(!m.i2){const r=await Promise.all([req(A,'POST',`/espacios/${e2}/invitaciones`,{email:B.email,rol:'ADMINISTRADOR'}),req(A,'POST',`/espacios/${e2}/invitaciones`,{email:B.email,rol:'ADMINISTRADOR'})]);assert.deepEqual(r.map(x=>x.status).sort(),[201,409]);m.i2=r.find(x=>x.status===201).data.id;fs.writeFileSync(privatePath,JSON.stringify(m,null,2));}
  });
  await check('RECHAZAR_ID_REPETIR_SIN_MEMBRESIA_NI_ACEPTACION_POSTERIOR',async()=>{
    assert.equal((await req(B,'POST',`/invitaciones/recibidas/${m.i2}/rechazar`)).status,200);assert.equal((await req(B,'POST',`/invitaciones/recibidas/${m.i2}/rechazar`)).status,200);assert.equal((await req(B,'POST',`/invitaciones/recibidas/${m.i2}/aceptar`)).status,409);assert.equal((await req(B,'GET',`/espacios/${e2}`)).status,404);
  });
  await check('TERMINALES_FUERA_LISTAS_Y_CONTEOS_SQL_CANONICOS',async()=>{
    for(const [actor,ruta]of [[A,'enviadas'],[B,'recibidas']]){const r=await req(actor,'GET','/invitaciones/'+ruta+'?pageSize=100');assert.equal(r.status,200);assert.equal(r.data.datos.some(i=>[m.i1,m.i2].includes(i.id)),false);}
    const filas=(await db.query('SELECT "espacioId",count(*)::int n FROM membresias WHERE "usuarioId"=$1 AND "espacioId"=ANY($2::text[]) GROUP BY "espacioId"',[B.id,[e1,e2]])).rows;assert.equal(filas.find(x=>x.espacioId===e1)?.n,1);assert.equal(filas.find(x=>x.espacioId===e2)?.n??0,0);
    const invitaciones=(await db.query('SELECT id,resultado,"resueltoPorUsuarioId","resueltaEn","aceptadaEn" FROM invitaciones WHERE id=ANY($1::text[])',[ [m.i1,m.i2] ])).rows;assert.equal(invitaciones.length,2);assert.equal(invitaciones.find(i=>i.id===m.i1).resultado,'ACEPTADA');assert.equal(invitaciones.find(i=>i.id===m.i2).resultado,'RECHAZADA');assert.ok(invitaciones.every(i=>i.resueltoPorUsuarioId===B.id&&i.resueltaEn));
    assert.equal((await db.query('SELECT count(*)::int n FROM proyecto_miembros pm JOIN proyectos p ON p.id=pm."proyectoId" WHERE pm."usuarioId"=$1 AND p."espacioId"=ANY($2::text[])',[B.id,[e1,e2]])).rows[0].n,0);
  });
  assert.deepEqual(await snapshot(db),before);assert.deepEqual((await db.query("SELECT count(*)::int n,md5(coalesce(string_agg(row_to_json(t)::text,',' ORDER BY id),'')) h FROM tareas t")).rows[0],tareasBefore);assert.equal(custody('A','Check'),'PASS');assert.equal(custody('B','Check'),'PASS');
  m.state='PASS';fs.writeFileSync(privatePath,JSON.stringify(m,null,2));
  const report={pass:true,checks:results.length,results,httpRequests:httpCount,actors:2,existingActorReused:1,newSyntheticActor:1,dpapiCurrentUserACLRoundtrip:true,legitimateReauthenticationBoth:true,acceptedMemberships:1,rejectedMemberships:0,terminalInvitations:2,automaticProjectMemberships:0,assistantQuotaLedgerConsentHashesUnchanged:true,existingTasksHashUnchanged:true,assistantCalls:0,externalInference:0,noReset:true,syntheticFixturesPersisted:true,androidNotTested:true};fs.writeFileSync(path.join(out,'http-qa.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}
main().catch(e=>{console.error(JSON.stringify({pass:false,phase,type:e.constructor?.name,operator:e.operator,actualStatus:typeof e.actual==='number'?e.actual:undefined,expectedStatus:typeof e.expected==='number'?e.expected:undefined,detailsWithheld:true,noAutomaticRetry:true}));process.exitCode=1;}).finally(async()=>{if(db)await db.end();});
