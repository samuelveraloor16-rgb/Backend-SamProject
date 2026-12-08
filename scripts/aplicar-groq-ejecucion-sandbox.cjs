'use strict';
// Migración focal: nunca toca filas históricas ni abre egreso.
const fs=require('node:fs');const path=require('node:path');
const {conectar,verificarDestino}=require('./asistente-local-sandbox.cjs');
const root=path.resolve(__dirname,'..');
async function main(){
  const {client}=await conectar();let begun=false;
  try{
    await client.query('BEGIN');begun=true;await verificarDestino(client);
    await client.query("SET LOCAL lock_timeout='1500ms'; SET LOCAL statement_timeout='5000ms'; SET LOCAL synchronous_commit=on");
    await client.query('LOCK TABLE public.cuotas_asistente_diarias, public.asistente_tokens_dia_local, public.asistente_reservas_local IN ACCESS EXCLUSIVE MODE');
    const pre=(await client.query(`SELECT
      (SELECT count(*)::int FROM pg_attribute WHERE attrelid='public.asistente_reservas_local'::regclass AND attname IN ('ejecucionPendiente','noAdmitirAntes') AND NOT attisdropped) columnas,
      (SELECT count(*)::int FROM public.asistente_reservas_local WHERE estado='RESERVADA') activas,
      EXISTS(SELECT 1 FROM public.asistente_reservas_local WHERE estado='INCIERTA' AND "creadaEn">clock_timestamp()-interval '24 hours 14 minutes') AS bloqueo_viejo,
      has_table_privilege('samapp_expo','public.asistente_reservas_local','SELECT,INSERT,UPDATE') permisos`)).rows[0];
    if(pre.columnas!==0||pre.activas!==0||!pre.bloqueo_viejo||!pre.permisos)throw Error('PRECONDICION_FALLIDA');
    const snapshot=async()=>JSON.stringify((await client.query(`SELECT
      (SELECT count(*)::int FROM public.asistente_reservas_local) n,
      md5(COALESCE((SELECT string_agg((to_jsonb(t)-'ejecucionPendiente'-'noAdmitirAntes')::text,',' ORDER BY id) FROM public.asistente_reservas_local t),'')) r,
      md5(COALESCE((SELECT string_agg(row_to_json(t)::text,',' ORDER BY ambito,clave,"diaUTC") FROM public.asistente_tokens_dia_local t),'')) b,
      md5(COALESCE((SELECT string_agg(row_to_json(t)::text,',' ORDER BY "usuarioId","diaUTC") FROM public.cuotas_asistente_diarias t),'')) c`)).rows[0]);
    const before=await snapshot();
    const backup=path.join(root,'.artifacts/groq-ejecucion-migracion-preflight.json');
    fs.writeFileSync(backup,JSON.stringify({identidadVerificada:true,columnasPrevias:0,activas:0,bloqueoAnterior:true,huellas:JSON.parse(before)})+'\n',{flag:'wx',mode:0o600});
    // Calificar explícitamente la tabla para excluir search_path manipulada.
    const sql=fs.readFileSync(path.join(root,'prisma/migrations/20261208170000_groq_ejecucion_pendiente/migration.sql'),'utf8')
      .replace('ALTER TABLE "asistente_reservas_local"','ALTER TABLE public."asistente_reservas_local"');
    if(!sql.includes('ALTER TABLE public."asistente_reservas_local"'))throw Error('DDL_NO_VERIFICADO');
    await client.query(sql);
    const post=(await client.query(`SELECT count(*)::int n, count(*) FILTER(WHERE "ejecucionPendiente" AND "noAdmitirAntes" IS NULL)::int conservadoras FROM public.asistente_reservas_local`)).rows[0];
    if(await snapshot()!==before||post.n!==post.conservadoras)throw Error('HISTORIA_MODIFICADA');
    await verificarDestino(client);await client.query('COMMIT');begun=false;
    console.log(JSON.stringify({identidadVerificada:true,migracionAplicada:true,reservas:post.n,historiaConservada:true,camposConservadores:post.conservadoras}));
  }catch{if(begun)try{await client.query('ROLLBACK');}catch{};throw Error('MIGRACION_NO_ACREDITADA');}
  finally{await client.end();}
}
main().catch(()=>{console.error('MIGRACION_NO_ACREDITADA');process.exitCode=1;});
