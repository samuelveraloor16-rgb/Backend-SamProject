'use strict';
// No start/listen, secreto ni .env. El único destino DB es el sandbox autorizado.
const path=require('node:path');
async function main(){
  if(process.argv.length!==3 || process.argv[2]!=='--preflight-local-off') throw new Error('OFF');
  const root=path.resolve(__dirname,'..');
  const {obtenerMedidorGroqLocal}=require(path.join(root,'.artifacts/groq-cierre/src/infraestructura/ia/tokenizer-groq-local.js'));
  const measure=obtenerMedidorGroqLocal();
  const m=await measure(JSON.stringify({model:'openai/gpt-oss-20b',messages:[{role:'user',content:'Prueba local sintética'}],max_completion_tokens:500}));
  const {conectar,verificarDestino}=require('./asistente-local-sandbox.cjs');const {client}=await conectar();
  try{await client.query('BEGIN READ ONLY');await verificarDestino(client);await client.query('ROLLBACK');}finally{await client.end();}
  process.stdout.write(JSON.stringify({registro:'OFF',egreso:'OFF',identidadSandboxVerificada:true,tokenizerLocalVerificado:m>0,
    dpapi:'NO_LEIDA',aviso:'groq-aviso-v1.0',jwt:'REUTILIZA_GUARD_Y_TOKENVERSION_B1',listoParaPublicar:false,
    pendiente:'IMPORT_AUTORIZADO_BOOTSTRAP_Y_HOST_DPAPI_SERVIDOR_NO_PROBE'})+'\n');
}
main().catch(()=>{process.stdout.write('PREPARACION_OFF_NO_ACREDITADA\n');process.exitCode=1;});
