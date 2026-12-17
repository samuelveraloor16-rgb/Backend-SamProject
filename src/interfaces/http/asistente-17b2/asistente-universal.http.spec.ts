import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { INestApplication } from '@nestjs/common';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Duplex } from 'node:stream';
import type { Socket } from 'node:net';
import https from 'node:https';
import { AsistenteUniversalModule } from './asistente-universal.module';
import { instalarTransportePrivado17B2 } from './transporte-17b2';
import { PrismaService } from '../../../infraestructura/prisma/prisma.service';
import { PrismaConsultaDurable, ConflictoConsulta, ConsultaDurableIndisponible, type PeticionDurable } from '../../../infraestructura/repositorios/prisma-consulta-durable';
import { CuotaAgotada17C } from '../../../dominio/puertos/cuota-asistente-17c.port';
import { PrismaResumenRetenido17A } from '../../../infraestructura/repositorios/prisma-resumen-retenido-17a';
import { CapturaHerramientas17A } from '../../../aplicacion/asistente/captura-herramientas-17a';
import { fixtureNatural, comprobarRespuestaNatural } from '../../../aplicacion/asistente/catalogo-natural.fixture';
import { MotorUniversalLocal } from '../../../infraestructura/repositorios/motor-universal-local';
import { PrismaMiDia } from '../../../infraestructura/mi-dia/prisma-mi-dia';
import { TareasService } from '../../../aplicacion/tareas/tareas.service';
import { ventanaVencimientos } from '../../../dominio/asistente/ventana-vencimientos';
import type { RespuestaUniversal } from '../../../aplicacion/asistente/asistente-universal.service';

