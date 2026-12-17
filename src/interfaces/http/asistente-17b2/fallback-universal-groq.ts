import { ServiceUnavailableException } from '@nestjs/common';
import type { PrismaService } from '../../../infraestructura/prisma/prisma.service';
import type { ConfigGroqPreparada } from '../../../infraestructura/ia/config-groq';
import type { FallbackUniversalPort, EvidenciaUniversal } from '../../../aplicacion/asistente/puertos-universal';
import { PrismaAccesoResumenProyecto } from '../../../infraestructura/repositorios/prisma-acceso-resumen-proyecto';
import { PrismaPresupuestoLocal } from '../../../infraestructura/repositorios/prisma-presupuesto-local';
import { ProveedorGroqChat } from '../../../infraestructura/ia/proveedor-groq-chat';
import { TransporteGroqHttps, verificarHeadersCuentaGroq } from '../../../infraestructura/ia/transporte-groq-https';
import { componerAsistente17A } from '../../../infraestructura/repositorios/componer-asistente-17a';
import { presentarRespuestaGroq } from '../../../aplicacion/asistente/presentar-respuesta-groq';
import { Guarda17A } from '../../../aplicacion/asistente/guarda-17a';
import { ConsentimientoGroq, bloquearConsentimientoVigente } from './consentimiento-groq';
import { VERSION_AVISO_GROQ } from './aviso-groq';

type Deps = {
  prisma:PrismaService;config:ConfigGroqPreparada;leerClave():string;
  medirEntradaExacta(cuerpo:string):Promise<number>;exigirEgresoPrivado():void;
  fallbackAutomatico():boolean;
};

function capturar(e:EvidenciaUniversal,nombre:string,raw:unknown) {
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return;
  const d=raw as {datos?:Array<{id?:unknown;tareaPadreId?:unknown;responsable?:{id?:unknown}|null}>;miembros?:Array<{id?:unknown}>;personas?:Array<{miembro?:{id?:unknown}}>};
  if(Array.isArray(d.datos))for(const t of d.datos)if(typeof t.id==='string'&&!e.tareas.some(x=>x.id===t.id))e.tareas.push({id:t.id,tareaPadreId:typeof t.tareaPadreId==='string'?t.tareaPadreId:null,responsableId:typeof t.responsable?.id==='string'?t.responsable.id:null});
  if(nombre==='obtener_resumen_proyecto'&&Array.isArray(d.miembros))e.miembros=d.miembros.flatMap(m=>typeof m.id==='string'?[m.id]:[]);
  if(nombre==='carga_por_persona'&&Array.isArray(d.personas))e.personas=d.personas.flatMap(p=>typeof p.miembro?.id==='string'?[p.miembro.id]:[]);
}

/** Adaptador remoto opcional del motor universal. No posee cuota de consultas,
 * conversación ni idempotencia: reutiliza la admisión durable universal. */
export function crearFallbackUniversalGroq(deps:Deps):FallbackUniversalPort {
  const acceso=new PrismaAccesoResumenProyecto(deps.prisma),consentimiento=new ConsentimientoGroq(deps.prisma),c=deps.config;
  // Deja margen al cierre/revalidación durable dentro del límite universal de 15 s.
  const deadline=Math.min(c.timeoutMs,12000);
  const preparacion={cuentaGroq:c.rateLimits,maxRoundtrips:c.maxRoundtrips,deadlineMs:deadline,porLlamada:true as const,
    verificarConsentimiento:bloquearConsentimientoVigente,egresoDisponible:()=>{try{deps.exigirEgresoPrivado();return true;}catch{return false;}}};
  return {async preparar(usuario,identidad,_alcance,proyecto,pregunta){
    if(!deps.fallbackAutomatico())return null;
    try{deps.exigirEgresoPrivado();}catch{return null;}
    let vigente:boolean;
    try{vigente=await consentimiento.vigente(usuario);}catch{throw new ServiceUnavailableException('Servicio no disponible');}
    if(!vigente)return{aclaracion:`La interpretación asistida requiere consentimiento explícito vigente (${VERSION_AVISO_GROQ}). Puedes revisarlo en /api/v1/asistente/consentimiento; no se consumió una consulta ni se enviaron datos.`,ejecutar:async()=>'',verificar:async()=>undefined};
    const guarda=new Guarda17A(identidad,acceso,proyecto.proyectoId,proyecto.espacioId,usuario);
    const verificar=async()=>{try{deps.exigirEgresoPrivado();if(!await consentimiento.vigente(usuario)||(await guarda.verificarActual()).ok!==true)throw new Error();}catch{throw new ServiceUnavailableException('Servicio no disponible');}};
    await verificar();
    const evidencia:EvidenciaUniversal={proyectoId:proyecto.proyectoId,espacioId:proyecto.espacioId,tareas:[],miembros:[],personas:[]};
    return {evidencia,verificar,ejecutar:async()=>{
      await verificar();
      const cuota=new PrismaPresupuestoLocal(deps.prisma,c.limites,preparacion,'CUOTA_EXTERNA');
      let input=0,output=0,reservaEntrada=0,envioIniciado=false,confirmada=false;
      let verificarLease:()=>void=()=>{throw new Error('LEASE_NO_ADQUIRIDO');};
      await cuota.reservar(usuario);
      try{
        const http=new TransporteGroqHttps({leerClave:deps.leerClave,exigirAutorizacion:deps.exigirEgresoPrivado,verificarLease:()=>verificarLease(),
          observarLimites:(estado,h)=>verificarHeadersCuentaGroq(c,estado,h),confirmarRespuestaTerminal:s=>cuota.confirmarRespuestaTerminal(s)});
        const proveedor=new ProveedorGroqChat({frontera:{enviar:async peticion=>{
          await verificar();
          return cuota.enviarConReserva(vigenteLease=>{verificarLease=vigenteLease;vigenteLease();envioIniciado=true;return http.enviar(peticion);},reservaEntrada);
        }},proyectoId:proyecto.proyectoId,deadlineMs:deadline,maxRoundtrips:c.maxRoundtrips,maxInputTokens:c.limites.inputPorLlamada,
          maxOutputTokens:c.limites.outputPorLlamada,medirEntradaExacta:deps.medirEntradaExacta,prepararLlamada:n=>{reservaEntrada=n;},vistaCompacta:true,
          registrarUso:u=>{cuota.confirmarUsoLlamada(u);input+=u.input;output+=u.output;}});
        const resultado=await componerAsistente17A(deps.prisma,identidad,acceso,{proyectoId:proyecto.proyectoId,espacioId:proyecto.espacioId,usuarioId:usuario},proveedor,
          {maxIteraciones:c.maxRoundtrips,deadlineTotalMs:deadline},presentarRespuestaGroq,(nombre,datos)=>capturar(evidencia,nombre,datos)).ejecutar(pregunta);
        if(!resultado.ok)throw new ServiceUnavailableException('Servicio no disponible');
        await verificar();confirmada=true;return resultado.datos.respuesta+(proveedor.avisoParcial()?`\n\n${proveedor.avisoParcial()}`:'');
      }finally{
        await cuota.finalizar(confirmada?{estado:'FINALIZADA',input,output}:envioIniciado?{estado:'INCIERTA'}:{estado:'CANCELADA'});
      }
    }};
  }};
}
