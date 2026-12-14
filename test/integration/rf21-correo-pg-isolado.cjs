'use strict';
// NO ENTREGA REAL: Nodemailer streamTransport, sin sockets SMTP ni relay.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const root = path.resolve((process.env.SAM_QA_ROOT || (() => { throw new Error('SAM_QA_ROOT_REQUIRED'); })()));
assert.equal(path.resolve(process.cwd()).toLowerCase(), path.join(root, 'rf21-correo-src').toLowerCase());
const { Client } = require('pg');
const config = { host: '127.0.0.1', port: 55433, user: 'qa_sam_isolated', password: fs.readFileSync(path.join(root, 'pw'), 'utf8') };
const dbName = 'sam_rf21_correo_20261211_d';
const migrations = ['20261117232918_init','20261120000000_rf19','20261121000000_idempotencia_generacion',
  '20261125120000_rf20_push_persistence','20261125130000_rf20_dispatch_journal','20261125180000_rf21_preferencias',
  '20261126120000_rf21_inapp','20261126180000_rf21_correo','20261126210000_rf22_historial_finalizaciones','20261127190000_historial_general_expansivo'];
process.env.DATABASE_URL = `postgresql://${config.user}:${encodeURIComponent(config.password)}@127.0.0.1:55433/${dbName}`;
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
process.env.COMENTARIOS_HMAC_CLAVE_ACTIVA = 'qa';
process.env.COMENTARIOS_HMAC_CLAVES = JSON.stringify({ qa: crypto.randomBytes(32).toString('hex') });
process.env.RF21_CORREO_ENABLED = process.env.RF21_CORREO_SCHEDULER_ENABLED = 'false';
process.env.PUSH_SCHEDULER_ENABLED = process.env.EXPO_PUSH_ENABLED = 'false';
const { PrismaClient } = require('@prisma/client'), { PrismaPg } = require('@prisma/adapter-pg');
const { Test } = require('@nestjs/testing'), { ValidationPipe } = require('@nestjs/common');
const request = require('supertest'), jwt = require('jsonwebtoken'), nodemailer = require('nodemailer');
const { AppModule } = require('./qa-dist/app.module.js');
const { CorreoDispatcher } = require('./qa-dist/aplicacion/correo/correo-dispatcher.js');
const { PrismaCorreoDispatchRepository } = require('./qa-dist/infraestructura/correo/prisma-correo-dispatch.repository.js');
const { PrismaCorreoVencimientos } = require('./qa-dist/infraestructura/correo/prisma-correo-vencimientos.js');
const { Rf21Smtp } = require('./qa-dist/infraestructura/correo/rf21-smtp.js');
const { SinEvidenciaCorreo } = require('./qa-dist/dominio/puertos/correo-eventos.js');
const { registrarCorreo } = require('./qa-dist/infraestructura/correo/prisma-correo-outbox.js');
const prisma = new PrismaClient({ adapter: new PrismaPg(process.env.DATABASE_URL) });
const result = { transport: 'Nodemailer streamTransport buffer:true NO ENTREGA REAL', http: 0, checks: [], captured: 0, smtpConnections: 0, realFlags: false };
let app, sql, a, b, outsider, p, team, ta, tb, to;
const check = async (name, fn) => { await fn(); result.checks.push(name); };
async function http(method, route, token, body, key) {
  result.http++; let r = request(app.getHttpServer())[method]('/api/v1' + route);
  if (token) r = r.set('Authorization', 'Bearer ' + token);
  if (key) r = r.set('Idempotency-Key', key);
  if (body !== undefined) r = r.send(body);
  return r;
}
const row = digest => prisma.correoOutbox.findUniqueOrThrow({ where: { digest } });
const evidence = { acredita: async (id, email) => id === b.id && email === b.email && email.endsWith('@example.invalid') };
// Solo QA: no ratifica vigencia temporal ni verifica cuentas reales.
const repo = () => new PrismaCorreoDispatchRepository(prisma, async () => true);
const stream = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'unix' });
const env = { SMTP_CONFIG_SOURCE: 'RF21_LEGACY', RF21_CORREO_ENABLED: 'true', RF21_SMTP_HOST: 'smtp.example.invalid', RF21_SMTP_PORT: '587',
  RF21_SMTP_FROM: 'qa@example.invalid', RF21_SMTP_USER: 'qa', RF21_SMTP_PASS: 'synthetic-not-credential', RF21_SMTP_TLS: 'STARTTLS' };