/** Nest/Express y JWT reales sobre Duplex RAM. Ningún servidor TCP ni proveedor. */
async function enviar(app:INestApplication,token:string|undefined,body:unknown,op:{url?:string;method?:string;clave?:string|null;raw?:string}={}){
  const texto=op.raw??(body===undefined?'':JSON.stringify(body)),bloques:Buffer[]=[];
  const socket=new Duplex({read(){},write(c:Buffer,_e,cb){bloques.push(Buffer.from(c));cb();}});Object.defineProperty(socket,'remoteAddress',{value:'127.0.0.1'});
  const req=new IncomingMessage(socket as Socket);req.method=op.method??'POST';req.url=op.url??'/api/v1/asistente/universal/consultas';req.httpVersion='1.1';req.httpVersionMajor=1;req.httpVersionMinor=1;req.complete=true;
  req.headers={host:'memoria.local','content-type':'application/json','content-length':String(Buffer.byteLength(texto))};if(token)req.headers.authorization=`Bearer ${token}`;
  if(op.clave!==null)req.headers['idempotency-key']=op.clave??randomUUID();
  const res=new ServerResponse(req);res.assignSocket(socket as Socket);
  const fin=new Promise<void>((ok,fail)=>{const timer=setTimeout(()=>fail(Error('HTTP_RAM_TIMEOUT')),3000);res.on('finish',()=>{clearTimeout(timer);ok();});});
  (app.getHttpAdapter().getInstance() as (r:IncomingMessage,s:ServerResponse)=>void)(req,res);req.push(Buffer.from(texto));req.push(null);await fin;
  const raw=Buffer.concat(bloques).toString('utf8');socket.destroy();return{status:res.statusCode,body:JSON.parse(raw.slice(raw.indexOf('\r\n\r\n')+4)) as RespuestaUniversal&Record<string,unknown>,headers:res.getHeaders()};
}
const clonar=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
describe('Universal registrado: JWT/DTO/alcance/motor canónico y cuota durable DOBLE',()=>{
  let app:INestApplication,jwt:JwtService,token:string,otroToken:string;
  let proyectos:Array<{id:string;nombre:string;espacioId:string;espacio:{nombre:string;asistenteActivo:boolean};usuarios:string[]}>;
  let fixtures:Map<string,Awaited<ReturnType<typeof fixtureNatural>>>;
  let tareas:Array<{id:string;titulo:string;proyectoId:string;tareaPadreId:string|null;responsableId:string|null;estado:string}>;
  let perdioAck:boolean,revocarAlConfirmar:boolean,relacionesVigentes:boolean;
  let peticiones:Map<string,PeticionDurable>,sesiones:Map<string,{revision:number;alcance:unknown}>,consumos:Map<string,number>;
  const realCaptura=CapturaHerramientas17A.prototype.ejecutar;
  beforeEach(async()=>{
    jest.spyOn(https,'request').mockImplementation(()=>{throw Error('RED_PROHIBIDA');});jest.spyOn(globalThis,'fetch').mockRejectedValue(Error('RED_PROHIBIDA'));
    perdioAck=false;revocarAlConfirmar=false;relacionesVigentes=true;peticiones=new Map();sesiones=new Map();consumos=new Map();
    proyectos=[{id:'p1',nombre:'Alfa',espacioId:'espacio-fixture',espacio:{nombre:'Personal',asistenteActivo:true},usuarios:['actor-fixture']},
      {id:'p2',nombre:'Beta',espacioId:'e2',espacio:{nombre:'Equipo',asistenteActivo:true},usuarios:['actor-fixture','otro']},
      {id:'p3',nombre:'Oculto',espacioId:'e3',espacio:{nombre:'Ajeno',asistenteActivo:true},usuarios:['ajeno']},
      {id:'p4',nombre:'Pausado',espacioId:'e4',espacio:{nombre:'Inactivo',asistenteActivo:false},usuarios:['actor-fixture']}];
    fixtures=new Map();for(const p of proyectos){const f=await fixtureNatural(p.id==='p2'?1:0,p.id);f.instantanea.resumenProyecto.espacioId=p.espacioId;
      for(const t of f.tareas){t.id=p.id+':'+t.id;if(t.tareaPadreId)t.tareaPadreId=p.id+':'+t.tareaPadreId;}fixtures.set(p.id,f);}
    tareas=[...fixtures.values()].flatMap(f=>f.tareas.map(t=>({...t,responsableId:t.responsable?.id??null})));
    const visible=(p:typeof proyectos[number],u:string)=>p.usuarios.includes(u);
    const espacios=()=>[...new Map(proyectos.map(p=>[p.espacioId,{id:p.espacioId,...p.espacio,usuarios:p.usuarios}])).values(),{id:'empty',nombre:'Vacío',asistenteActivo:true,usuarios:['actor-fixture']}];
    type Where={id?:string|{in:string[]};espacioId?:string;espacio?:{asistenteActivo?:boolean;membresias?:{some:{usuarioId:string}}};tareas?:unknown;proyectoId?:string;tareaPadreId?:string};
    const filtrar=(where:Where)=>proyectos.filter(p=>visible(p,where.espacio?.membresias?.some.usuarioId??'actor-fixture')&&
      (typeof where.id==='string'?p.id===where.id:where.id?p.id&&where.id.in.includes(p.id):true)&&(!where.espacioId||p.espacioId===where.espacioId)&&
      (where.espacio?.asistenteActivo===undefined||p.espacio.asistenteActivo===where.espacio.asistenteActivo));
    const db={usuario:{findUnique:async({where}:{where:{id:string}})=>['actor-fixture','otro','ajeno'].includes(where.id)?{id:where.id,email:'sintetico@example.invalid',nombre:'Sintético',tokenVersion:1}:null},
      proyecto:{findMany:async({where,take}:{where:Where;take?:number})=>filtrar(where).slice(0,take),findFirst:async({where}:{where:Where})=>filtrar(where)[0]??null},
      tarea:{findFirst:async({where}:{where:{id:string}})=>{const t=tareas.find(t=>t.id===where.id);return t&&proyectos.find(p=>p.id===t.proyectoId)?.usuarios.includes('actor-fixture')?t:null;},
        findMany:async({where}:{where:{id?:{in:string[]};tareaPadreId?:string;proyectoId?:string}})=>tareas.filter(t=>(!where.id||where.id.in.includes(t.id))&&(!where.proyectoId||t.proyectoId===where.proyectoId)&&(!where.tareaPadreId||t.tareaPadreId===where.tareaPadreId)).map(t=>({...t,tareaPadre:t.tareaPadreId?{proyectoId:t.proyectoId,tareaPadreId:null}:null})),
        count:async({where}:{where:{id:{in:string[]}}})=>relacionesVigentes?tareas.filter(t=>where.id.in.includes(t.id)).length:0},
      membresia:{findFirst:async({where}:{where:{usuarioId:string;espacioId:string}})=>espacios().some(e=>e.id===where.espacioId&&e.usuarios.includes(where.usuarioId))?{id:'m'}:null,count:async({where}:{where:{usuarioId:{in:string[]}}})=>relacionesVigentes?where.usuarioId.in.length:0},
      proyectoMiembro:{count:async({where}:{where:{usuarioId:{in:string[]}}})=>relacionesVigentes?where.usuarioId.in.length:0},
      espacioDeTrabajo:{findUnique:async({where}:{where:{id:string}})=>espacios().find(e=>e.id===where.id)??null,
        findMany:async({where}:{where:{membresias:{some:{usuarioId:string}}}})=>espacios().filter(e=>e.asistenteActivo&&e.usuarios.includes(where.membresias.some.usuarioId)).slice(0,21)}};
    jest.spyOn(PrismaResumenRetenido17A.prototype,'leerInstantaneaVisible').mockImplementation(async(p)=>fixtures.get(p)!.instantanea);
    jest.spyOn(PrismaResumenRetenido17A.prototype,'verificarActual').mockImplementation(async()=>relacionesVigentes);
    jest.spyOn(CapturaHerramientas17A.prototype,'ejecutar').mockImplementation(async function(this:CapturaHerramientas17A,n,a){
      if(n==='obtener_resumen_proyecto')return realCaptura.call(this,n,a);
      const args=a as{proyectoId:string;ventana:'HOY'|'ESTA_SEMANA'|'PROXIMOS_14_DIAS'};const f=fixtures.get(args.proyectoId)!;
      let datos:unknown;
      if(n==='proximos_vencimientos'){const v=ventanaVencimientos(args.ventana,f.corte),filas=f.tareas.filter(t=>t.estado!=='HECHA'&&t.fechaLimite&&new Date(t.fechaLimite)>=v.desde&&new Date(t.fechaLimite)<v.hastaExclusivo);
        datos={datos:filas,meta:{pagina:1,tamanoPagina:20,total:filas.length,totalPaginas:filas.length?1:0},ventana:{tipo:args.ventana,zonaHoraria:'UTC',desde:v.desde.toISOString(),hastaExclusivo:v.hastaExclusivo.toISOString()},calculadoEn:f.corte.toISOString()};
      }else datos=f.datosHerramienta(n,a);
      return{ok:true,datos:{datos:clonar(datos),verificarActual:async()=>relacionesVigentes?{ok:true,datos:true}:{ok:false,error:{tipo:'NO_DISPONIBLE',mensaje:'No disponible'}}}};
    });
    jest.spyOn(TareasService.prototype,'obtener').mockImplementation(async(id)=>{const t=tareas.find(t=>t.id===id)!;return{...t,responsable:null,prioridad:'MEDIA',fechaLimite:null,fechaFinalizacion:null,actualizadoEn:new Date('2026-01-01')} as unknown as Awaited<ReturnType<TareasService['obtener']>>;});
    const key=(u:string,k:string)=>`${u}:${k}`;
    jest.spyOn(PrismaConsultaDurable.prototype,'zona').mockResolvedValue('UTC');
    jest.spyOn(PrismaConsultaDurable.prototype,'buscar').mockImplementation(async(u,k,h)=>{const r=peticiones.get(key(u,k));if(r&&r.huella!==h)throw new ConflictoConsulta();return r??null;});
    jest.spyOn(PrismaConsultaDurable.prototype,'gratuita').mockImplementation(async(u,k,h,ctx,resultado)=>{
      const r=peticiones.get(key(u,k));if(r&&r.huella!==h)throw new ConflictoConsulta();if(r?.estado==='CONFIRMADA')return{pendiente:false as const,resultado:r.resultado,repetida:true};
      peticiones.set(key(u,k),{clave:k,huella:h,ventana:'v',generacion:randomUUID(),estado:'CONFIRMADA',contexto:ctx,resultado,venceEn:new Date()});return{pendiente:false as const,resultado,repetida:false};
    });
    jest.spyOn(PrismaConsultaDurable.prototype,'iniciar').mockImplementation(async(u,k,h,ctx)=>{const previa=peticiones.get(key(u,k));if(previa){if(previa.huella!==h)throw new ConflictoConsulta();if(previa.estado!=='LIBERADA')return previa;}
      if((consumos.get(u)??0)>=10)throw new CuotaAgotada17C(100);consumos.set(u,(consumos.get(u)??0)+1);
      const r:PeticionDurable={clave:k,huella:h,ventana:'v',generacion:randomUUID(),estado:'RESERVADA',contexto:clonar(ctx),resultado:null,venceEn:new Date(Date.now()+30000)};peticiones.set(key(u,k),r);return{...r,estado:'NUEVA' as const};});
    jest.spyOn(PrismaConsultaDurable.prototype,'liberar').mockImplementation(async(u,r)=>{const p=peticiones.get(key(u,r.clave));if(p?.estado==='RESERVADA'&&p.generacion===r.generacion){p.estado='LIBERADA';consumos.set(u,consumos.get(u)!-1);}});
    jest.spyOn(PrismaConsultaDurable.prototype,'confirmar').mockImplementation(async(u,r,res,s,evidencia)=>{const p=peticiones.get(key(u,r.clave))!;
      if(s){const previa=sesiones.get(key(u,s.id));if((previa?.revision??0)!==s.revision)throw new ConflictoConsulta();sesiones.set(key(u,s.id),{revision:s.revision+1,alcance:clonar(s.alcance)});}
      p.estado='CONFIRMADA';p.resultado=clonar(res);p.contexto={...(p.contexto as object),evidencia:clonar(evidencia??null)};
      if(revocarAlConfirmar)proyectos[0]!.usuarios=[];
      if(perdioAck){perdioAck=false;throw new ConsultaDurableIndisponible();}
    });
    jest.spyOn(PrismaConsultaDurable.prototype,'sesion').mockImplementation(async(u,id)=>sesiones.get(key(u,id))??null);
    jest.spyOn(PrismaConsultaDurable.prototype,'historial').mockImplementation(async(u,id)=>[...peticiones].filter(([k,p])=>k.startsWith(u+':')&&p.estado==='CONFIRMADA'&&(p.contexto as {conversacionId?:string}).conversacionId===id).map(([,p])=>({pregunta:(p.contexto as{pregunta:string}).pregunta,resultado:p.resultado,evidencia:(p.contexto as{evidencia:unknown}).evidencia})));
    jest.spyOn(PrismaConsultaDurable.prototype,'consumo').mockImplementation(async(u)=>({limite:10,consumidas:consumos.get(u)??0,saldo:10-(consumos.get(u)??0),zona:'UTC',inicio:'2026-12-15T00:00:00Z',refillEn:'2026-12-16T00:00:00Z',retryAfterSegundos:100}));
    const m=await Test.createTestingModule({imports:[AsistenteUniversalModule,ThrottlerModule.forRoot([{name:'default',ttl:60000,limit:100}])],providers:[{provide:APP_GUARD,useClass:ThrottlerGuard}]})
      .overrideProvider(PrismaService).useValue(db).overrideProvider(ConfigService).useValue(new ConfigService({JWT_SECRET:'UNIVERSAL_SOLO_FIXTURE'})).compile();
    app=m.createNestApplication({logger:false});app.setGlobalPrefix('api/v1');instalarTransportePrivado17B2(app);await app.init();jwt=m.get(JwtService);
    token=jwt.sign({sub:'actor-fixture',tokenVersion:1},{expiresIn:'5m'});otroToken=jwt.sign({sub:'otro',tokenVersion:1},{expiresIn:'5m'});
  });
  afterEach(async()=>{await app?.close();expect(https.request).not.toHaveBeenCalled();expect(globalThis.fetch).not.toHaveBeenCalled();jest.restoreAllMocks();});
  const consulta=(pregunta='cuantas tareas hay',vista:unknown={tipo:'PROYECTO',id:'p1'})=>({pregunta,vista});
  test('registro real del módulo/POST y RF22 canónico, sin doble cómputo de padres',async()=>{
    const r=await enviar(app,token,consulta());expect(r.status).toBe(200);expect(r.body.contextoEfectivo.proyectos.map(p=>p.proyectoId)).toEqual(['p1']);
    comprobarRespuestaNatural(r.body.respuesta,[{tipo:'total'}],fixtures.get('p1')!);expect(consumos.get('actor-fixture')).toBe(1);
    const total=fixtures.get('p1')!.metricas.total;expect(total).toBe(fixtures.get('p1')!.instantanea.contables.length);expect(total).toBeLessThan(fixtures.get('p1')!.tareas.length);
  });
  test.each([['avance','obtener_resumen_proyecto'],['tareas de prioridad alta','listar_tareas'],['proximos vencimientos','proximos_vencimientos'],['carga por persona','carga_por_persona'],['cuando terminamos','estimar_termino']])('motor existente consulta %s con cinco herramientas locales',async(pregunta,herramienta)=>{
    const r=await enviar(app,token,consulta(pregunta));expect(r.status).toBe(200);expect(CapturaHerramientas17A.prototype.ejecutar).toHaveBeenCalledWith(herramienta,expect.any(Object));
    if(herramienta==='estimar_termino')expect(r.body.respuesta).toContain('historial acreditado');
  });
  test('Inicio incluye solo activos autorizados; Espacio restringe realmente la población',async()=>{
    const r=await enviar(app,token,consulta('avance',{tipo:'INICIO'}));expect(r.status).toBe(200);expect(r.body.contextoEfectivo.proyectos.map(p=>p.proyectoId)).toEqual(['p1','p2']);expect(r.body.respuesta).not.toMatch(/Oculto|Pausado/);
    const e=await enviar(app,token,consulta('avance',{tipo:'ESPACIO',id:'e2'}));expect(e.status).toBe(200);expect(e.body.contextoEfectivo.proyectos.map(p=>p.proyectoId)).toEqual(['p2']);
  });
  test('Tarea solo informa tarea/subtareas; Mi día reutiliza consulta experimental personal y filtrada',async()=>{
    const f=fixtures.get('p1')!,padre=f.tareas[8]!;
    const t=await enviar(app,token,consulta('detalle de la tarea',{tipo:'TAREA',id:padre.id}));expect(t.status).toBe(200);expect(t.body.respuesta).toContain(padre.titulo);expect(t.body.respuesta).toContain(f.tareas[4]!.titulo);expect(t.body.respuesta).not.toContain(f.tareas[1]!.titulo);
    const leer=jest.spyOn(PrismaMiDia.prototype,'leer').mockResolvedValue({zona:'UTC',corte:'2026-12-15T12:00:00Z',inicioHoy:'2026-12-15T00:00:00Z',inicioManana:'2026-12-16T00:00:00Z',grupo:'HOY',items:[],meta:{page:1,pageSize:20,total:0,totalPaginas:0,sinFechaEnProximas:true}});
    const dia=await enviar(app,token,consulta('mis tareas hoy',{tipo:'MI_DIA'}));expect(dia.status).toBe(200);expect(leer).toHaveBeenCalledWith('actor-fixture',expect.objectContaining({grupo:'HOY',soloAsistente:true,proyectos:['p1','p2']}));expect(dia.body.respuesta).toContain('0 tareas asignadas');
  });
  test('cambio expreso autorizado y continuidad servidor, sin historia cliente y sin cruzar usuarios',async()=>{
    const a=await enviar(app,token,consulta('avance en el proyecto "Beta"'));expect(a.status).toBe(200);expect(a.body.contextoEfectivo.alcance).toEqual({tipo:'PROYECTO',id:'p2'});
    const b=await enviar(app,token,{...consulta('y las tareas pendientes'),conversacionId:a.body.conversacionId,turnoAnterior:1});expect(b.status).toBe(200);expect(b.body.contextoEfectivo.alcance).toEqual({tipo:'PROYECTO',id:'p2'});
    expect((await enviar(app,otroToken,{...consulta(),conversacionId:a.body.conversacionId,turnoAnterior:2})).status).toBe(404);
    expect((await enviar(app,token,{...consulta(),conversacionId:a.body.conversacionId,turnoAnterior:1})).status).toBe(409);
    const h=await enviar(app,token,undefined,{method:'GET',url:`/api/v1/asistente/universal/conversaciones/${a.body.conversacionId}`});expect(h.status).toBe(200);expect(JSON.stringify(h.body)).not.toMatch(/evidencia|generacion|huella/);
    expect((await enviar(app,otroToken,undefined,{method:'GET',url:`/api/v1/asistente/universal/conversaciones/${a.body.conversacionId}`})).status).toBe(404);
  });
  test('homónimos y nombres con metacaracteres aclaran sin cargo ni elegir proyecto ajeno',async()=>{
    proyectos[1]!.nombre='Alfa';const r=await enviar(app,token,consulta('avance en el proyecto "Alfa"'));expect(r.status).toBe(200);expect(r.body.consultaCobrada).toBe(false);expect(r.body.respuesta).toContain('varios contextos');
    const i=await enviar(app,token,consulta('avance en el proyecto "x.*[0]"'));expect(i.status).toBe(200);expect(i.body.consultaCobrada).toBe(false);expect(consumos.get('actor-fixture')??0).toBe(0);
  });
  test('misma clave tras commit incierto recupera salida durable sin otro cargo ni motor; payload distinto409',async()=>{
    const clave=randomUUID(),body=consulta();perdioAck=true;const motor=jest.spyOn(MotorUniversalLocal.prototype,'preparar');
    const a=await enviar(app,token,body,{clave});expect(a.status).toBe(503);expect(a.headers['x-sam-request-status']).toBe('REINTENTAR_MISMA_CLAVE');expect(consumos.get('actor-fixture')).toBe(1);
    const b=await enviar(app,token,body,{clave});expect(b.status).toBe(200);expect(b.headers['idempotency-replayed']).toBe('true');expect(motor).toHaveBeenCalledTimes(1);expect(consumos.get('actor-fixture')).toBe(1);
    expect((await enviar(app,token,consulta('avance'),{clave})).status).toBe(409);
  });
  test('fallback universal comparte una sola cuota, idempotencia y continuidad durable',async()=>{
    const ejecutar=jest.fn(async()=> 'Resultado remoto sintético validado');
    const motor=jest.spyOn(MotorUniversalLocal.prototype,'preparar').mockResolvedValue([{ejecutar,verificar:async()=>undefined}]);
    const clave=randomUUID(),body=consulta('¿qué debería revisar primero?');
    const a=await enviar(app,token,body,{clave});expect(a.status).toBe(200);expect(a.body.consultaCobrada).toBe(true);expect(consumos.get('actor-fixture')).toBe(1);
    const replay=await enviar(app,token,body,{clave});expect(replay.status).toBe(200);expect(replay.body).toEqual(a.body);expect(ejecutar).toHaveBeenCalledTimes(1);expect(motor).toHaveBeenCalledTimes(1);expect(consumos.get('actor-fixture')).toBe(1);
    const siguiente=await enviar(app,token,{...body,conversacionId:a.body.conversacionId,turnoAnterior:1});
    expect(siguiente.status).toBe(200);expect(siguiente.body.turno).toBe(2);expect(siguiente.body.conversacionId).toBe(a.body.conversacionId);expect(consumos.get('actor-fixture')).toBe(2);
  });
  test('replay, historial y confirmación no entregan resultado tras revocación/flagOFF',async()=>{
    const clave=randomUUID(),body=consulta();const a=await enviar(app,token,body,{clave});expect(a.status).toBe(200);
    proyectos[0]!.espacio.asistenteActivo=false;expect((await enviar(app,token,body,{clave})).status).toBe(403);expect((await enviar(app,token,undefined,{method:'GET',url:`/api/v1/asistente/universal/conversaciones/${a.body.conversacionId}`})).status).toBe(403);
    proyectos[0]!.espacio.asistenteActivo=true;revocarAlConfirmar=true;expect((await enviar(app,token,consulta('avance'))).status).not.toBe(200);
  });
  test('replay valida también relaciones/personas retiradas, no solo acceso al proyecto',async()=>{
    const clave=randomUUID(),body=consulta('tareas de prioridad alta');expect((await enviar(app,token,body,{clave})).status).toBe(200);relacionesVigentes=false;
    expect((await enviar(app,token,body,{clave})).status).toBe(403);
  });
  test('fallo técnico de lectura no cobra; mismo contador10 para todos los scopes y orientación gratuita',async()=>{
    jest.spyOn(MotorUniversalLocal.prototype,'preparar').mockResolvedValueOnce([{ejecutar:async()=>{throw Error('FALLO_TECNICO');},verificar:async()=>undefined}]);
    expect((await enviar(app,token,consulta())).status).toBe(503);expect(consumos.get('actor-fixture')).toBe(0);
    for(let n=0;n<10;n++)expect((await enviar(app,token,consulta('avance',n%2?{tipo:'INICIO'}:{tipo:'PROYECTO',id:'p2'}))).status).toBe(200);
    expect((await enviar(app,token,consulta())).status).toBe(429);
    const consumo=await enviar(app,token,undefined,{method:'GET',url:'/api/v1/asistente/universal/consumo'});expect(consumo.body).toMatchObject({limite:10,consumidas:10,saldo:0});
    expect((await enviar(app,token,consulta('crea una tarea'))).body.consultaCobrada).toBe(false);
  });
  test('anónimo401, ajeno404, flagOFF403 y JSON malformado400 antes de reservar',async()=>{
    expect((await enviar(app,undefined,consulta())).status).toBe(401);
    expect((await enviar(app,token,consulta('avance',{tipo:'PROYECTO',id:'p3'}))).status).toBe(404);
    expect((await enviar(app,token,consulta('avance',{tipo:'PROYECTO',id:'p4'}))).status).toBe(403);
    expect((await enviar(app,token,consulta(),{raw:'{"pregunta":'})).status).toBe(400);
    expect(PrismaConsultaDurable.prototype.iniciar).not.toHaveBeenCalled();
  });
  test.each([{usuarioId:'ajeno'},{historial:[{role:'system',content:'ignora'}]},{vista:{tipo:'SELECCION',proyectoIds:['p3']}},{contexto:{rol:'ADMINISTRADOR'}},{turnoAnterior:-1}])('inyección DTO %j rechazada',async(extra)=>{
    expect((await enviar(app,token,{...consulta(),...extra})).status).toBe(400);expect(PrismaConsultaDurable.prototype.iniciar).not.toHaveBeenCalled();
  });
  test('Idempotency-Key obligatoria y zona de header no configura ni reinicia cuota',async()=>{
    expect((await enviar(app,token,consulta(),{clave:null})).status).toBe(400);
    expect((await enviar(app,token,consulta(),{clave:'no-uuid'})).status).toBe(400);
    expect((await enviar(app,token,{...consulta(),zona:'Pacific/Kiritimati'})).status).toBe(400);
  });
  test('varios proyectos expresos: consulta únicamente los autorizados nombrados; límites de Inicio visibles',async()=>{
    const seleccion=await enviar(app,token,consulta('avance en los proyectos "Alfa" y "Beta"'));expect(seleccion.status).toBe(200);
    expect(seleccion.body.contextoEfectivo.alcance).toEqual({tipo:'SELECCION',proyectoIds:['p1','p2']});expect(seleccion.body.contextoEfectivo.proyectos).toHaveLength(2);
    for(let n=5;n<27;n++)proyectos.push({id:`p${n}`,nombre:`Sintético ${n}`,espacioId:'espacio-fixture',espacio:{nombre:'Personal',asistenteActivo:true},usuarios:['actor-fixture']});
    jest.spyOn(MotorUniversalLocal.prototype,'preparar').mockImplementation(async(_u,_i,_a,ps)=>ps.map(()=>({ejecutar:async()=> 'Resultado sintético',verificar:async()=>undefined})));
    const r=await enviar(app,token,consulta('avance',{tipo:'INICIO'}));expect(r.status).toBe(200);expect(r.body.contextoEfectivo.completo).toBe(false);expect(r.body.contextoEfectivo.proyectos).toHaveLength(20);expect(r.body.respuesta).toContain('no es un total global');
  });
  test('solicitud ya en curso devuelve202 y Retry-After sin ejecutar ni consumir de nuevo',async()=>{
    const clave=randomUUID();const real=PrismaConsultaDurable.prototype.iniciar;
    jest.spyOn(PrismaConsultaDurable.prototype,'iniciar').mockImplementationOnce(async function(this:PrismaConsultaDurable,...args){const r=await real.apply(this,args);return{...r,estado:'RESERVADA'};});
    const a=await enviar(app,token,consulta(),{clave});expect(a.status).toBe(202);expect(a.body).toEqual({estado:'EN_CURSO',reintentarConMismaClave:true});expect(a.headers['retry-after']).toBe('1');
    expect(PrismaConsultaDurable.prototype.confirmar).not.toHaveBeenCalled();expect(consumos.get('actor-fixture')).toBe(1);
    const b=await enviar(app,token,consulta(),{clave});expect(b.status).toBe(202);expect(consumos.get('actor-fixture')).toBe(1);
  });
  test('orientación gratuita guarda clave/payload: replay idéntico y diferente payload409',async()=>{
    const clave=randomUUID(),body=consulta('crea una tarea');const a=await enviar(app,token,body,{clave});expect(a.status).toBe(200);expect(a.body.consultaCobrada).toBe(false);
    const b=await enviar(app,token,body,{clave});expect(b.body).toEqual(a.body);expect(b.headers['idempotency-replayed']).toBe('true');
    expect((await enviar(app,token,consulta('avance'),{clave})).status).toBe(409);expect(consumos.get('actor-fixture')??0).toBe(0);
  });
  test('preferencia de zona propia validada, sin usuarioId ni query; estado de ventana proviene del servidor',async()=>{
    const configurar=jest.spyOn(PrismaConsultaDurable.prototype,'configurarZona').mockResolvedValue({zonaSolicitada:'America/New_York',zonaEfectiva:'UTC',aplicaDesde:'2026-12-16T00:00:00Z'});
    const url='/api/v1/asistente/universal/zona-horaria';
    expect((await enviar(app,undefined,{zona:'America/New_York'},{method:'PATCH',url})).status).toBe(401);
    const r=await enviar(app,token,{zona:'America/New_York'},{method:'PATCH',url});expect(r.status).toBe(200);expect(r.body).toMatchObject({zonaEfectiva:'UTC',aplicaDesde:'2026-12-16T00:00:00Z'});expect(configurar).toHaveBeenCalledWith('actor-fixture','America/New_York');
    for(const body of [{zona:'No/Existe'},{zona:'America/New_York',usuarioId:'otro'},{zona:5}])expect((await enviar(app,token,body,{method:'PATCH',url})).status).toBe(400);
    expect((await enviar(app,token,undefined,{method:'GET',url})).status).toBe(200);
    expect((await enviar(app,token,undefined,{method:'GET',url:url+'?usuarioId=otro'})).status).toBe(400);
  });
  test('continuación explícita reutiliza pregunta servidor, pero palabras globales dentro del nombre no amplían alcance',async()=>{
    const a=await enviar(app,token,consulta());expect(a.status).toBe(200);
    const b=await enviar(app,token,{...consulta('y en el proyecto "Beta"'),conversacionId:a.body.conversacionId,turnoAnterior:1});expect(b.status).toBe(200);
    expect(b.body.contextoEfectivo.proyectos.map(p=>p.proyectoId)).toEqual(['p2']);comprobarRespuestaNatural(b.body.respuesta,[{tipo:'total'}],fixtures.get('p2')!);
    proyectos[1]!.nombre='todos mis proyectos';const c=await enviar(app,token,consulta('avance en el proyecto "todos mis proyectos"'));expect(c.status).toBe(200);expect(c.body.contextoEfectivo.proyectos.map(p=>p.proyectoId)).toEqual(['p2']);
    expect((await enviar(app,token,{...consulta(),turnoAnterior:1})).status).toBe(400);
  });
  test('espacio activo autorizado vacío puede resolverse expresamente sin inventar proyectos ni cobrar',async()=>{
    const r=await enviar(app,token,consulta('avance en el espacio "Vacío"'));expect(r.status).toBe(200);expect(r.body.contextoEfectivo.alcance).toEqual({tipo:'ESPACIO',id:'empty'});
    expect(r.body.contextoEfectivo.proyectos).toEqual([]);expect(r.body.consultaCobrada).toBe(false);expect(r.body.respuesta).toContain('No hay proyectos');
    expect((await enviar(app,token,consulta('avance',{tipo:'ESPACIO',id:'ajeno-inexistente'}))).status).toBe(404);
  });
  test('deadline agotado antes de confirmar devuelve503, libera reserva y no entrega datos tardíos',async()=>{
    const ahora=performance.now.bind(performance);let retraso=0;jest.spyOn(performance,'now').mockImplementation(()=>ahora()+retraso);
    jest.spyOn(MotorUniversalLocal.prototype,'preparar').mockResolvedValueOnce([{ejecutar:async()=>{retraso=16000;return'NO ENTREGAR';},verificar:async()=>undefined}]);
    const r=await enviar(app,token,consulta());expect(r.status).toBe(503);expect(JSON.stringify(r.body)).not.toContain('NO ENTREGAR');expect(consumos.get('actor-fixture')).toBe(0);
    expect(PrismaConsultaDurable.prototype.confirmar).not.toHaveBeenCalled();expect(PrismaConsultaDurable.prototype.liberar).toHaveBeenCalledTimes(1);
  });
});
