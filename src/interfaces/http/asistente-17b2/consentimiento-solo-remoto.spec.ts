import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PassportModule } from '@nestjs/passport';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { INestApplication } from '@nestjs/common';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Duplex } from 'node:stream';
import type { Socket } from 'node:net';
import https from 'node:https';
import { mkdirSync, writeFileSync } from 'node:fs';
import { USUARIO_REPOSITORY } from '../../../dominio/puertos/usuario.repository';
import { PrismaService } from '../../../infraestructura/prisma/prisma.service';
import { PrismaResumenRetenido17A } from '../../../infraestructura/repositorios/prisma-resumen-retenido-17a';
import { PrismaPresupuestoLocal } from '../../../infraestructura/repositorios/prisma-presupuesto-local';
import { ProveedorGroqChat } from '../../../infraestructura/ia/proveedor-groq-chat';
import { TransporteGroqHttps } from '../../../infraestructura/ia/transporte-groq-https';
import { GROQ_BASE_URL, GROQ_MODEL, leerConfigGroq } from '../../../infraestructura/ia/config-groq';
import { JwtIdentidadAsistente } from '../../../infraestructura/seguridad/jwt-identidad-asistente';
import * as compositor from '../../../infraestructura/repositorios/componer-asistente-17a';
import { JwtStrategy } from '../jwt.strategy';
import { AsistenteGroqController } from './asistente-groq.controller';
import { FRONTERA_17B2 } from './frontera-17b2';
import { Jwt17B2Guard } from './jwt-17b2.guard';
import { instalarTransportePrivado17B2 } from './transporte-17b2';
import { componerFronteraGroq } from './componer-frontera-groq';
import { VERSION_AVISO_GROQ } from './aviso-groq';
import { ConsentimientoGroq } from './consentimiento-groq';
import { CONSENTIMIENTO_GROQ, ConsentimientoGroqController } from './consentimiento-groq.controller';
import { CONSUMO_LOCAL, ConsumoLocalController } from './consumo-local.controller';
import { CapturaHerramientas17A } from '../../../aplicacion/asistente/captura-herramientas-17a';
import { fixtureNatural } from '../../../aplicacion/asistente/catalogo-natural.fixture';

