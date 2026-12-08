'use strict';
// Solo fixture autorizado. Contraseña/JWT viven únicamente en esta memoria.
// El pipe acepta comandos fijos, nunca texto, credenciales, IDs ni rutas externas.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),crypto=require('node:crypto');
const {conectar,verificarDestino}=require('./asistente-local-sandbox.cjs');
const pipe='\\\\.\\pipe\\samproject-groq-e2e-fixture-20261208-v2';
const root=path.resolve(__dirname,'..'), marker=path.join(root,'.artifacts/groq-e2e-fixture-v2.marker');
const telemetry=path.join(root,'.expo-go-sandbox-b679e217/private/groq-etapas.jsonl');
const base='http://192.168.11.110:3007/api/v1';
const allowed=new Set(['INICIO','CUOTA_OK','CUOTA_ERROR','TOKENIZACION_OK','TOKENIZACION_ERROR','TOKENIZACION_RECHAZADA','ENVIO_INICIADO','HTTP_200','HTTP_400','HTTP_401','HTTP_403','HTTP_429','HTTP_500','HTTP_503','HTTP_POLITICA_RECHAZADA','TRANSPORTE_ERROR','GROQ_ERROR_INVALID_REQUEST','GROQ_ERROR_TIPO_OTRO','GROQ_FAILED_GENERATION_PRESENTE','GROQ_ERROR_JSON_INVALIDO','GROQ_ERROR_LECTURA_NO_DISPONIBLE','GROQ_PARAM_MODEL','GROQ_PARAM_MESSAGES','GROQ_PARAM_TOOLS','GROQ_PARAM_TOOL_CHOICE','GROQ_PARAM_RESPONSE_FORMAT','GROQ_PARAM_MAX_COMPLETION_TOKENS','GROQ_PARAM_REASONING_EFFORT','GROQ_PARAM_INCLUDE_REASONING','GROQ_PARAM_PARALLEL_TOOL_CALLS','GROQ_PARAM_OTRO','USAGE_VALIDO','USAGE_INVALIDO','USAGE_EXCEDE','CONSULTA_OK','CONSULTA_503']);
let jwt,project,locked=false,attempt=0;
async function request(method,p,body){
  const headers={'content-type':'application/json'};if(jwt)headers.authorization=`Bearer ${jwt}`;
  const r=await fetch(base+p,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(25000)});
  let data=null;try{data=await r.json();}catch{}return {status:r.status,data};
}
async function ledger(){const {client:c}=await conectar();try{
  await c.query('BEGIN READ ONLY');await verificarDestino(c);
  const rows=(await c.query(`SELECT id,estado,tokens,"inputReal","outputReal",md5(row_to_json(t)::text) huella FROM public.asistente_reservas_local t`)).rows;
  const r=(await c.query(`SELECT (SELECT tokens FROM public.asistente_tokens_dia_local WHERE ambito='GLOBAL' AND clave='*' AND "diaUTC"=(clock_timestamp() AT TIME ZONE 'UTC')::date) global,
    (SELECT "cuarentenaSegundos" FROM public.asistente_politica_groq WHERE id=1) cuarentena,
    count(*) FILTER(WHERE "creadaEn">clock_timestamp()-interval '75 seconds')::int minuto,
    coalesce(sum(tokens) FILTER(WHERE "creadaEn">clock_timestamp()-interval '75 seconds'),0)::int tokensminuto,
    count(*) FILTER(WHERE "creadaEn">clock_timestamp()-interval '24 hours 15 seconds')::int dia,
    coalesce(sum(tokens) FILTER(WHERE "creadaEn">clock_timestamp()-interval '24 hours 15 seconds'),0)::int tokensdia FROM public.asistente_reservas_local`)).rows[0];
  await c.query('ROLLBACK');return {rows,global:Number(r.global??0),cuarentena:r.cuarentena,minuto:r.minuto,tokensminuto:r.tokensminuto,dia:r.dia,tokensdia:r.tokensdia};
}finally{await c.end();}}
function etapasSince(n){try{const buf=fs.readFileSync(telemetry);return buf.subarray(n).toString('utf8').split('\n').map(x=>{try{return JSON.parse(x).etapa}catch{return null}}).filter(x=>allowed.has(x));}catch{return [];}}
async function init(){
  if(jwt)throw Error('YA_INICIADO');
  const guard=await conectar();await guard.client.end();
  fs.closeSync(fs.openSync(marker,'wx',0o600));
  const tag=crypto.randomBytes(12).toString('hex'), password='S7'+crypto.randomBytes(24).toString('hex');
  const out={consentimientoPruebaExplicito:true};
  let r=await request('POST','/auth/registro',{nombre:'Actor sintético prueba',email:`samproject-sintetico-${tag}@example.invalid`,contrasena:password});out.registro=r.status;
  if(r.status!==201||typeof r.data?.accessToken!=='string')return {...out,error:'REGISTRO_NO_CONFIRMADO'};
  jwt=r.data.accessToken;r=await request('GET','/espacios');out.espacios=r.status;
  if(r.status!==200||r.data?.datos?.length!==1||!r.data.datos[0].esPersonal)return {...out,error:'ESPACIO_NO_CONFIRMADO'};
  const space=r.data.datos[0].id;r=await request('GET',`/espacios/${encodeURIComponent(space)}/proyectos`);out.proyectosAntes=r.status;
  if(r.status!==200||r.data?.datos?.length!==0)return {...out,error:'PROYECTOS_NO_VACIOS'};
  r=await request('POST',`/espacios/${encodeURIComponent(space)}/proyectos`,{nombre:'Proyecto sintético prueba'});out.proyecto=r.status;
  if(r.status!==201||typeof r.data?.id!=='string')return {...out,error:'PROYECTO_NO_CONFIRMADO'};
  project=r.data.id;r=await request('POST','/asistente/consentimiento',{version:'groq-aviso-v1.0'});out.consentimiento=r.status;out.aceptado=r.data?.aceptado===true;
  if(r.status!==200||!out.aceptado)return {...out,error:'CONSENTIMIENTO_NO_CONFIRMADO'};
  r=await request('GET',`/proyectos/${encodeURIComponent(project)}/metricas`);out.metricasHttp=r.status;
  if(r.status===200)out.metricas={total:r.data.total,hechas:r.data.hechas,trabajoPendiente:r.data.trabajoPendiente,progreso:r.data.progreso};
  r=await request('GET','/asistente/consumo');out.consumoHttp=r.status;out.disponible=r.data?.invocacionDisponible===true;out.motivo=r.data?.motivo;
  out.consultas=r.data?.consultas;out.tokens=r.data?.tokens;return out;
}
async function send(){
  if(!jwt||!project)throw Error('ACTOR_NO_DISPONIBLE');
  if(attempt!==0)throw Error('SIN_SEGUNDO_INTENTO');
  const c=await request('GET','/asistente/consumo');const before=await ledger();
  const status={consumoHttp:c.status,disponible:c.data?.invocacionDisponible===true,motivo:c.data?.motivo,consultasAntes:c.data?.consultas,tokensAntes:c.data?.tokens,
    globalAntes:before.global,rates:{minuto:before.minuto,tokensMinuto:before.tokensminuto,dia:before.dia,tokensDia:before.tokensdia},cuarentena:before.cuarentena};
  if(c.status!==200||!status.disponible||before.cuarentena<300||before.global+2650>150000||before.tokensminuto+2650>8000||before.tokensdia+2650>200000||(before.minuto+1)*3>30||(before.dia+1)*3>1000)return {...status,error:'PREFLIGHT_NO_ADMITE'};
  attempt++;const offset=fs.existsSync(telemetry)?fs.statSync(telemetry).size:0;
  // Cada comando externo es una autorización separada; nunca reintento automático.
  let r;try{r=await request('POST',`/proyectos/${encodeURIComponent(project)}/asistente/consultas`,{pregunta:'¿Cuántas tareas hay en este proyecto y cuál es su progreso? Usa las métricas del proyecto.'});}
  catch{return {...status,intento:attempt,error:'HTTP_INCIERTO_NO_REINTENTAR',etapas:etapasSince(offset)};}
  const after=await ledger(),consumo=await request('GET','/asistente/consumo');
  const old=new Map(before.rows.map(x=>[x.id,x.huella]));const unchanged=before.rows.every(x=>after.rows.some(y=>y.id===x.id&&y.huella===x.huella));
  const fresh=after.rows.filter(x=>!old.has(x.id));
  return {...status,intento:attempt,http:r.status,respuestaSinteticaNoVacia:typeof r.data?.respuesta==='string'&&r.data.respuesta.length>0,
    respuestaContieneCero:typeof r.data?.respuesta==='string'&&/(?:\b0\b|\bcero\b)/i.test(r.data.respuesta),
    etapas:etapasSince(offset),historiaIntacta:unchanged,globalDespues:after.global,reservasNuevas:fresh.map(x=>({estado:x.estado,reservados:Number(x.tokens),input:x.inputReal===null?null:Number(x.inputReal),output:x.outputReal===null?null:Number(x.outputReal),refund:x.inputReal===null||x.outputReal===null?null:Number(x.tokens)-Number(x.inputReal)-Number(x.outputReal)})),
    consumoDespues:consumo.status===200?{consultas:consumo.data?.consultas,tokens:consumo.data?.tokens}:null};
}
const server=net.createServer(s=>{let data='';s.setTimeout(60000,()=>s.destroy());s.on('error',()=>{});s.on('data',async b=>{
  data+=b;if(data.length>64)return s.destroy();if(!data.includes('\n'))return;
  if(locked){s.end('{"error":"OCUPADO"}\n');return;}locked=true;
  try{const command=data.trim();let out;if(command==='init')out=await init();else if(command==='attempt')out=await send();else if(command==='status')out={actorDisponible:Boolean(jwt&&project),intentos:attempt};else if(command==='stop'){out={cerrado:true};setImmediate(()=>server.close());}else out={error:'COMANDO_DENEGADO'};s.end(JSON.stringify(out)+'\n');}
  catch{s.end('{"error":"OPERACION_NO_CONFIRMADA"}\n');}finally{locked=false;}
});});
server.on('error',()=>{process.exitCode=1;});server.listen(pipe);
