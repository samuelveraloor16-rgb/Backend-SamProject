'use strict';
// Prueba del adaptador PRODUCTIVO con Prisma/rol app y dos pools/conexiones PG.
// Solo escribe en esquema QA nuevo y aislado; no limpia ni altera tablas públicas.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client'),{PrismaPg}=require('@prisma/adapter-pg');
const guard=require('./asistente-local-sandbox.cjs'),{snapshot}=require('./invitaciones-internas-aplicar.cjs');
const root=path.resolve(__dirname,'..'),out=path.join(root,'.artifacts/invitaciones-internas');
const {PrismaEspacioRepository}=require(path.join(root,'.artifacts/invitaciones-internas-build/src/infraestructura/repositorios/prisma-espacio.repository.js'));
const schema='invitaciones_qa_'+crypto.randomBytes(10).toString('hex'),q=n=>'"'+n+'"',tabla=n=>q(schema)+'.'+q(n);
let owner,p1,p2,phase='GUARD';const checks=[];
async function main(){
  owner=(await guard.conectar()).client;const before=await snapshot(owner);
  const publicInvites=(await owner.query("SELECT md5(coalesce(string_agg(row_to_json(i)::text,',' ORDER BY id),'')) h FROM public.invitaciones i")).rows[0].h;
  const cred=JSON.parse(fs.readFileSync(path.join(root,'.expo-go-sandbox-b679e217/private/app-credentials.json')));assert.match(cred.user,/^[a-z_][a-z0-9_]*$/);assert.match(schema,/^invitaciones_qa_[a-f0-9]{20}$/);
  await owner.query(`CREATE SCHEMA ${q(schema)}`);
  for(const t of ['usuarios','espacios_de_trabajo','membresias','invitaciones'])await owner.query(`CREATE TABLE ${tabla(t)} (LIKE public.${q(t)} INCLUDING ALL)`);
  // Prisma schema override califica también enums. LIKE conserva el tipo público:
  // crear y conectar tipos equivalentes SOLO dentro de la fixture, no en public.
  await owner.query(`CREATE TYPE ${tabla('RolEspacio')} AS ENUM ('ADMINISTRADOR','MIEMBRO')`);
  await owner.query(`CREATE TYPE ${tabla('ResultadoInvitacion')} AS ENUM ('PENDIENTE','ACEPTADA','RECHAZADA')`);
  for(const t of ['membresias','invitaciones'])await owner.query(`ALTER TABLE ${tabla(t)} ALTER COLUMN rol DROP DEFAULT, ALTER COLUMN rol TYPE ${tabla('RolEspacio')} USING rol::text::${tabla('RolEspacio')}, ALTER COLUMN rol SET DEFAULT 'MIEMBRO'::${tabla('RolEspacio')}`);
  await owner.query(`ALTER TABLE ${tabla('invitaciones')} ALTER COLUMN resultado DROP DEFAULT, ALTER COLUMN resultado TYPE ${tabla('ResultadoInvitacion')} USING resultado::text::${tabla('ResultadoInvitacion')}, ALTER COLUMN resultado SET DEFAULT 'PENDIENTE'::${tabla('ResultadoInvitacion')}`);
  await owner.query(`GRANT USAGE ON SCHEMA ${q(schema)} TO ${q(cred.user)}`);
  for(const t of ['usuarios','espacios_de_trabajo','membresias','invitaciones'])await owner.query(`GRANT SELECT,INSERT,UPDATE ON ${tabla(t)} TO ${q(cred.user)}`);
  const mk=()=>new PrismaClient({adapter:new PrismaPg({...cred,max:1,options:`-c search_path=${schema},public -c timezone=UTC`},{schema}),log:[]});p1=mk();p2=mk();await Promise.all([p1.$connect(),p2.$connect()]);
  // Identidad en conexiones app reales; DATA se verifica por guard bootstrap mismo postmaster.
  const {Client}=require('pg');const app=new Client(cred);await app.connect();try{await guard.verificarConexionAplicacion(app);assert.deepEqual((await app.query('SELECT rolsuper,rolcreatedb,rolcreaterole,rolbypassrls FROM pg_roles WHERE rolname=current_user')).rows[0],{rolsuper:false,rolcreatedb:false,rolcreaterole:false,rolbypassrls:false});}finally{await app.end();}
  for(const db of [p1,p2])for(const t of ['usuarios','espacios_de_trabajo','membresias','invitaciones']){const r=await db.$queryRawUnsafe('SELECT n.nspname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.oid=to_regclass($1)',t);assert.equal(r[0].nspname,schema);}
  assert.notEqual((await p1.$queryRawUnsafe('SELECT pg_backend_pid() p'))[0].p,(await p2.$queryRawUnsafe('SELECT pg_backend_pid() p'))[0].p);
  const usuarios=['a','b','c'].map(x=>({id:'fixture-'+x,email:x+'@fixture.example.invalid'}));
  for(const u of usuarios)await owner.query(`INSERT INTO ${tabla('usuarios')}(id,email,nombre,"passwordHash","actualizadoEn") VALUES($1,$2,'Sintético','NO_REAL',clock_timestamp())`,[u.id,u.email]);
  // Antes de cualquier escritura ORM, acreditar schema override con lectura generada.
  assert.equal((await p1.usuario.findUnique({where:{id:usuarios[0].id}}))?.email,usuarios[0].email);
  const r1=new PrismaEspacioRepository(p1),r2=new PrismaEspacioRepository(p2);let sec=0;
  async function espacio(){const id='equipo-'+(++sec);await owner.query(`INSERT INTO ${tabla('espacios_de_trabajo')}(id,nombre,"actualizadoEn") VALUES($1,'Equipo sintético',clock_timestamp())`,[id]);await owner.query(`INSERT INTO ${tabla('membresias')}(id,"usuarioId","espacioId",rol) VALUES($1,'fixture-a',$2,'ADMINISTRADOR')`,['admin-'+id,id]);return id;}
  const datos=(e,extras={})=>({espacioId:e,invitadoPorId:'fixture-a',email:' B@FIXTURE.EXAMPLE.INVALID ',rol:'MIEMBRO',expiraEn:new Date(Date.now()+604800000),tokenHash:crypto.randomBytes(32).toString('hex'),...extras});
  const resolver=(repo,i,u='fixture-b',resolucion='ACEPTADA')=>repo.resolverInvitacion({selector:{id:i.id},usuarioId:u,resolucion});
  const count=async(e,u='fixture-b')=>(await owner.query(`SELECT count(*)::int n FROM ${tabla('membresias')} WHERE "espacioId"=$1 AND "usuarioId"=$2`,[e,u])).rows[0].n;
  async function check(nombre,fn){phase=nombre;await fn();checks.push(nombre);}
  await check('DOS_CREACIONES_REALES_UNA_PENDIENTE_UN409',async()=>{
    const e=await espacio(),rr=await Promise.allSettled([r1.crearInvitacion(datos(e)),r2.crearInvitacion(datos(e,{rol:'ADMINISTRADOR'}))]);
    if(rr.filter(r=>r.status==='fulfilled').length!==1)console.error(JSON.stringify({diagnostic:'CREATE_OUTCOMES',outcomes:rr.map(r=>r.status==='fulfilled'?{ok:true}:{ok:false,type:r.reason?.constructor?.name,code:r.reason?.code,status:r.reason?.getStatus?.(),dbCode:r.reason?.meta?.driverAdapterError?.cause?.originalCode,dbKind:r.reason?.meta?.driverAdapterError?.cause?.kind,keywords:['permission','type','enum','column','constraint','null','syntax','relation'].filter(k=>String(r.reason?.message).toLowerCase().includes(k))})}));
    assert.equal(rr.filter(r=>r.status==='fulfilled').length,1);assert.equal(rr.find(r=>r.status==='rejected').reason.getStatus(),409);
    const lista=await r1.listarInvitacionesPendientes('fixture-b','RECIBIDAS',1,100);assert.equal(lista.datos.filter(i=>i.espacio.id===e).length,1);
  });
  await check('DOS_ACEPTACIONES_REALES_UNA_MEMBRESIA_IDEMPOTENCIA',async()=>{
    const e=await espacio(),i=await r1.crearInvitacion(datos(e));const rr=await Promise.all([resolver(r1,i),resolver(r2,i)]);assert.ok(rr.every(r=>r.resultado==='ACEPTADA'));assert.equal(await count(e),1);
    const [persistida]=await p1.$queryRawUnsafe('SELECT resultado,"resueltoPorUsuarioId","resueltaEn","aceptadaEn" FROM "invitaciones" WHERE id=$1',i.id);assert.equal(persistida.resultado,'ACEPTADA');assert.equal(persistida.resueltoPorUsuarioId,'fixture-b');assert.ok(persistida.resueltaEn&&persistida.aceptadaEn);
    assert.equal((await r1.listarInvitacionesPendientes('fixture-a','ENVIADAS',1,100)).datos.some(x=>x.id===i.id),false);
  });
  await check('DOS_RECHAZOS_REALES_IDEMPOTENTES_SIN_MEMBRESIA',async()=>{
    const e=await espacio(),i=await r1.crearInvitacion(datos(e));const rr=await Promise.all([resolver(r1,i,'fixture-b','RECHAZADA'),resolver(r2,i,'fixture-b','RECHAZADA')]);assert.ok(rr.every(r=>r.resultado==='RECHAZADA'));assert.equal(await count(e),0);assert.equal((await resolver(r1,i)).error,'CONFLICTO');
    assert.equal((await r1.listarInvitacionesPendientes('fixture-b','RECIBIDAS',1,100)).datos.some(x=>x.id===i.id),false);
  });
  await check('ACEPTAR_RECHAZAR_COMPITEN_UN_RESULTADO_CONSISTENTE',async()=>{
    const e=await espacio(),i=await r1.crearInvitacion(datos(e));const rr=await Promise.all([resolver(r1,i),resolver(r2,i,'fixture-b','RECHAZADA')]);assert.equal(rr.filter(r=>r.error==='CONFLICTO').length,1);const terminal=rr.find(r=>r.resultado);assert.equal(await count(e),terminal.resultado==='ACEPTADA'?1:0);
  });
  await check('SOLO_ADMIN_REGISTRADO_NO_AUTO_NI_AJENO',async()=>{
    const e=await espacio();for(const [extra,status]of [[{email:'ausente@fixture.example.invalid'},400],[{email:'a@fixture.example.invalid'},409],[{invitadoPorId:'fixture-c'},404]])await assert.rejects(()=>r1.crearInvitacion(datos(e,extra)),err=>err.getStatus()===status);
    await owner.query(`INSERT INTO ${tabla('membresias')}(id,"usuarioId","espacioId",rol) VALUES($1,'fixture-c',$2,'MIEMBRO')`,['member-'+e,e]);await assert.rejects(()=>r1.crearInvitacion(datos(e,{invitadoPorId:'fixture-c'})),err=>err.getStatus()===403);
  });
  await check('OWNERSHIP_ID_OCULTO_Y_TOKEN_LEGADO_CONTROLADO',async()=>{
    const e=await espacio(),i=await r1.crearInvitacion(datos(e));assert.equal((await resolver(r1,i,'fixture-c')).error,'INVALIDA');assert.equal((await r2.resolverInvitacion({selector:{tokenHash:i.tokenHash},usuarioId:'fixture-c',resolucion:'ACEPTADA'})).error,'OTRO_CORREO');assert.equal(await count(e,'fixture-c'),0);
    assert.equal((await r1.resolverInvitacion({selector:{tokenHash:i.tokenHash},usuarioId:'fixture-b',resolucion:'ACEPTADA'})).resultado,'ACEPTADA');
  });
  await check('VENCIDA_FUERA_LISTAS_NO_CONSUME_NUEVA_EMISION_PERMITIDA',async()=>{
    const e=await espacio(),i=await r1.crearInvitacion(datos(e));await owner.query(`UPDATE ${tabla('invitaciones')} SET "expiraEn"=clock_timestamp()-interval '1 second' WHERE id=$1`,[i.id]);assert.equal((await resolver(r1,i)).error,'INVALIDA');assert.equal((await r1.listarInvitacionesPendientes('fixture-b','RECIBIDAS',1,100)).datos.some(x=>x.id===i.id),false);await r1.crearInvitacion(datos(e));
  });
  await check('MIEMBRO_EXISTENTE_NO_PROMOCION_POR_INVITACION_VIEJA',async()=>{
    const e=await espacio(),i=await r1.crearInvitacion(datos(e,{rol:'ADMINISTRADOR'}));await owner.query(`INSERT INTO ${tabla('membresias')}(id,"usuarioId","espacioId",rol) VALUES($1,'fixture-b',$2,'MIEMBRO')`,['previo-'+e,e]);assert.equal((await resolver(r1,i)).error,'YA_MIEMBRO');assert.equal((await p1.membresia.findUnique({where:{usuarioId_espacioId:{usuarioId:'fixture-b',espacioId:e}}})).rol,'MIEMBRO');
  });
  await check('REINTENTO_ROL_ACTUAL_Y_REMOCION_NO_REINGRESA',async()=>{
    const e=await espacio(),i=await r1.crearInvitacion(datos(e,{rol:'ADMINISTRADOR'}));await resolver(r1,i);await owner.query(`UPDATE ${tabla('membresias')} SET rol='MIEMBRO' WHERE "usuarioId"='fixture-b' AND "espacioId"=$1`,[e]);assert.equal((await resolver(r2,i)).membresia.rol,'MIEMBRO');
    // Solo fixture aislada; no cambia membresías reales ni reglas RF07.
    await owner.query(`DELETE FROM ${tabla('membresias')} WHERE "usuarioId"='fixture-b' AND "espacioId"=$1`,[e]);assert.equal((await resolver(r1,i)).error,'CONFLICTO');assert.equal(await count(e),0);
  });
  await check('ENVIADAS_SOLO_EMISOR_Y_ADMIN_ACTUAL_SIN_PII_EXTRA',async()=>{
    const e=await espacio(),i=await r1.crearInvitacion(datos(e));assert.equal((await r1.listarInvitacionesPendientes('fixture-c','ENVIADAS',1,100)).datos.some(x=>x.id===i.id),false);
    await owner.query(`UPDATE ${tabla('membresias')} SET rol='MIEMBRO' WHERE "usuarioId"='fixture-a' AND "espacioId"=$1`,[e]);assert.equal((await r1.listarInvitacionesPendientes('fixture-a','ENVIADAS',1,100)).datos.some(x=>x.id===i.id),false);
    const lista=await r1.listarInvitacionesPendientes('fixture-b','RECIBIDAS',1,1);assert.ok(lista.total>1);assert.equal(lista.datos.length,1);assert.deepEqual(Object.keys(lista.datos[0]).sort(),['id','email','rol','estado','espacio','expiraEn','creadoEn'].sort());
  });
  await check('P2002_REAL_ROLLBACK_CONSUMO_ANTE_ESCRITOR_EXTERNO',async()=>{
    const e=await espacio(),i=await r1.crearInvitacion(datos(e));
    const db={$transaction:(fn,options)=>p1.$transaction(async tx=>{
      const cliente=new Proxy(tx,{get(target,key){if(key!=='membresia')return Reflect.get(target,key);return new Proxy(target.membresia,{get(model,method){if(method!=='create')return Reflect.get(model,method);return async args=>{await owner.query(`INSERT INTO ${tabla('membresias')}(id,"usuarioId","espacioId",rol) VALUES($1,'fixture-b',$2,'MIEMBRO')`,['externo-'+e,e]);return model.create(args);};}});}});return fn(cliente);
    },options)};
    assert.equal((await resolver(new PrismaEspacioRepository(db),i)).error,'YA_MIEMBRO');const [actual]=await p2.$queryRawUnsafe('SELECT resultado,"resueltaEn","aceptadaEn" FROM "invitaciones" WHERE id=$1',i.id);assert.equal(actual.resultado,'PENDIENTE');assert.equal(actual.resueltaEn,null);assert.equal(actual.aceptadaEn,null);assert.equal(await count(e),1);
  });
  assert.deepEqual(await snapshot(owner),before);assert.equal((await owner.query("SELECT md5(coalesce(string_agg(row_to_json(i)::text,',' ORDER BY id),'')) h FROM public.invitaciones i")).rows[0].h,publicInvites);
  const report={pass:true,checks:checks.length,results:checks,realPostgreSQL:true,productionRepository:true,realPrisma:true,distinctApplicationConnections:2,appNotSuperuser:true,fixtureRetained:true,publicBusinessUnchanged:true,publicAssistantLedgerConsentUnchanged:true,noGroq:true,noPublicDdl:true};
  fs.writeFileSync(path.join(out,'sql-qa.json'),JSON.stringify(report,null,2));fs.writeFileSync(path.join(root,'.artifacts/qa-fase4-protegida/invitaciones-sql-fixture.private.json'),JSON.stringify({synthetic:true,schema},null,2));console.log(JSON.stringify(report));
}
main().catch(e=>{console.error(JSON.stringify({pass:false,phase,type:e.constructor?.name,operator:e.operator,actualNumber:typeof e.actual==='number'?e.actual:undefined,expectedNumber:typeof e.expected==='number'?e.expected:undefined,sqlstate:typeof e.code==='string'&&/^[0-9A-Z]{5}$/.test(e.code)?e.code:undefined,dbCode:e.meta?.driverAdapterError?.cause?.originalCode,dbKind:e.meta?.driverAdapterError?.cause?.kind,keywords:['permission','type','enum','column','constraint','null','syntax','relation','operator','serialize','deserialize','unsupported','deadlock'].filter(k=>String(e.message).toLowerCase().includes(k)),sourceLine:Number(e.stack?.match(/invitaciones-internas-sql-qa\.cjs:(\d+)/)?.[1])||undefined,detailsWithheld:true}));process.exitCode=1;}).finally(async()=>{await Promise.allSettled([p1?.$disconnect(),p2?.$disconnect(),owner?.end()]);});
