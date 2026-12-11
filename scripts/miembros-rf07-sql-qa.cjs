'use strict';
// Repositorio productivo, Prisma real, dos pools app. DML/DDL solo en esquema
// fixture nuevo; ninguna escritura pública, migración, reset ni llamada IA.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client'),{PrismaPg}=require('@prisma/adapter-pg'),{Client}=require('pg');
const {conectar,verificarConexionAplicacion}=require('./asistente-local-sandbox.cjs');
const root=path.resolve(__dirname,'..'),out=path.join(root,'.artifacts/miembros-rf07');
const {PrismaEspacioRepository}=require(path.join(root,'.artifacts/miembros-rf07-build/src/infraestructura/repositorios/prisma-espacio.repository.js'));
const schema='miembros_qa_'+crypto.randomBytes(10).toString('hex'),q=s=>'"'+s+'"',table=t=>q(schema)+'.'+q(t);
let owner,p1,p2,phase='GUARD';const checks=[];
async function main(){
  owner=(await conectar()).client;const cred=JSON.parse(fs.readFileSync(path.join(root,'.expo-go-sandbox-b679e217/private/app-credentials.json')));assert.match(cred.user,/^[a-z_][a-z0-9_]*$/);
  const app=new Client(cred);await app.connect();try{await verificarConexionAplicacion(app);assert.equal((await app.query('SELECT rolsuper FROM pg_roles WHERE rolname=current_user')).rows[0].rolsuper,false);}finally{await app.end();}
  const membershipDependents=(await owner.query(`SELECT conrelid::regclass::text relation FROM pg_constraint WHERE contype='f' AND confrelid='public.membresias'::regclass`)).rows;assert.equal(membershipDependents.length,0);
  const relatedFKs=(await owner.query(`SELECT conrelid::regclass::text tabla,confrelid::regclass::text destino,confdeltype FROM pg_constraint WHERE contype='f' AND conrelid=ANY(ARRAY['public.proyecto_miembros'::regclass,'public.tareas'::regclass,'public.membresias'::regclass]) ORDER BY conrelid,conname`)).rows;
  await owner.query(`CREATE SCHEMA ${q(schema)}`);
  for(const t of ['usuarios','espacios_de_trabajo','membresias'])await owner.query(`CREATE TABLE ${table(t)} (LIKE public.${q(t)} INCLUDING ALL)`);
  await owner.query(`CREATE TYPE ${table('RolEspacio')} AS ENUM ('ADMINISTRADOR','MIEMBRO')`);
  await owner.query(`ALTER TABLE ${table('membresias')} ALTER COLUMN rol DROP DEFAULT, ALTER COLUMN rol TYPE ${table('RolEspacio')} USING rol::text::${table('RolEspacio')}, ALTER COLUMN rol SET DEFAULT 'MIEMBRO'::${table('RolEspacio')}`);
  await owner.query(`GRANT USAGE ON SCHEMA ${q(schema)} TO ${q(cred.user)}`);
  for(const t of ['usuarios','espacios_de_trabajo','membresias'])await owner.query(`GRANT SELECT ON ${table(t)} TO ${q(cred.user)}`);
  await owner.query(`GRANT UPDATE,DELETE ON ${table('membresias')} TO ${q(cred.user)}`);
  for(const t of ['usuarios','espacios_de_trabajo'])await owner.query(`GRANT UPDATE(id) ON ${table(t)} TO ${q(cred.user)}`); // requerido por SELECT FOR UPDATE
  const mk=()=>new PrismaClient({adapter:new PrismaPg({...cred,max:1,options:`-c search_path=${schema},public`},{schema}),log:[]});p1=mk();p2=mk();await Promise.all([p1.$connect(),p2.$connect()]);
  for(const db of [p1,p2])for(const t of ['usuarios','espacios_de_trabajo','membresias'])assert.equal((await db.$queryRawUnsafe('SELECT n.nspname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.oid=to_regclass($1)',t))[0].nspname,schema);
  assert.notEqual((await p1.$queryRawUnsafe('SELECT pg_backend_pid() p'))[0].p,(await p2.$queryRawUnsafe('SELECT pg_backend_pid() p'))[0].p);
  for(const x of ['a','b'])await owner.query(`INSERT INTO ${table('usuarios')}(id,email,nombre,"passwordHash","actualizadoEn") VALUES($1,$2,'Sintético','NO_CREDENCIAL',clock_timestamp())`,[x,x+'@fixture.example.invalid']);
  assert.equal((await p1.usuario.findUnique({where:{id:'a'}})).email,'a@fixture.example.invalid');
  const r1=new PrismaEspacioRepository(p1),r2=new PrismaEspacioRepository(p2);let seq=0;
  async function espacio(roles=['ADMINISTRADOR','ADMINISTRADOR'],personal=false){const id='equipo-'+(++seq);await owner.query(`INSERT INTO ${table('espacios_de_trabajo')}(id,nombre,"esPersonal","actualizadoEn") VALUES($1,'Equipo sintético',$2,clock_timestamp())`,[id,personal]);for(const [idx,rol]of roles.entries())await owner.query(`INSERT INTO ${table('membresias')}(id,"usuarioId","espacioId",rol) VALUES($1,$2,$3,$4)`,[id+'-'+idx,['a','b'][idx],id,rol]);return id;}
  const datos=(e,actor,accion,objetivo=actor)=>({espacioId:e,actorId:actor,objetivoId:objetivo,accion,...(accion==='ROL'?{rol:'MIEMBRO'}:{})});
  const estado=async e=>(await owner.query(`SELECT count(*)::int miembros,count(*) FILTER(WHERE rol='ADMINISTRADOR')::int admins FROM ${table('membresias')} WHERE "espacioId"=$1`,[e])).rows[0];
  async function check(name,fn){phase=name;await fn();checks.push(name);}
  for(const a of ['ROL','QUITAR','SALIR'])for(const b of ['ROL','QUITAR','SALIR'])await check('CARRERA_'+a+'_'+b,async()=>{
    const e=await espacio();const rr=await Promise.allSettled([r1.gestionarMembresia(datos(e,'a',a)),r2.gestionarMembresia(datos(e,'b',b))]);assert.equal(rr.filter(x=>x.status==='fulfilled').length,1);assert.equal(rr.find(x=>x.status==='rejected').reason.getStatus(),409);assert.equal((await estado(e)).admins,1);
  });
  await check('DOS_ADMINS_DEGRADAN_AL_OTRO_REVALIDA_ACTOR',async()=>{
    const e=await espacio();const rr=await Promise.allSettled([r1.gestionarMembresia(datos(e,'a','ROL','b')),r2.gestionarMembresia(datos(e,'b','ROL','a'))]);assert.equal(rr.filter(x=>x.status==='fulfilled').length,1);assert.equal(rr.find(x=>x.status==='rejected').reason.getStatus(),403);assert.equal((await estado(e)).admins,1);
  });
  await check('DIRECTORIO_MISMO_ESPACIO_PAGINADO_Y_AJENO404',async()=>{
    const e=await espacio(['ADMINISTRADOR','MIEMBRO']);const a=await r1.listarMiembros(e,'a',1,1),b=await r2.listarMiembros(e,'b',2,1);assert.equal(a.total,2);assert.equal(b.total,2);assert.equal(a.datos.length,1);assert.equal(b.datos.length,1);assert.notEqual(a.datos[0].usuarioId,b.datos[0].usuarioId);for(const row of [...a.datos,...b.datos])assert.deepEqual(Object.keys(row).sort(),['usuarioId','nombre','email','rol'].sort());await assert.rejects(()=>r1.listarMiembros(e,'externo',1,20),x=>x.getStatus()===404);
  });
  await check('MIEMBRO403_OBJETIVO_OCULTO_Y_ADMIN_OBJETIVO404',async()=>{
    const e=await espacio(['ADMINISTRADOR','MIEMBRO']);for(const accion of ['ROL','QUITAR'])await assert.rejects(()=>r1.gestionarMembresia(datos(e,'b',accion,'externo')),x=>x.getStatus()===403);await assert.rejects(()=>r1.gestionarMembresia(datos(e,'externo','ROL','a')),x=>x.getStatus()===404);await assert.rejects(()=>r1.gestionarMembresia(datos(e,'a','ROL','externo')),x=>x.getStatus()===404);
  });
  await check('PERSONAL_NO_QUITAR_SALIR_MANTIENE_ROL_VIGENTE',async()=>{
    const e=await espacio(undefined,true);for(const accion of ['QUITAR','SALIR'])await assert.rejects(()=>r1.gestionarMembresia(datos(e,'a',accion)),x=>x.getStatus()===400);await r1.gestionarMembresia(datos(e,'a','ROL','b'));assert.equal((await estado(e)).admins,1);
  });
  await check('ADMIN_SOLITARIO_NO_SALE_QUITA_DEGRADA',async()=>{
    const e=await espacio(['ADMINISTRADOR']);for(const accion of ['ROL','QUITAR','SALIR'])await assert.rejects(()=>r1.gestionarMembresia(datos(e,'a',accion)),x=>x.getStatus()===409);assert.deepEqual(await estado(e),{miembros:1,admins:1});
  });
  await check('MIEMBRO_SALE_Y_ADMIN_QUITA_SIN_BORRAR_USUARIO',async()=>{
    for(const accion of ['SALIR','QUITAR']){const e=await espacio(['ADMINISTRADOR','MIEMBRO']);await r1.gestionarMembresia(datos(e,accion==='SALIR'?'b':'a',accion,'b'));assert.deepEqual(await estado(e),{miembros:1,admins:1});assert.ok(await p1.usuario.findUnique({where:{id:'b'}}));}
  });
  const report={pass:true,checks:checks.length,results:checks,concurrentPairs:10,distinctApplicationConnections:2,realPrisma:true,productionRepository:true,appNotSuperuser:true,publicDML:0,publicDDL:0,noMembershipDependents:true,relatedForeignKeys:relatedFKs,fixtureRetained:true,minimumAdminsAfterEveryRace:1};fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'sql-qa.json'),JSON.stringify(report,null,2));fs.writeFileSync(path.join(root,'.artifacts/qa-invitaciones-protegida/miembros-sql.private.json'),JSON.stringify({synthetic:true,schema},null,2));console.log(JSON.stringify(report));
}
main().catch(e=>{console.error(JSON.stringify({pass:false,phase,type:e.constructor?.name,code:typeof e.code==='string'&&/^[A-Z0-9]{5}$/.test(e.code)?e.code:undefined,detailsWithheld:true}));process.exitCode=1;}).finally(async()=>{await Promise.allSettled([p1?.$disconnect(),p2?.$disconnect(),owner?.end()]);});
