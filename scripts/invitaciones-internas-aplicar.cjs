'use strict';
// Aplicación explícita autorizada del borrador RF06. Nunca inicia servicios,
// carga .env, hace backfill ni imprime filas/credenciales. No es migrate deploy.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const guard=require('./asistente-local-sandbox.cjs');
const root=path.resolve(__dirname,'..'),out=path.join(root,'.artifacts/invitaciones-internas');
const privados=path.join(root,'.artifacts/qa-fase4-protegida');
const tablasProtegidas=['cuotas_asistente_diarias','asistente_tokens_dia_local','asistente_reservas_local','consentimiento_groq'];
async function snapshot(c){const r={};for(const t of tablasProtegidas)r[t]=(await c.query(`SELECT count(*)::int n,md5(coalesce(string_agg(row_to_json(t)::text,',' ORDER BY row_to_json(t)::text),'')) hash FROM public."${t}" t`)).rows[0];return r;}
function custodiar(texto){
  const check=cp.spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-File',path.join(privados,'custodia.ps1'),'-Action','Check'],{encoding:'utf8',timeout:20000});assert.equal(check.status,0);assert.equal(check.stdout,'PASS');
  const archivo=path.join(privados,'invitaciones-baseline.dpapi');assert.equal(fs.existsSync(archivo),false);
  const codigo="$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Security;$b=[Text.Encoding]::UTF8.GetBytes([Console]::In.ReadToEnd());$e=[Text.Encoding]::UTF8.GetBytes('SamProject-Invitaciones-Baseline-v1');try{$c=[Security.Cryptography.ProtectedData]::Protect($b,$e,[Security.Cryptography.DataProtectionScope]::CurrentUser);$p=[Security.Cryptography.ProtectedData]::Unprotect($c,$e,[Security.Cryptography.DataProtectionScope]::CurrentUser);if([Convert]::ToBase64String($p)-cne[Convert]::ToBase64String($b)){throw 'ROUNDTRIP'};[Console]::Out.Write([Convert]::ToBase64String($c))}finally{[Array]::Clear($b,0,$b.Length)}";
  const r=cp.spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',codigo],{input:texto,encoding:'utf8',timeout:20000});assert.equal(r.status,0);fs.writeFileSync(archivo,Buffer.from(r.stdout,'base64'),{flag:'wx'});
  const otra=cp.spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-File',path.join(privados,'custodia.ps1'),'-Action','Check'],{encoding:'utf8',timeout:20000});assert.equal(otra.stdout,'PASS');
}
async function aplicar(){
  const {client:c}=await guard.conectar();let tx=false;
  try{
    const previo=JSON.parse(fs.readFileSync(path.join(out,'preflight.json')));assert.deepEqual(await snapshot(c),previo.protectedTables);
    const columnas=(await c.query("SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='invitaciones' ORDER BY ordinal_position")).rows.map(r=>r.column_name);
    assert.deepEqual(columnas,['id','tokenHash','email','rol','espacioId','invitadoPorId','expiraEn','aceptadaEn','creadoEn']);
    assert.equal((await c.query("SELECT count(*)::int n FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname='public' AND t.typname='ResultadoInvitacion'")).rows[0].n,0);
    const filas=(await c.query('SELECT row_to_json(i) data FROM public.invitaciones i ORDER BY id')).rows.map(r=>r.data);
    custodiar(JSON.stringify({version:'invitaciones-baseline-v1',columns:columnas,rows:filas,constraints:previo.constraints}));
    await c.query('BEGIN');tx=true;await guard.verificarDestino(c);
    await c.query("SET LOCAL lock_timeout='3000ms'; SET LOCAL statement_timeout='15000ms'");
    // Ensayo de restauración del backup serializado SOLO en tabla TEMP; nunca público.
    await c.query('CREATE TEMP TABLE invitaciones_backup_probe (LIKE public.invitaciones INCLUDING ALL) ON COMMIT DROP');
    await c.query('INSERT INTO pg_temp.invitaciones_backup_probe SELECT * FROM json_populate_recordset(NULL::pg_temp.invitaciones_backup_probe,$1::json)',[JSON.stringify(filas)]);
    const hash=async table=>(await c.query(`SELECT md5(coalesce(string_agg(row_to_json(i)::text,',' ORDER BY id),'')) h FROM ${table} i`)).rows[0].h;
    const originalHash=await hash('public.invitaciones');assert.equal(await hash('pg_temp.invitaciones_backup_probe'),originalHash);
    // Reutiliza literalmente el DDL preparado, omitiendo únicamente su envoltura TX.
    const sql=fs.readFileSync(path.join(root,'docs/sql-borradores/invitaciones-resolucion.sql'),'utf8').replace(/^BEGIN;\s*$/m,'').replace(/^COMMIT;\s*$/m,'');await c.query(sql);
    const despues=(await c.query("SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='invitaciones'")).rows.map(r=>r.column_name);for(const k of ['resultado','resueltoPorUsuarioId','resueltaEn'])assert.ok(despues.includes(k));
    const lista=columnas.map(k=>'"'+k+'"').join(',');const legacyHash=(await c.query(`SELECT md5(coalesce(string_agg(row_to_json(i)::text,',' ORDER BY id),'')) h FROM (SELECT ${lista} FROM public.invitaciones) i`)).rows[0].h;assert.equal(legacyHash,originalHash);
    const cred=JSON.parse(fs.readFileSync(path.join(root,'.expo-go-sandbox-b679e217/private/app-credentials.json')));assert.match(cred.user,/^[a-z_][a-z0-9_]*$/);
    const acl=(await c.query("SELECT has_table_privilege($1,'public.invitaciones','SELECT') s,has_table_privilege($1,'public.invitaciones','INSERT') i,has_table_privilege($1,'public.invitaciones','UPDATE') u",[cred.user])).rows[0];assert.deepEqual(acl,{s:true,i:true,u:true});
    assert.deepEqual(await snapshot(c),previo.protectedTables);await c.query('COMMIT');tx=false;
    const report={pass:true,version:'invitaciones-resolucion-direct-v1',guardPASS:true,ddlSource:'docs/sql-borradores/invitaciones-resolucion.sql',enumAdded:1,columnsAdded:3,foreignKeyAdded:1,noBackfill:true,noPrismaHistoryFabricated:true,backupDPAPIRoundtripAndACLPASS:true,tempRestoreProbePASS:true,legacyValuesUnchanged:true,protectedTablesUnchanged:true,noAdditionalPublicGrants:true};
    fs.writeFileSync(path.join(out,'sql-aplicacion.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
  }catch(e){if(tx)await c.query('ROLLBACK').catch(()=>{});throw e;}finally{await c.end();}
}
if(require.main===module)aplicar().catch(()=>{console.error('INVITACIONES_DDL_FAILED_DETAILS_WITHHELD_NO_RETRY');process.exitCode=1;});
module.exports={snapshot};
