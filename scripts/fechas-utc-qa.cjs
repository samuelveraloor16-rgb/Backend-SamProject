'use strict';
// Diagnóstico focal: SQL READ ONLY, dos sesiones QA DPAPI existentes. Como máximo
// una emisión interna si no hay pendiente entre esos actores en espacios fixture.
// No acepta/rechaza, modifica fechas, ejecuta recordatorios ni llama IA/SMTP.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const {conectar}=require('./asistente-local-sandbox.cjs');
const {ip}=require(path.join(root,'.expo-go-sandbox-b679e217/mvp-private-policy.cjs'));
let phase='GUARD',db;const report={};
function secret(actor){const file=actor==='A'?'.artifacts/qa-fase4-protegida/custodia.ps1':'scripts/qa-invitaciones-custodia.ps1';const run=action=>cp.spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-File',path.join(root,file),'-Action',action],{encoding:'utf8',timeout:20000});assert.equal(run('Check').stdout,'PASS');const r=run('Open');assert.equal(r.status,0);const s=JSON.parse(r.stdout);assert.equal(s.synthetic,true);assert.ok(s.email.endsWith('@example.invalid'));return s;}
async function api(token,method,route,body){const r=await fetch(`http://${ip}:3007/api/v1${route}`,{method,headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});assert.equal(r.status,method==='POST'&&route.includes('/espacios/')?201:200);return r.json();}
async function login(actor){const s=secret(actor),r=await api(null,'POST','/auth/login',{email:s.email,contrasena:s.contrasena});assert.ok(r.accessToken);return {id:r.usuario.id,email:s.email,token:r.accessToken};}
async function main(){
  db=(await conectar()).client;await db.query('BEGIN READ ONLY');
  report.clock=(await db.query(`SELECT current_setting('TimeZone') AS "databaseZone", to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "sqlUtc", floor(extract(epoch from clock_timestamp())*1000)::text AS "epochMs"`)).rows[0];
  const {PrismaClient}=require('@prisma/client'),{PrismaPg}=require('@prisma/adapter-pg');
  const prisma=new PrismaClient({adapter:new PrismaPg(JSON.parse(fs.readFileSync(path.join(root,'.expo-go-sandbox-b679e217/private/app-credentials.json')))),log:[]});
  try {
    const [clock]=await prisma.$transaction(async tx=>{await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');return tx.$queryRawUnsafe(`SELECT clock_timestamp() raw,clock_timestamp() AT TIME ZONE 'UTC' utc,floor(extract(epoch from clock_timestamp())*1000)::text epoch`);});
    const correctedMs=clock.utc.getTime(),sqlEpoch=Number(clock.epoch);assert.ok(Math.abs(correctedMs-sqlEpoch)<=1);
    const projected=new Date(correctedMs+604800000);
    const [roundtrip]=await prisma.$transaction(async tx=>{await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');return tx.$queryRaw`SELECT CAST(${projected} AS timestamp(3)) AS projected`;});
    assert.equal(roundtrip.projected.getTime()-correctedMs,604800000);
    report.prismaClock={rawDeltaMs:clock.raw.getTime()-sqlEpoch,correctedDeltaMs:correctedMs-sqlEpoch,correctedProjectionRoundtripTTLms:roundtrip.projected.getTime()-correctedMs,sqlReadOnly:true};
  }finally{await prisma.$disconnect();}
  const m=JSON.parse(fs.readFileSync(path.join(root,'.artifacts/qa-invitaciones-protegida/fixture.private.json'))),f=JSON.parse(fs.readFileSync(path.join(root,'.artifacts/qa-fase4-protegida/fixture.private.json')));
  assert.equal(m.synthetic,true);assert.equal(f.synthetic,true);
  const [A,B]=await Promise.all([login('A'),login('B')]);assert.equal(A.id,m.actors.A);assert.equal(B.id,m.actors.B);
  const spaces=[m.aceptacion,m.rechazo];
  phase='EXISTING_PENDING';
  const pend=(await db.query(`SELECT i.id FROM invitaciones i JOIN membresias ma ON ma."espacioId"=i."espacioId" AND ma."usuarioId"=$1 AND ma.rol='ADMINISTRADOR'
    WHERE i."espacioId"=ANY($3::text[]) AND i."invitadoPorId"=$1 AND lower(btrim(i.email))=$2 AND i.resultado='PENDIENTE' AND i."aceptadaEn" IS NULL AND i."resueltaEn" IS NULL AND i."expiraEn">(clock_timestamp() AT TIME ZONE 'UTC') ORDER BY i."creadoEn" DESC LIMIT 1`,[A.id,B.email,spaces])).rows[0];
  let id=pend?.id;report.createdOneInvitation=false;
  if(!id){
    assert.ok(process.argv.includes('--create-one-if-needed'),'Se requiere autorización explícita de emisión QA');
    assert.equal(fs.existsSync(path.join(root,'.artifacts/qa-invitaciones-protegida/fechas-fixture.private.json')),false);
    phase='ONE_AUTHORIZED_INTERNAL_INVITE';
    const members=(await db.query('SELECT "usuarioId",rol FROM membresias WHERE "espacioId"=$1',[m.rechazo])).rows;assert.ok(members.some(r=>r.usuarioId===A.id&&r.rol==='ADMINISTRADOR'));assert.ok(!members.some(r=>r.usuarioId===B.id));
    const before=Number((await db.query('SELECT floor(extract(epoch from clock_timestamp())*1000)::text ms')).rows[0].ms);
    const created=await api(A.token,'POST',`/espacios/${m.rechazo}/invitaciones`,{email:B.email});id=created.id;
    const after=Number((await db.query('SELECT ceil(extract(epoch from clock_timestamp())*1000)::text ms')).rows[0].ms);
    const issue=Date.parse(created.expiraEn)-604800000;report.issueClockBracketPASS=issue>=before-1&&issue<=after+1;report.createdOneInvitation=true;
    const privateFile=path.join(root,'.artifacts/qa-invitaciones-protegida/fechas-fixture.private.json');fs.writeFileSync(privateFile,JSON.stringify({synthetic:true,purpose:'UTC_DIAGNOSTIC',invitationId:id},null,2));
  }
  if(!fs.existsSync(path.join(root,'.artifacts/qa-invitaciones-protegida/fechas-fixture.private.json')))fs.writeFileSync(path.join(root,'.artifacts/qa-invitaciones-protegida/fechas-fixture.private.json'),JSON.stringify({synthetic:true,purpose:'UTC_DIAGNOSTIC',invitationId:id},null,2));
  phase='TWO_SESSIONS_SQL_EPOCH';
  const readList=async(actor,kind)=>{let page=1;while(page<=10){const r=await api(actor.token,'GET',`/invitaciones/${kind}?page=${page}&pageSize=100`);const row=r.datos.find(x=>x.id===id);if(row)return row;if(page>=r.meta.totalPaginas)break;page++;}throw Error('FIXTURE_NOT_LISTED');};
  const [sent,received]=await Promise.all([readList(A,'enviadas'),readList(B,'recibidas')]);
  const fields=['creadoEn','expiraEn'];const expressions=fields.map(k=>`floor(extract(epoch from ("${k}" AT TIME ZONE 'UTC'))*1000)::text AS "${k}"`).join(',');
  const sql=(await db.query(`SELECT ${expressions} FROM invitaciones WHERE id=$1`,[id])).rows[0];
  report.invitation={};for(const k of fields){assert.match(sent[k],/Z$/);assert.equal(received[k],sent[k]);assert.equal(Date.parse(sent[k]),Number(sql[k]));report.invitation[k]={iso:sent[k],epochMs:Number(sql[k]),bothSessionsAndSQLAgree:true};}
  const duration=Number(sql.expiraEn)-Number(sql.creadoEn);report.invitation.durationFromCreatedMs=duration;report.invitation.ttlMs=604800000;report.invitation.ttlFromCreatedWithin10s=Math.abs(duration-604800000)<10000;
  report.invitation.guayaquil=new Intl.DateTimeFormat('es-EC',{timeZone:'America/Guayaquil',dateStyle:'short',timeStyle:'long'}).format(new Date(sent.creadoEn));
  // Otros campos: únicamente proyecto/tareas ya existentes de la fixture QA A.
  phase='EXISTING_QA_PROJECT_TASKS';
  const project=(await db.query('SELECT "espacioId" FROM proyectos WHERE id=$1',[f.project])).rows[0];assert.equal(project.espacioId,f.space);
  const p=await api(A.token,'GET',`/proyectos/${f.project}`);
  const compare=async(table,id,fields,data)=>{const sql=(await db.query(`SELECT ${fields.map(k=>`floor(extract(epoch from ("${k}" AT TIME ZONE 'UTC'))*1000)::text AS "${k}"`).join(',')} FROM ${table} WHERE id=$1`,[id])).rows[0];const r={};for(const k of fields){if(sql[k]===null){assert.equal(data[k],null);r[k]='null';}else{assert.match(data[k],/Z$/);assert.equal(Date.parse(data[k]),Number(sql[k]));r[k]='SQL_API_EPOCH_EQUAL';}}return r;};
  report.project=await compare('proyectos',f.project,['fechaInicio','fechaFin','creadoEn','actualizadoEn'],p);
  report.tasks=[];for(const id of f.tasks){const row=(await db.query('SELECT "proyectoId","tareaPadreId" FROM tareas WHERE id=$1',[id])).rows[0];assert.equal(row.proyectoId,f.project);const t=await api(A.token,'GET',`/tareas/${id}`);report.tasks.push({subtask:row.tareaPadreId!==null,fields:await compare('tareas',id,['fechaLimite','fechaFinalizacion','creadoEn','actualizadoEn'],t)});}
  report.columnTypes=(await db.query(`SELECT table_name,column_name,data_type,datetime_precision FROM information_schema.columns WHERE table_schema='public' AND ((table_name='invitaciones' AND column_name=ANY($1::text[])) OR (table_name='tareas' AND column_name=ANY($2::text[])) OR (table_name='proyectos' AND column_name=ANY($3::text[]))) ORDER BY table_name,column_name`,[fields,['fechaLimite','fechaFinalizacion','creadoEn','actualizadoEn'],['fechaInicio','fechaFin','creadoEn','actualizadoEn']])).rows;
  await db.query('ROLLBACK');report.pass=true;report.passMeaning='SQL/API epoch agreement and corrected read-only clock projection; historical TTL is reported, not repaired';report.sqlReadOnly=true;report.authenticatedSessions=2;report.recordsDatesModified=0;report.restartsByThisRunner=0;report.phoneTimezoneNotVerified=true;
  fs.mkdirSync(path.join(root,'.artifacts/fechas-utc'),{recursive:true});fs.writeFileSync(path.join(root,'.artifacts/fechas-utc/qa.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}
main().catch(e=>{console.error(JSON.stringify({pass:false,phase,type:e.constructor?.name,sourceLine:Number(e.stack?.match(/fechas-utc-qa\.cjs:(\d+)/)?.[1])||undefined,actualNumber:typeof e.actual==='number'?e.actual:undefined,expectedNumber:typeof e.expected==='number'?e.expected:undefined,detailsWithheld:true,noAutomaticRetry:true}));process.exitCode=1;}).finally(async()=>{if(db){await db.query('ROLLBACK').catch(()=>{});await db.end();}});