/** Nest/Express/Passport reales sobre Duplex RAM, sin sockets ni SQL real. */
async function http(app:INestApplication,token:string|null,pregunta?:string,proyecto='proyecto-fixture',metodo='POST',ruta?:string,body?:unknown) {
  const contenido=JSON.stringify(body??(pregunta===undefined?undefined:{pregunta})),bloques:Buffer[]=[];
  const socket=new Duplex({read(){},write(c:Buffer,_e,cb){bloques.push(Buffer.from(c));cb();}});Object.defineProperty(socket,'remoteAddress',{value:'127.0.0.1'});
  const req=new IncomingMessage(socket as Socket);req.method=metodo;req.url=ruta??`/api/v1/proyectos/${proyecto}/asistente/consultas`;req.httpVersion='1.1';req.httpVersionMajor=1;req.httpVersionMinor=1;req.complete=true;
  req.headers={host:'memoria.local','content-type':'application/json','content-length':String(Buffer.byteLength(contenido??''))};if(token)req.headers.authorization=`Bearer ${token}`;
  const res=new ServerResponse(req);res.assignSocket(socket as Socket);
  const terminado=new Promise<void>((ok,fail)=>{const timer=setTimeout(()=>fail(Error('FIXTURE_TIMEOUT')),2000);res.on('finish',()=>{clearTimeout(timer);ok();});});
  (app.getHttpAdapter().getInstance() as (r:IncomingMessage,s:ServerResponse)=>void)(req,res);req.push(Buffer.from(contenido??''));req.push(null);await terminado;
  const raw=Buffer.concat(bloques).toString('utf8');socket.destroy();return{status:res.statusCode,body:JSON.parse(raw.slice(raw.indexOf('\r\n\r\n')+4)) as {respuesta?:string;aceptado?:boolean;version?:string}};
}
describe('Privacidad: consentimiento solo remoto, sin autoaceptación ni egreso real',()=>{
  const ejemplos:Array<{pregunta:string;respuesta:string|undefined;status:number}>=[];
  afterAll(()=>{if(ejemplos.length){mkdirSync('.artifacts/entidades-atributos',{recursive:true});writeFileSync('.artifacts/entidades-atributos/ejemplos-http-fixture.json',JSON.stringify({origen:'HTTP aislado, datos sintéticos RAM; no PostgreSQL ni dispositivo',ejemplos},null,2));}});
  let app:INestApplication,jwt:JwtService,tokens:string[],versiones:Map<string,string>,consumidas:number,fallback:boolean,gateAbierto:boolean,activo:boolean;
  let query:jest.Mock,execute:jest.Mock,reserva:jest.SpyInstance,finalizar:jest.SpyInstance,proveedor:jest.SpyInstance,transporte:jest.SpyInstance,fabrica:jest.SpyInstance;
  let alGate:()=>void;
  const clave=jest.fn(()=>{throw Error('NO_KEY');}),medir=jest.fn(async()=>10),gate=jest.fn(()=>{alGate();if(!gateAbierto)throw Error('GATE_OFF');});
  const base={tokenVersion:1,email:'fixture@example.invalid',nombre:'Sintético',fotoUrl:null,passwordHash:'FICTICIO',resetTokenHash:null,resetTokenExpires:null,creadoEn:new Date('2026-01-01'),actualizadoEn:new Date('2026-01-01')};
  const actores=[{...base,id:'actor-fixture'},{...base,id:'miembro-fixture'},{...base,id:'ajeno-fixture'}];
  const usuarios={buscarPorId:async(id:string)=>actores.find(a=>a.id===id)??null};
  const estado=(v:string|undefined)=>{versiones.clear();if(v!==undefined)versiones.set(actores[0]!.id,v);};
  const situacion=(s:string)=>{estado(s==='otra-version'?'version-anterior':undefined);if(s==='revocado'){estado(VERSION_AVISO_GROQ);versiones.clear();}};
  const solicitud=(q:string,tokensIndex=0,p='proyecto-fixture')=>http(app,tokens[tokensIndex]!,q,p);
  beforeEach(async()=>{
    jest.spyOn(https,'request').mockImplementation(()=>{throw Error('RED_PROHIBIDA');});jest.spyOn(globalThis,'fetch').mockRejectedValue(Error('RED_PROHIBIDA'));
    versiones=new Map();consumidas=0;fallback=false;gateAbierto=false;activo=true;alGate=()=>undefined;
    const fixtures=new Map([['proyecto-fixture',await fixtureNatural(0)],['proyecto-equipo',await fixtureNatural(1,'proyecto-equipo')]]);
    fixtures.get('proyecto-equipo')!.instantanea.resumenProyecto.espacioId='espacio-equipo';
    const acceso={leerActual:async(p:string,u:string)=>{
      if(u===actores[2]!.id||!fixtures.has(p))return null;
      return{espacioId:p==='proyecto-fixture'?'espacio-fixture':'espacio-equipo',asistenteActivo:activo};
    }};
    jest.spyOn(PrismaResumenRetenido17A.prototype,'leerInstantaneaVisible').mockImplementation(async p=>fixtures.get(p)?.instantanea??null);
    jest.spyOn(PrismaResumenRetenido17A.prototype,'verificarActual').mockResolvedValue(true);
    const original=CapturaHerramientas17A.prototype.ejecutar;
    jest.spyOn(CapturaHerramientas17A.prototype,'ejecutar').mockImplementation(async function(this:CapturaHerramientas17A,n,a){
      if(n==='obtener_resumen_proyecto')return original.call(this,n,a);
      const f=fixtures.get((a as {proyectoId:string}).proyectoId)!;
      return{ok:true,datos:{datos:JSON.parse(JSON.stringify(f.datosHerramienta(n,a))) as unknown,verificarActual:async()=>({ok:true,datos:true})}};
    });
    query=jest.fn(async(s:{sql:string;values:unknown[]})=>{
      const u=s.values.find(v=>actores.some(a=>a.id===v)) as string;
      if(s.sql.includes('FOR SHARE'))return versiones.has(u)?[{version:versiones.get(u)}]:[];
      if(s.sql.includes('SELECT EXISTS')&&s.sql.includes('consentimiento_groq'))return[{vigente:versiones.get(u)===VERSION_AVISO_GROQ}];
      if(s.sql.includes('cuotas_asistente_diarias')){const admitida=consumidas<10;if(admitida)consumidas++;return[{admitida,retryAfterSegundos:10}];}
      throw Error('SQL_NO_PREVISTO');
    });
    execute=jest.fn(async(s:{sql:string;values:unknown[]})=>{
      if(s.sql.includes('INSERT INTO consentimiento_groq'))versiones.set(s.values[0] as string,s.values[1] as string);
      if(s.sql.includes('DELETE FROM consentimiento_groq'))versiones.delete(s.values[0] as string);
      return 1;
    });
    const db={$queryRaw:query,$executeRaw:execute,$transaction:async(fn:(tx:unknown)=>Promise<unknown>)=>fn({$queryRaw:query,$executeRaw:execute})} as unknown as PrismaService;
    reserva=jest.spyOn(PrismaPresupuestoLocal.prototype,'reservar').mockImplementation(async()=>{consumidas++;});finalizar=jest.spyOn(PrismaPresupuestoLocal.prototype,'finalizar').mockResolvedValue();
    proveedor=jest.spyOn(ProveedorGroqChat.prototype,'responder').mockResolvedValue({} as Awaited<ReturnType<ProveedorGroqChat['responder']>>);
    transporte=jest.spyOn(TransporteGroqHttps.prototype,'enviar').mockRejectedValue(Error('NO_TRANSPORTE'));
    fabrica=jest.spyOn(compositor,'componerAsistente17A').mockImplementation((_db,_id,_ac,_ctx,prov)=>({ejecutar:async()=>{
      await prov.responder({} as Parameters<typeof prov.responder>[0]);return{ok:true,datos:{respuesta:'Respuesta remota del proveedor ficticio'}};
    }}) as unknown as ReturnType<typeof compositor.componerAsistente17A>);
    const config=leerConfigGroq({AI_PROVIDER:'groq',AI_BASE_URL:GROQ_BASE_URL,AI_MODEL:GROQ_MODEL,AI_API_KEY:'fixture_no_real_0123456789',AI_FREE_ACCOUNT_APPROVED:'true',AI_PRIVACY_APPROVED:'true',AI_NOTICE_ACCEPTED:'true',AI_RATE_LIMITS_APPROVED:'true',AI_GROQ_RPM:'30',AI_GROQ_RPD:'1000',AI_GROQ_TPM:'8000',AI_GROQ_TPD:'200000',AI_GROQ_MAX_CONCURRENCY:'1'});
    if(config.provider!=='groq')throw Error('FIXTURE_CONFIG');
    let frontera:ReturnType<typeof componerFronteraGroq>;
    const verificar=async(t:string,u:string)=>(await new JwtIdentidadAsistente(jwt,usuarios,()=>t).verificarActual())?.usuarioId===u;
    const store=new ConsentimientoGroq(db);
    const m=await Test.createTestingModule({imports:[PassportModule.register({defaultStrategy:'jwt'}),JwtModule.register({secret:'SOLO_PRUEBA_PRIVACIDAD'}),ThrottlerModule.forRoot([{name:'default',ttl:60000,limit:100}])],controllers:[AsistenteGroqController,ConsentimientoGroqController,ConsumoLocalController],providers:[JwtStrategy,Jwt17B2Guard,{provide:ConfigService,useValue:{get:()=> 'SOLO_PRUEBA_PRIVACIDAD'}},{provide:USUARIO_REPOSITORY,useValue:usuarios},{provide:APP_GUARD,useClass:ThrottlerGuard},
      {provide:CONSENTIMIENTO_GROQ,useValue:{verificar,vigente:(u:string)=>store.vigente(u),aceptar:(u:string)=>store.aceptar(u),retirar:(u:string)=>store.retirar(u)}},
      {provide:CONSUMO_LOCAL,useValue:{verificar,leer:(u:string)=>frontera.consumoPropio(u)}},
      {provide:FRONTERA_17B2,inject:[JwtService],useFactory:()=>frontera=componerFronteraGroq({prisma:db,config,leerClave:clave,medirEntradaExacta:medir,exigirEgresoPrivado:gate,fallbackAutomatico:()=>fallback,identidad:t=>new JwtIdentidadAsistente(jwt,usuarios,()=>t),acceso})}]}).compile();
    app=m.createNestApplication({logger:false});app.setGlobalPrefix('api/v1');instalarTransportePrivado17B2(app);await app.init();jwt=m.get(JwtService);tokens=actores.map(a=>jwt.sign({sub:a.id,tokenVersion:1},{expiresIn:'5m'}));
  });
  afterEach(async()=>{await app?.close();jest.restoreAllMocks();jest.clearAllMocks();});
  function sinRemoto(){for(const spy of[reserva,finalizar,proveedor,transporte,fabrica,clave,medir,gate])expect(spy).not.toHaveBeenCalled();expect(JSON.stringify([...query.mock.calls,...execute.mock.calls])).not.toMatch(/consentimiento_groq|asistente_tokens_dia_local|asistente_reservas_local/);}
  test.each(['ausente','revocado','otra-version'])('local clásico y preparado sin consentimiento (%s), sin leerlo/escribirlo',async v=>{
    situacion(v);const antes=[...versiones];
    expect((await solicitud('cuantas tareas hay')).status).toBe(200);
    const r=await solicitud('cuantas tareas terminadas, en curso y sin hacer; tareas sin responsables');expect(r.status).toBe(200);expect(r.body.respuesta).toContain('Sin hacer (pendientes y en curso)');
    expect(consumidas).toBe(2);expect([...versiones]).toEqual(antes);sinRemoto();
  });
  test.each(['ausente','revocado','otra-version'])('orientación y ambigüedad con cuota agotada (%s) no exigen aceptación',async v=>{
    situacion(v);consumidas=10;
    const unknown=await solicitud('consulta fuera del catalogo');expect(unknown.status).toBe(200);expect(unknown.body.respuesta).toContain('no consume una consulta');
    const ambigua=await solicitud('detalle de "Entrega"');expect(ambigua.status).toBe(200);expect(ambigua.body.respuesta).toContain('varias tareas');expect(consumidas).toBe(10);sinRemoto();
  });
  test('primer uso de dos actores/espacios autorizados no crea consentimiento ni requiere modal previo',async()=>{
    for(const actor of[0,1])for(const p of['proyecto-fixture','proyecto-equipo'])expect((await solicitud('tareas sin responsables',actor,p)).status).toBe(200);
    expect(consumidas).toBe(4);expect(versiones.size).toBe(0);sinRemoto();
  });
  test('fallback futuro habilitado no exige aceptación para local clásico, preparado o ambiguo',async()=>{
    fallback=true;gateAbierto=true;
    expect((await solicitud('cuantas tareas hay')).status).toBe(200);expect((await solicitud('tareas sin responsables')).status).toBe(200);
    const r=await solicitud('detalle de "Entrega"');expect(r.status).toBe(200);expect(r.body.respuesta).toContain('varias tareas');expect(consumidas).toBe(2);sinRemoto();
  });
  test('no consentimiento no rebaja JWT, visibilidad ni flag incluso para desconocidas',async()=>{
    for(const q of['cuantas tareas hay','consulta desconocida']){
      expect((await http(app,null,q)).status).toBe(401);expect((await solicitud(q,2)).status).toBe(404);expect((await solicitud(q,0,'ajeno')).status).toBe(404);
      activo=false;expect((await solicitud(q)).status).toBe(403);activo=true;
    }
    expect(consumidas).toBe(0);sinRemoto();
  });
  test('cuota compartida10 y throttler permanecen para locales sin consentimiento',async()=>{
    for(let i=0;i<10;i++)expect((await solicitud('cuantas tareas hay')).status).toBe(200);
    expect((await solicitud('cuantas tareas hay')).status).toBe(429);expect(consumidas).toBe(10);
    for(let i=0;i<89;i++)expect((await solicitud('consulta desconocida')).status).toBe(200);
    expect((await solicitud('consulta desconocida')).status).toBe(429);sinRemoto();
  });
  test.each(['ausente','revocado','otra-version'])('remoto futuro activado DOBLE (%s)403 antes de gate/reserva/proveedor',async v=>{
    situacion(v);fallback=true;gateAbierto=true;const r=await solicitud('compara con el mes anterior');expect(r.status).toBe(403);expect(consumidas).toBe(0);
    for(const spy of[reserva,finalizar,proveedor,transporte,fabrica,clave,medir,gate])expect(spy).not.toHaveBeenCalled();expect(execute).not.toHaveBeenCalled();
    expect(PrismaResumenRetenido17A.prototype.leerInstantaneaVisible).not.toHaveBeenCalled();
  });
  test('remoto con versión vigente sí llega al proveedor ficticio; no transporte real',async()=>{
    estado(VERSION_AVISO_GROQ);fallback=true;gateAbierto=true;
    const r=await solicitud('compara con el mes anterior');expect(r).toEqual({status:200,body:{respuesta:'Respuesta remota del proveedor ficticio'}});expect(consumidas).toBe(1);
    expect(proveedor).toHaveBeenCalledTimes(1);expect(reserva).toHaveBeenCalledTimes(1);expect(finalizar).toHaveBeenCalledTimes(1);expect(query.mock.calls.filter(([s]:[{sql:string}])=>s.sql.includes('SELECT EXISTS'))).toHaveLength(3);
    expect(transporte).not.toHaveBeenCalled();expect(clave).not.toHaveBeenCalled();expect(execute).not.toHaveBeenCalled();expect(https.request).not.toHaveBeenCalled();expect(globalThis.fetch).not.toHaveBeenCalled();
  });
  test('remoto comprueba consentimiento del actor actual, no el de otro miembro',async()=>{
    estado(VERSION_AVISO_GROQ);fallback=true;gateAbierto=true;expect((await solicitud('compara con el mes anterior',1)).status).toBe(403);expect(proveedor).not.toHaveBeenCalled();expect(consumidas).toBe(0);
  });
  test('gate remoto cerrado con aceptación vigente no reserva ni cambia a local',async()=>{
    estado(VERSION_AVISO_GROQ);fallback=true;gateAbierto=false;expect((await solicitud('compara con el mes anterior')).status).toBe(503);expect(reserva).not.toHaveBeenCalled();expect(proveedor).not.toHaveBeenCalled();expect(execute).not.toHaveBeenCalled();
  });
  test('cambio del gate/fallback durante orientación no eleva una petición local a remota',async()=>{
    gateAbierto=true;fallback=false;expect((await solicitud('consulta desconocida')).status).toBe(200);expect(consumidas).toBe(0);sinRemoto();
  });
  test('reapertura de fallback/gate durante lectura preparada no transforma local en remoto',async()=>{
    const f=await fixtureNatural(0);
    jest.spyOn(PrismaResumenRetenido17A.prototype,'leerInstantaneaVisible').mockImplementation(async()=>{fallback=true;gateAbierto=true;return f.instantanea;});
    expect((await solicitud('tareas sin responsables')).status).toBe(200);expect(consumidas).toBe(1);expect(versiones.size).toBe(0);sinRemoto();
  });
  test('gate que retira versión tras precondición no permite proveedor por una aceptación anterior',async()=>{
    estado(VERSION_AVISO_GROQ);fallback=true;gateAbierto=true;alGate=()=>versiones.clear();
    expect((await solicitud('compara con el mes anterior')).status).toBe(403);expect(fabrica).not.toHaveBeenCalled();expect(proveedor).not.toHaveBeenCalled();expect(execute).not.toHaveBeenCalled();
  });
  test('revocación después de reserva remota impide construir/invocar proveedor, sin refund ficticio',async()=>{
    estado(VERSION_AVISO_GROQ);fallback=true;gateAbierto=true;reserva.mockImplementation(async()=>{consumidas++;versiones.clear();});
    expect((await solicitud('compara con el mes anterior')).status).toBe(403);expect(consumidas).toBe(1);expect(fabrica).not.toHaveBeenCalled();expect(proveedor).not.toHaveBeenCalled();expect(execute).not.toHaveBeenCalled();
  });
  test('retirada durante respuesta remota descarta el texto; local siguiente sigue permitido',async()=>{
    estado(VERSION_AVISO_GROQ);fallback=true;gateAbierto=true;proveedor.mockImplementation(async()=>{versiones.clear();return{};});
    const r=await solicitud('compara con el mes anterior');expect(r.status).toBe(403);expect(r.body.respuesta).toBeUndefined();expect(consumidas).toBe(1);
    expect((await solicitud('cuantas tareas hay')).status).toBe(200);expect(consumidas).toBe(2);expect(proveedor).toHaveBeenCalledTimes(1);expect(JSON.stringify(execute.mock.calls)).not.toMatch(/consentimiento_groq|asistente_tokens_dia_local|asistente_reservas_local/);
  });
  test('fallo de lectura de consentimiento solo bloquea remoto; local no lo consulta',async()=>{
    query.mockImplementation(async(s:{sql:string})=>{if(s.sql.includes('consentimiento_groq'))throw Error('STORE_OFF');return[{admitida:true,retryAfterSegundos:10}];});
    expect((await solicitud('cuantas tareas hay')).status).toBe(200);fallback=true;gateAbierto=true;
    expect((await solicitud('compara con el mes anterior')).status).toBe(503);expect(proveedor).not.toHaveBeenCalled();expect(reserva).not.toHaveBeenCalled();
  });
  test('GET estado/consumo propios no exigen aceptación; local no altera aceptado:false',async()=>{
    const ruta='/api/v1/asistente/consentimiento';expect((await http(app,tokens[0]!,undefined,undefined,'GET',ruta)).body).toEqual({version:VERSION_AVISO_GROQ,aceptado:false});
    expect((await solicitud('cuantas tareas hay')).status).toBe(200);
    expect((await http(app,tokens[0]!,undefined,undefined,'GET',ruta)).body.aceptado).toBe(false);
    jest.spyOn(PrismaPresupuestoLocal.prototype,'consumo').mockResolvedValue({version:'groq-por-llamada-v2',disponibilidad:{local:{saldoConsultas:9,admisiblePorCuota:true}}} as Awaited<ReturnType<PrismaPresupuestoLocal['consumo']>>);
    expect((await http(app,tokens[0]!,undefined,undefined,'GET','/api/v1/asistente/consumo')).status).toBe(200);expect(JSON.stringify(execute.mock.calls)).not.toMatch(/consentimiento_groq|asistente_tokens_dia_local|asistente_reservas_local/);
  });
  test('GET/POST/DELETE consentimiento mantienen contrato: solo acción explícita muta doble RAM',async()=>{
    const ruta='/api/v1/asistente/consentimiento';
    expect((await http(app,tokens[0]!,undefined,undefined,'POST',ruta,{version:'otra'})).status).toBe(400);expect(execute).not.toHaveBeenCalled();
    expect((await http(app,tokens[0]!,undefined,undefined,'POST',ruta,{version:VERSION_AVISO_GROQ})).body.aceptado).toBe(true);
    expect((await http(app,tokens[1]!,undefined,undefined,'GET',ruta)).body.aceptado).toBe(false);
    expect((await http(app,tokens[0]!,undefined,undefined,'DELETE',ruta)).body.aceptado).toBe(false);expect(execute).toHaveBeenCalledTimes(2);
  });
  test.each(['estado de tarea diseño 0 y pruebas','prioridad de tarea diseño 0 y pruebas','fecha limite de tarea diseño 0 y pruebas','responsable de tarea diseño 0 y pruebas'])('Entidades HTTP sin comillas: %s',async q=>{
    const r=await solicitud(q);expect(r.status).toBe(200);expect(consumidas).toBe(1);expect(r.body.respuesta).toBeDefined();expect(r.body.respuesta).not.toMatch(/registro-interno|persona-interna|UTC|America|calculadoEn|proyectoId|meta|no pude identificar/i);
    ejemplos.push({pregunta:q,respuesta:r.body.respuesta,status:r.status});
    if(q.startsWith('estado'))expect(r.body.respuesta).toBe('pendiente.');
    if(q.startsWith('prioridad'))expect(r.body.respuesta).toBe('alta.');
    if(q.startsWith('fecha')){expect(r.body.respuesta).toContain('diciembre de 2026');expect(r.body.respuesta).not.toMatch(/prioridad|responsable|pendiente/);}
    if(q.startsWith('responsable'))expect(r.body.respuesta).toBe('«Luz [0]+ y Mar».');sinRemoto();
  });
  test('Entidades HTTP dos contextos y cuenta ajena: selector jamás resuelve fuera del proyecto',async()=>{
    expect((await solicitud('prioridad de tarea diseño 1 y pruebas',1,'proyecto-equipo')).body.respuesta).toBe('urgente.');
    const ausente=await solicitud('prioridad de tarea diseño 1 y pruebas');expect(ausente.status).toBe(200);expect(ausente.body.respuesta).not.toContain('urgente.');expect(consumidas).toBe(1);
    expect((await solicitud('prioridad de tarea diseño 0 y pruebas',2)).status).toBe(404);sinRemoto();
  });
  test('Entidades HTTP compuesta atributos todos, desconocida no parcial ni cargo, sin consentimiento',async()=>{
    const r=await solicitud('responsable y fecha limite de tarea diseño 0 y pruebas; prioridad de tarea diseño 0 y pruebas');expect(r.status).toBe(200);expect(r.body.respuesta).toContain('Luz [0]+ y Mar');expect(r.body.respuesta).toContain('diciembre de 2026');expect(r.body.respuesta).toContain('alta.');expect(consumidas).toBe(1);
    const unknown=await solicitud('responsable de tarea diseño 0 y pruebas; envía correo');expect(unknown.status).toBe(200);expect(unknown.body.respuesta).not.toContain('Luz');expect(consumidas).toBe(1);sinRemoto();
  });
});