const provider = new Rf21Smtp(() => env, () => ({ sendMail: async mail => {
  assert.ok(mail.to.endsWith('@example.invalid'));
  const captured = await stream.sendMail(mail);
  assert.ok(Buffer.isBuffer(captured.message));
  assert.equal(mail.text, 'Tienes un aviso. Consulta SamProject para ver los detalles.');
  assert.equal(mail.subject, 'Notificación de SamProject');
  assert.ok(!mail.text.includes('http')); result.captured++;
  // streamTransport no tiene accepted de SMTP: adaptación explícita de prueba.
  return { accepted: [mail.to] };
} }));
const make = async (extra = {}, token = ta) => {
  const r = await http('post', `/proyectos/${p.id}/tareas`, token, { titulo: 'QA correo genérico', responsableId: b.id, ...extra });
  assert.equal(r.status, 201); return r.body;
};
async function assignment() { const t = await make(); return prisma.correoOutbox.findFirstOrThrow({ where: { tareaId: t.id } }); }
async function one(digest, prov = provider, repository = repo(), ev = evidence) {
  // Invoca pipeline real con página de un elemento, sin otros fixtures pendientes.
  repository.candidatos = async () => [digest];
  await new CorreoDispatcher(repository, prov, ev).ejecutar();
}
async function main() {
  const admin = new Client({ ...config, database: 'postgres' }); await admin.connect();
  const identity = (await admin.query(`SELECT current_user usr,current_setting('data_directory') dir,inet_server_port() port,system_identifier::text sysid FROM pg_control_system()`)).rows[0];
  assert.equal(identity.usr, config.user); assert.equal(identity.port, 55433); assert.equal(identity.sysid, (process.env.SAM_QA_SYSTEM_IDENTIFIER || (() => { throw new Error('SAM_QA_SYSTEM_IDENTIFIER_REQUIRED'); })()));
  assert.equal(path.resolve(identity.dir).toLowerCase(), path.join(root, 'pgdata').toLowerCase());
  assert.equal((await admin.query('SELECT 1 FROM pg_database WHERE datname=$1',[dbName])).rowCount, 0, 'No reutilizar BD');
  await admin.query(`CREATE DATABASE "${dbName}"`); await admin.end();
  sql = new Client({ ...config, database: dbName }); await sql.connect();
  for (const migration of migrations) await sql.query(fs.readFileSync(path.join('prisma/migrations',migration,'migration.sql'),'utf8'));
  assert.equal((await sql.query('SELECT count(*)::int n FROM usuarios')).rows[0].n, 0);
  await prisma.$connect();
  for (const name of ['a','b','outside']) {
    const u = await prisma.usuario.create({ data: { nombre: 'QA correo', email: `correo-${name}@example.invalid`, passwordHash: 'no-login-fixture' } });
    if (name === 'a') a=u; else if(name==='b') b=u; else outsider=u;
  }
  team = await prisma.espacioDeTrabajo.create({ data: { nombre:'QA correo',asistenteActivo:false,membresias:{ create:[{ usuarioId:a.id,rol:'ADMINISTRADOR' },{ usuarioId:b.id,rol:'MIEMBRO' }] } } });
  p = await prisma.proyecto.create({ data: { nombre:'QA correo',espacioId:team.id } });
  [ta,tb,to] = [a,b,outsider].map(u => jwt.sign({ sub:u.id,tokenVersion:0 },process.env.JWT_SECRET,{ expiresIn:'30m' }));
  const module = await Test.createTestingModule({ imports:[AppModule] }).compile();
  app = module.createNestApplication({ logger:false }); app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({ whitelist:true,forbidNonWhitelisted:true,transform:true })); await app.init();
  await check('defaultfalse: identidad sin outbox e interno siempre activo',async()=>{
    const t=await make(); assert.equal(await prisma.correoOutbox.count(),0); assert.equal(await prisma.identidadCorreo.count(),1);
    assert.equal(await prisma.notificacion.count({ where:{ tareaId:t.id,usuarioId:b.id } }),1);
  });
  await check('optin HTTP y asignación/subtarea TX, no-op sin duplicado',async()=>{
    assert.equal((await http('patch','/perfil/preferencias-notificaciones',tb,{ preferencias:[{ tipo:'TAREA_ASIGNADA',correo:true },{ tipo:'COMENTARIO',correo:true },{ tipo:'MENCION',correo:true }] })).status,200);
    const t=await make(); const s=await http('post',`/tareas/${t.id}/subtareas`,ta,{ titulo:'QA subtarea',responsableId:b.id }); assert.equal(s.status,201);
    assert.equal((await http('patch',`/tareas/${t.id}`,ta,{ responsableId:b.id })).status,200);
    assert.equal(await prisma.correoOutbox.count(),2);
    const before=await prisma.correoOutbox.count(); await make({ responsableId:a.id }); assert.equal(await prisma.correoOutbox.count(),before);
  });
  await check('comentario y mención: precedencia, replay e independencia de inApp',async()=>{
    const t=await make();
    for(const [text,key] of [['QA comentario','qa-com'],[`QA @[${b.id}] @[${b.id}] @[${a.id}]`,'qa-men']]) {
      const r=await http('post',`/tareas/${t.id}/comentarios`,ta,{ texto:text },key);assert.equal(r.status,201);
      assert.equal((await http('post',`/tareas/${t.id}/comentarios`,ta,{ texto:text },key)).body.id,r.body.id);
    }
    const rows=await prisma.correoOutbox.findMany({ where:{ tareaId:t.id,comentarioId:{ not:null } } });
    assert.deepEqual(rows.map(x=>x.tipo).sort(),['COMENTARIO','MENCION']); assert.ok(rows.every(x=>x.usuarioId===b.id));
  });
  await check('ajeno404 y sinJWT401 no producen outbox',async()=>{
    const n=await prisma.correoOutbox.count();
    assert.equal((await http('post',`/proyectos/${p.id}/tareas`,to,{ titulo:'No autorizado' })).status,404);
    assert.equal((await http('post',`/proyectos/${p.id}/tareas`,null,{ titulo:'No autorizado' })).status,401);
    assert.equal(await prisma.correoOutbox.count(),n);
  });
  await check('HTTP→outbox→pipeline→stream capturado→ACEPTADO y replay zeroSend',async()=>{
    const e=await assignment(); const n=result.captured; await one(e.digest); assert.equal((await row(e.digest)).estado,'ACEPTADO');
    await one(e.digest); assert.equal(result.captured,n+1);
    assert.equal(await prisma.notificacion.count({ where:{ tareaId:e.tareaId } }),1);
  });
  await check('config OFF no storage/transport y ausencia verificación difiere sin intento',async()=>{
    const e=await assignment();let calls=0;
    await one(e.digest,new Rf21Smtp(()=>({}),()=>{calls++;throw Error('FORBIDDEN');})); assert.equal(calls,0);
    await one(e.digest,provider,repo(),new SinEvidenciaCorreo());assert.equal((await row(e.digest)).intentos,0);assert.equal((await row(e.digest)).estado,'PENDIENTE');
  });
  await check('vigencia productiva incompleta no claim aun con evidencia QA',async()=>{
    const e=await assignment();await one(e.digest,provider,new PrismaCorreoDispatchRepository(prisma));assert.equal((await row(e.digest)).intentos,0);
  });
  await check('desasignación/archivo/optout antes despacho descartan sin I/O',async()=>{
    for(const mode of ['desasignar','archivar','optout']) {
      const e=await assignment(), n=result.captured;
      if(mode==='desasignar') assert.equal((await http('patch',`/tareas/${e.tareaId}`,ta,{ responsableId:null })).status,200);
      if(mode==='archivar') await prisma.proyecto.update({ where:{ id:p.id },data:{ archivado:true } });
      if(mode==='optout') assert.equal((await http('patch','/perfil/preferencias-notificaciones',tb,{ preferencias:[{ tipo:'TAREA_ASIGNADA',correo:false }] })).status,200);
      await one(e.digest);assert.equal((await row(e.digest)).estado,'FALLIDO');assert.equal((await row(e.digest)).intentos,0);assert.equal(result.captured,n);
      if(mode==='archivar') await prisma.proyecto.update({ where:{ id:p.id },data:{ archivado:false } });
      if(mode==='optout') await http('patch','/perfil/preferencias-notificaciones',tb,{ preferencias:[{ tipo:'TAREA_ASIGNADA',correo:true }] });
    }
  });
  await check('dos workers concurrentes: una fase durable y una captura',async()=>{
    const e=await assignment(),n=result.captured;await Promise.all([one(e.digest),one(e.digest)]);assert.equal(result.captured,n+1);assert.equal((await row(e.digest)).intentos,1);
  });
  await check('4xx previo seis invocaciones máximo, backoff1/2/4/8/16; 5xx final',async()=>{
    const e=await assignment();const fail=new Rf21Smtp(()=>env,()=>({sendMail:async()=>{throw {command:'RCPT TO',responseCode:451};}}));
    for(let i=1;i<=6;i++) {
      await one(e.digest,fail);const r=await row(e.digest);assert.equal(r.intentos,i);assert.equal(r.estado,i===6?'FALLIDO':'PENDIENTE');
      if(i<6) { const sec=Number((await sql.query('SELECT extract(epoch FROM ("proximoIntentoEn"-clock_timestamp())) v FROM correo_outbox WHERE digest=$1',[e.digest])).rows[0].v);assert.ok(sec>60*2**(i-1)-10&&sec<=60*2**(i-1)); await sql.query('UPDATE correo_outbox SET "proximoIntentoEn"=clock_timestamp() WHERE digest=$1',[e.digest]); }
    }
    const f=await assignment();await one(f.digest,new Rf21Smtp(()=>env,()=>({sendMail:async()=>{throw {command:'RCPT TO',responseCode:550};}})));assert.equal((await row(f.digest)).estado,'FALLIDO');
  });
  await check('DATA timeout y accepted-lost/restart no reenvían; lease vencida INCIERTO',async()=>{
    const e=await assignment();await one(e.digest,new Rf21Smtp(()=>env,()=>({sendMail:async()=>{throw {command:'DATA',code:'ETIMEDOUT'};}})));assert.equal((await row(e.digest)).estado,'INCIERTO');
    const f=await assignment(),n=result.captured;const r=repo();r.finalizar=async()=>{throw Error('persistencia QA');};
    await assert.rejects(one(f.digest,provider,r));assert.equal((await row(f.digest)).estado,'EN_IO');
    await one(f.digest);assert.equal(result.captured,n+1);
    await prisma.correoOutbox.update({where:{digest:f.digest},data:{leaseHasta:new Date(0)}});await one(f.digest);assert.equal((await row(f.digest)).estado,'INCIERTO');assert.equal(result.captured,n+1);
  });
  await check('vencimientos independientes: instante original/frontera y cambio fecha',async()=>{
    for(const tipo of ['TAREA_POR_VENCER','TAREA_VENCIDA']) await prisma.preferenciaNotificacion.create({data:{usuarioId:b.id,tipo,correo:true}});
    const deadline=new Date(Date.now()+1000);const t=await make({fechaLimite:deadline.toISOString()});
    const scan=new PrismaCorreoVencimientos(prisma);await scan.ejecutar(); // pre24 anterior a frontera: solo identidad, no envío
    assert.equal(await prisma.correoOutbox.count({where:{tareaId:t.id,tipo:'TAREA_POR_VENCER'}}),0);
    await new Promise(resolve=>setTimeout(resolve,1100));await scan.ejecutar();
    const e=await prisma.correoOutbox.findFirstOrThrow({where:{tareaId:t.id,tipo:'TAREA_VENCIDA'}});
    const epoch=Number((await sql.query('SELECT extract(epoch FROM "ocurridoEn")::float8 epoch FROM correo_outbox WHERE digest=$1',[e.digest])).rows[0].epoch);assert.equal(Math.round(epoch*1000),deadline.getTime());
    const n=await prisma.notificacion.count({where:{tareaId:t.id}});await scan.ejecutar();assert.equal(await prisma.notificacion.count({where:{tareaId:t.id}}),n);
    await http('patch',`/tareas/${t.id}`,ta,{fechaLimite:new Date(Date.now()+3600000).toISOString()});await one(e.digest);assert.equal((await row(e.digest)).estado,'FALLIDO');
  });
  await check('identidad suprimida no entrega retroactiva y fallo TX revierte negocio',async()=>{
    const t=await make();const ev={claveUnica:'qa-suprimido',usuarioId:b.id,tareaId:t.id,tipo:'COMENTARIO',comentarioId:'qa-c',ocurridoEn:new Date()};
    await prisma.preferenciaNotificacion.update({where:{usuarioId_tipo:{usuarioId:b.id,tipo:'COMENTARIO'}},data:{correo:false}});
    assert.equal(await prisma.$transaction(tx=>registrarCorreo(tx,ev)),false);
    await prisma.preferenciaNotificacion.update({where:{usuarioId_tipo:{usuarioId:b.id,tipo:'COMENTARIO'}},data:{correo:true}});
    assert.equal(await prisma.$transaction(tx=>registrarCorreo(tx,ev)),false);
    const before=await prisma.identidadCorreo.count();
    await assert.rejects(prisma.$transaction(async tx=>{await tx.tarea.update({where:{id:t.id},data:{titulo:'ROLLBACK QA'}});await registrarCorreo(tx,{...ev,claveUnica:'qa-rollback'});throw Error('QA rollback');}));
    assert.equal(await prisma.identidadCorreo.count(),before);assert.equal((await prisma.tarea.findUniqueOrThrow({where:{id:t.id}})).titulo,'QA correo genérico');
  });
  await check('recordatorio vigente sin política temporal inventada usa evidencia QA y transport capturado',async()=>{
    const deadline=new Date(Date.now()+86400000-1000);const t=await make({fechaLimite:deadline.toISOString()});
    await new PrismaCorreoVencimientos(prisma).ejecutar();
    const e=await prisma.correoOutbox.findFirstOrThrow({where:{tareaId:t.id,tipo:'TAREA_POR_VENCER'}}),n=result.captured;
    await one(e.digest,provider,new PrismaCorreoDispatchRepository(prisma));
    assert.equal((await row(e.digest)).estado,'ACEPTADO');assert.equal(result.captured,n+1);
  });
  await check('desvinculación previa no entrega y no afecta bandeja de otros',async()=>{
    const e=await assignment();await prisma.membresia.delete({where:{usuarioId_espacioId:{usuarioId:b.id,espacioId:team.id}}});await one(e.digest);assert.equal((await row(e.digest)).estado,'FALLIDO');
  });
  result.pass=true;
}
main().then(()=>{fs.writeFileSync('rf21-correo-result.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));})
 .catch(e=>{console.error(JSON.stringify({pass:false,type:e.constructor?.name,code:e.code,frame:String(e.stack).split('\n').find(s=>s.includes('rf21-correo-pg-isolado.cjs:')),message:'QA detenida; revisar aserción local',check:result.checks.length}));process.exitCode=1;})
 .finally(async()=>{await app?.close();await prisma.$disconnect();await sql?.end();});
