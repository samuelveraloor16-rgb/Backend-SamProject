'use strict';
// No migrator global. --check es sólo lectura; --apply acepta exclusivamente este DDL revisado.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Client } = require('pg');
const root = path.resolve(__dirname, '..');
const sandbox = path.join(root, '.expo-go-sandbox-b679e217');
const reportPath = path.join(sandbox, 'operacion-mvp-migration.json');
const sqlPath = path.join(root, 'prisma/migrations/20261206120000_operacion_global_mvp/migration.sql');
const tablas = ['operadores_global_mvp', 'capacidades_operador_mvp', 'factores_totp_mvp', 'sesiones_operacion_mvp', 'contextos_desafio_mvp', 'auditoria_operacion_mvp', 'limites_intentos_mvp'];
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
async function catalogo(db) {
  const cols = (await db.query("SELECT table_name,column_name,data_type,is_nullable,column_default FROM information_schema.columns WHERE table_schema='public' AND table_name=ANY($1) ORDER BY 1,2", [tablas])).rows;
  const constraints = (await db.query("SELECT conrelid::regclass::text tabla,conname,pg_get_constraintdef(oid) def FROM pg_constraint WHERE conrelid IN (SELECT oid FROM pg_class WHERE relname=ANY($1) AND relnamespace='public'::regnamespace) ORDER BY 1,2", [tablas])).rows;
  const indexes = (await db.query("SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public' AND tablename=ANY($1) ORDER BY 1,2", [tablas])).rows;
  const triggers = (await db.query("SELECT tgname,pg_get_triggerdef(oid) def FROM pg_trigger WHERE tgrelid='auditoria_operacion_mvp'::regclass AND NOT tgisinternal ORDER BY 1")).rows;
  const functions = (await db.query("SELECT pg_get_functiondef('operacion_mvp_auditoria_inmutable()'::regprocedure) def")).rows;
  return sha(JSON.stringify({cols,constraints,indexes,triggers,functions}));
}
async function conteos(db) {
  const ts = (await db.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY 1")).rows;
  const out = {};
  for (const {tablename:t} of ts) if(!tablas.includes(t)) out[t] = (await db.query('SELECT count(*)::text n FROM public."'+t.replaceAll('"','""')+'"')).rows[0].n;
  return out;
}
async function main() {
  const mode = process.argv[2]; if (!['--check','--apply'].includes(mode)||process.argv.length!==3) throw Error('ARGUMENTOS');
  const sql = fs.readFileSync(sqlPath,'utf8'); const sqlSha256=sha(sql);
  if(sqlSha256!=='c875836fb836428a84a0e37a574219af75cde3070f0910d7d400e6d76878dd62') throw Error('SQL_NO_REVISADO');
  const creds=JSON.parse(fs.readFileSync(path.join(sandbox,'private/credentials.json'),'utf8'));
  if(creds.host!=='127.0.0.1'||creds.port!==55432||typeof creds.bootstrap?.user!=='string'||typeof creds.bootstrap?.password!=='string') throw Error('FORMATO_BOOTSTRAP');
  const db=new Client({host:creds.host,port:creds.port,user:creds.bootstrap.user,password:creds.bootstrap.password,database:'samproject_expo',connectionTimeoutMillis:5000});
  let etapa='conexion';
  try {
    await db.connect(); etapa='identidad';
    await db.query('BEGIN READ ONLY');
    const destino=(await db.query("SELECT host(inet_server_addr()) host,inet_server_port() port,current_database() db,(SELECT oid::int FROM pg_database WHERE datname=current_database()) oid,(SELECT system_identifier::text FROM pg_control_system()) system_identifier,current_setting('data_directory') data_directory")).rows[0];
    if(destino.host!=='127.0.0.1'||destino.port!==55432||destino.db!=='samproject_expo'||destino.oid!==24577||destino.system_identifier!=='7714437010241724400'||path.resolve(destino.data_directory)!==path.resolve(sandbox,'postgres-data')) throw Error('IDENTIDAD_DISTINTA');
    etapa='inventario'; const antes=await conteos(db);
    const presentes=(await db.query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename=ANY($1) ORDER BY 1",[tablas])).rows.map(r=>r.tablename);
    const previo=fs.existsSync(reportPath)?JSON.parse(fs.readFileSync(reportPath,'utf8')):null;
    let catalogoSha256=null;
    if(presentes.length){
      if(presentes.length!==7)throw Error('DDL_PARCIAL');
      catalogoSha256=await catalogo(db);
      const legadoRevisado = previo?.estado==='APLICADA' && previo.sha256===sqlSha256 && catalogoSha256==='579c0ea0e2aa643bc8027690fbef08f1ee8ff77b168e8a137ee46827a9fc8682';
      const actualVerificado=previo?.sqlSha256===sqlSha256 && previo?.catalogoSha256===catalogoSha256 && ['APLICADA','NO_OP_VERIFICADO'].includes(previo?.estado);
      if(mode==='--apply'&&!legadoRevisado&&!actualVerificado)throw Error('NO_OP_NO_ACREDITADO');
    }
    await db.query('COMMIT');
    const base={fecha:new Date().toISOString(),sqlSha256,destino,tablas,antes,presentes};
    if(mode==='--check'){const evidencia={...base,estado:'IDENTIDAD_VERIFICADA',catalogoSha256};fs.writeFileSync(path.join(sandbox,'operacion-mvp-preflight.json'),JSON.stringify(evidencia,null,2)); console.log(JSON.stringify(evidencia));return;}
    etapa='apply';
    if(!presentes.length){
      await db.query('BEGIN');try {await db.query(sql);await db.query('COMMIT');}catch(e){await db.query('ROLLBACK');throw e;}
      catalogoSha256=await catalogo(db);
    }
    const despues=await conteos(db);
    const evidencia={...base,despues,catalogoSha256,estado:presentes.length?'NO_OP_VERIFICADO':'APLICADA',aplicadaEnEstaEjecucion:!presentes.length,aplicacionPrevia:previo?.completadaEn??previo?.aplicacionPrevia??null,negocioSinCambios:JSON.stringify(antes)===JSON.stringify(despues)};
    fs.writeFileSync(reportPath,JSON.stringify(evidencia,null,2));console.log(JSON.stringify(evidencia));
  } catch(e) {console.error(JSON.stringify({etapa,categoria:e.constructor.name,sqlstate:/^[0-9A-Z]{5}$/.test(e.code||'')?e.code:null,causa:/^[A-Z_]+$/.test(e.message)?e.message:'ERROR_SANEADO'}));process.exitCode=1;}
  finally {await db.end();}
}
main().catch(()=>{console.error('ERROR_CONFIGURACION_SANEADO');process.exitCode=1;});
