import * as https from 'node:https';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { Prisma } from '@prisma/client';
import { PrismaPresupuestoLocal } from '../../../infraestructura/repositorios/prisma-presupuesto-local';
import type { BaseCuota17C, TransaccionCuota17C } from '../../../infraestructura/repositorios/prisma-cuota-asistente-17c';
import { TransporteGroqHttps, GROQ_ENDPOINT } from '../../../infraestructura/ia/transporte-groq-https';
import { bloquearConsentimientoVigente } from './consentimiento-groq';
import { VERSION_AVISO_GROQ } from './aviso-groq';
jest.mock('node:https',()=>({request:jest.fn()}));
test('req.end se invoca dentro de transacción con consentimiento bloqueado, antes del commit doble',async()=>{
  const orden:string[]=[];
  const tx:TransaccionCuota17C={
    $executeRaw:async()=>1,
    $queryRaw:async<T>(s:Prisma.Sql)=>{
      if(s.text.includes('FROM consentimiento_groq')){expect(s.text).toContain('FOR SHARE');orden.push('lock');return [{version:VERSION_AVISO_GROQ}] as T;}
      return [{vigente:true}] as T;
    },
  };
  const db:BaseCuota17C={$transaction:async fn=>{orden.push('begin');const r=await fn(tx);orden.push('commit');return r;}};
  (https.request as jest.Mock).mockImplementation((_options,cb:(r:unknown)=>void)=>{
    const req=new EventEmitter() as EventEmitter & {end:(b:string)=>void;destroy:()=>void};
    req.destroy=()=>undefined;
    req.end=()=>{orden.push('end');queueMicrotask(()=>cb(Object.assign(Readable.from([Buffer.from('{}')]),{complete:true,statusCode:200,headers:{'content-type':'application/json'}})));};
    return req;
  });
  const cuota=new PrismaPresupuestoLocal(db,{consultasDia:10,tokensUsuarioDia:20000,tokensGlobalDia:150000,inputPorLlamada:2150,outputPorLlamada:500},
    {cuentaGroq:{rpm:30,rpd:1000,tpm:8000,tpd:200000,maxConcurrency:1},maxRoundtrips:3,deadlineMs:15000,verificarConsentimiento:bloquearConsentimientoVigente});
  Object.assign(cuota,{id:'00000000-0000-0000-0000-000000000001',usuario:'fixture',deadline:performance.now()+10000});
  const http=new TransporteGroqHttps({leerClave:()=> 'sintetica_sin_validez_0123456789',exigirAutorizacion:()=>undefined,observarLimites:()=>undefined});
  await cuota.enviarConReserva(vigente=>{vigente();return http.enviar({metodo:'POST',url:GROQ_ENDPOINT,cabeceras:{},cuerpo:'{}',senal:new AbortController().signal});});
  expect(orden).toEqual(['begin','lock','end','commit']);
});
