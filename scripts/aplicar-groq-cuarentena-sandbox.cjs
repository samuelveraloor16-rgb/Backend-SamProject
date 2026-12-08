'use strict';
// Solo sandbox fijado; no modifica filas de ledger. No admite argumentos externos.
const fs=require('node:fs'), path=require('node:path');
const {conectar,verificarDestino}=require('./asistente-local-sandbox.cjs');
async function main(){
  if(process.argv.length!==2)throw Error('ARGUMENTOS_DENEGADOS');
  const {client}=await conectar();let begun=false;
  try{
    await client.query('BEGIN');begun=true;await verificarDestino(client);
    await client.query("SET LOCAL lock_timeout='1500ms'; SET LOCAL statement_timeout='5000ms'; SET LOCAL synchronous_commit=on");
    await client.query('LOCK TABLE public.cuotas_asistente_diarias, public.asistente_tokens_dia_local, public.asistente_reservas_local IN ACCESS EXCLUSIVE MODE');
    const pre=(await client.query(`SELECT to_regclass('public.asistente_politica_groq') IS NULL AS ausente,
      (SELECT count(*)::int FROM public.asistente_reservas_local WHERE estado='RESERVADA') activas,
      (SELECT count(*)::int FROM public.asistente_reservas_local WHERE "creadaEn" IS NULL OR NOT isfinite("creadaEn")) fechas_imposibles,
      EXISTS(SELECT 1 FROM pg_roles WHERE rolname='samapp_expo') rol`)).rows[0];
    if(!pre.ausente||pre.activas!==0||!pre.rol)throw Error('PRECONDICION');
    const snapshot=async()=>JSON.stringify((await client.query(`SELECT
      (SELECT count(*)::int FROM public.asistente_reservas_local) n,
      md5(COALESCE((SELECT string_agg(row_to_json(t)::text,',' ORDER BY id) FROM public.asistente_reservas_local t),'')) r,
      md5(COALESCE((SELECT string_agg(row_to_json(t)::text,',' ORDER BY ambito,clave,"diaUTC") FROM public.asistente_tokens_dia_local t),'')) b,
      md5(COALESCE((SELECT string_agg(row_to_json(t)::text,',' ORDER BY "usuarioId","diaUTC") FROM public.cuotas_asistente_diarias t),'')) c`)).rows[0]);
    const before=await snapshot();
    await client.query('SET LOCAL search_path TO public, pg_catalog');
    await client.query(fs.readFileSync(path.join(__dirname,'../prisma/migrations/20261208190000_groq_cuarentena/migration.sql'),'utf8'));
    await client.query('REVOKE ALL ON public.asistente_politica_groq FROM PUBLIC');
    await client.query('GRANT SELECT ON public.asistente_politica_groq TO samapp_expo');
    const post=(await client.query(`SELECT "cuarentenaSegundos" segundos,
      has_table_privilege('samapp_expo','public.asistente_politica_groq','SELECT') lectura,
      has_table_privilege('samapp_expo','public.asistente_politica_groq','UPDATE') escritura FROM public.asistente_politica_groq WHERE id=1`)).rows[0];
    if(post?.segundos!==300||!post.lectura||post.escritura||await snapshot()!==before)throw Error('POSTCONDICION');
    await verificarDestino(client);await client.query('COMMIT');begun=false;
    console.log(JSON.stringify({identidadVerificada:true,segundos:300,ledgerConservado:true,lecturaApp:true,escrituraApp:false,fechasImposibles:pre.fechas_imposibles}));
  }catch{if(begun)try{await client.query('ROLLBACK');}catch{};throw Error('MIGRACION_NO_ACREDITADA');}
  finally{await client.end();}
}
main().catch(()=>{console.error('MIGRACION_NO_ACREDITADA');process.exitCode=1;});
