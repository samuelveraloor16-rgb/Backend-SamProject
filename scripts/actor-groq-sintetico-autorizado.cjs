'use strict';
// Una ejecución deliberada: actor/proyecto propios exclusivamente sintéticos.
// No persistir ni imprimir credenciales, JWT, identificadores, respuestas o errores.
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { conectar } = require('./asistente-local-sandbox.cjs');
const base='http://192.168.11.110:3007/api/v1';
async function main(){
  const guard=await conectar(); await guard.client.end();
  // Se reclama antes del primer POST: un fallo incierto nunca crea otro actor.
  const marker=path.resolve(__dirname,'../.artifacts/actor-groq-sintetico-unico.marker');
  fs.closeSync(fs.openSync(marker,'wx',0o600));
  const tag=randomBytes(12).toString('hex');
  const email=`samproject-sintetico-${tag}@example.invalid`;
  const contrasena=`S7${randomBytes(24).toString('hex')}`;
  const out={identidadSandbox:true,consentimientoPruebaExplicito:true,enviosInferencia:0};
  let jwt;
  async function request(method,path,body){
    const headers={'content-type':'application/json'}; if(jwt)headers.authorization=`Bearer ${jwt}`;
    const r=await fetch(base+path,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(8000)});
    let data; try{data=await r.json();}catch{data=null;} return {status:r.status,data};
  }
  let r=await request('POST','/auth/registro',{nombre:'Actor sintético prueba',email,contrasena});out.registro=r.status;
  if(r.status!==201||typeof r.data?.accessToken!=='string')throw Object.assign(Error('REGISTRO_NO_CONFIRMADO'),{out});
  jwt=r.data.accessToken;
  r=await request('GET','/espacios');out.espacios=r.status;
  const spaces=r.data?.datos;if(r.status!==200||!Array.isArray(spaces)||spaces.length!==1||!spaces[0].esPersonal||typeof spaces[0].id!=='string')throw Object.assign(Error('ESPACIO_NO_CONFIRMADO'),{out});
  const space=spaces[0];
  r=await request('GET',`/espacios/${encodeURIComponent(space.id)}/proyectos`);out.proyectosAntes=r.status;
  if(r.status!==200||!Array.isArray(r.data?.datos)||r.data.datos.length!==0)throw Object.assign(Error('PROYECTOS_NO_VACIOS'),{out});
  r=await request('POST',`/espacios/${encodeURIComponent(space.id)}/proyectos`,{nombre:'Proyecto sintético prueba'});out.proyecto=r.status;
  if(r.status!==201||typeof r.data?.id!=='string')throw Object.assign(Error('PROYECTO_NO_CONFIRMADO'),{out});
  // La instrucción del usuario autoriza explícitamente aceptación de prueba del actor sintético propio.
  r=await request('POST','/asistente/consentimiento',{version:'groq-aviso-v1.0'});out.consentimiento=r.status;out.aceptado=r.data?.aceptado===true;
  if(r.status!==200||!out.aceptado)throw Object.assign(Error('CONSENTIMIENTO_NO_CONFIRMADO'),{out});
  r=await request('GET','/asistente/consumo');out.consumo=r.status;
  if(r.status===200){out.disponible=r.data?.invocacionDisponible===true;out.motivo=['PROVEEDOR_OFF','PRESUPUESTO_AGOTADO','ADMISION_LOCAL_POSIBLE','ADMISION_LOCAL_NO_DISPONIBLE'].includes(r.data?.motivo)?r.data.motivo:'NO_RECONOCIDO';
    const c=r.data?.consultas,t=r.data?.tokens;out.consultas={limite:c?.limite,consumidas:c?.consumidas,saldoEfectivo:c?.saldoEfectivo};
    out.tokens={limiteUsuarioDia:t?.limiteUsuarioDia,cargadosOReservados:t?.cargadosOReservados,realesConfirmados:t?.realesConfirmados,totalReal:t?.totalReal,incertidumbre:t?.incertidumbre,pendientesOInciertas:t?.pendientesOInciertas};}
  console.log(JSON.stringify(out));
}
main().catch(e=>{console.log(JSON.stringify({...(e.out??{}),error:['REGISTRO_NO_CONFIRMADO','ESPACIO_NO_CONFIRMADO','PROYECTOS_NO_VACIOS','PROYECTO_NO_CONFIRMADO','CONSENTIMIENTO_NO_CONFIRMADO'].includes(e.message)?e.message:'FALLO_CONTROLADO'}));process.exitCode=1;});
