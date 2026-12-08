'use strict';
// Herramienta operativa sin secretos; mismo guard y locks que admisión.
const {conectar,verificarDestino}=require('./asistente-local-sandbox.cjs');
async function main(){
  if(process.argv.length!==3||!/^[1-9]\d*$/.test(process.argv[2]))throw Error('ARGUMENTO_INVALIDO');
  const segundos=Number(process.argv[2]);
  if(!Number.isSafeInteger(segundos)||segundos<300||segundos>86400)throw Error('RANGO_INVALIDO');
  const {client}=await conectar();let begun=false;
  try{
    await client.query('BEGIN');begun=true;await verificarDestino(client);
    await client.query("SET LOCAL lock_timeout='1500ms'; SET LOCAL statement_timeout='5000ms'; SET LOCAL synchronous_commit=on");
    await client.query('LOCK TABLE public.cuotas_asistente_diarias IN SHARE ROW EXCLUSIVE MODE');
    await client.query('LOCK TABLE public.asistente_tokens_dia_local, public.asistente_reservas_local IN SHARE ROW EXCLUSIVE MODE');
    const r=await client.query('UPDATE public.asistente_politica_groq SET "cuarentenaSegundos"=$1 WHERE id=1 RETURNING "cuarentenaSegundos"',[segundos]);
    if(r.rowCount!==1||r.rows[0].cuarentenaSegundos!==segundos)throw Error('CONFIG_NO_ACTUALIZADA');
    await verificarDestino(client);await client.query('COMMIT');begun=false;
    console.log(JSON.stringify({identidadVerificada:true,cuarentenaSegundos:segundos}));
  }catch{if(begun)try{await client.query('ROLLBACK');}catch{};throw Error('CONFIG_NO_ACREDITADA');}
  finally{await client.end();}
}
main().catch(()=>{console.error('CONFIG_NO_ACREDITADA');process.exitCode=1;});
