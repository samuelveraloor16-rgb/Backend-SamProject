import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PassportModule } from '@nestjs/passport';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { USUARIO_REPOSITORY } from '../../../dominio/puertos/usuario.repository';
import { JwtIdentidadAsistente } from '../../../infraestructura/seguridad/jwt-identidad-asistente';
import { JwtStrategy } from '../jwt.strategy';
import { Jwt17B2Guard } from './jwt-17b2.guard';
import { ConsentimientoGroqController, CONSENTIMIENTO_GROQ } from './consentimiento-groq.controller';
import { AsistenteGroqController } from './asistente-groq.controller';
import { FRONTERA_17B2, FronteraAsistente17B2 } from './frontera-17b2';
import { instalarTransportePrivado17B2 } from './transporte-17b2';
import { error17B2 } from './errores-17b2';
import { VERSION_AVISO_GROQ, validarConsultaGroqPersistente } from './aviso-groq';

describe('Consentimiento persistente: HTTP con actores exclusivamente ficticios',()=>{
  let app:INestApplication; let jwt:JwtService; let uno:string; let dos:string; let fallo=false;
  const estado=new Map<string,string>();
  const usuarios={buscarPorId:async(id:string)=>['uno','dos'].includes(id)?{id,tokenVersion:1}:null};
  const reserva=jest.fn(async()=>{}); const ejecutar=jest.fn(async()=>({ok:true,datos:{respuesta:'fixture'}}));
  const vigente=async(id:string)=>{if(fallo) throw Error('SQL');return estado.get(id)===VERSION_AVISO_GROQ;};
  beforeAll(async()=>{
    const m=await Test.createTestingModule({imports:[PassportModule.register({defaultStrategy:'jwt'}),JwtModule.register({secret:'SOLO_FICTICIO_NO_USAR_EN_PRODUCCION'})],
      controllers:[ConsentimientoGroqController,AsistenteGroqController],providers:[JwtStrategy,Jwt17B2Guard,
        {provide:ConfigService,useValue:{get:()=> 'SOLO_FICTICIO_NO_USAR_EN_PRODUCCION'}},{provide:USUARIO_REPOSITORY,useValue:usuarios},
        {provide:CONSENTIMIENTO_GROQ,inject:[JwtService],useFactory:(j:JwtService)=>({verificar:async(t:string,id:string)=>(await new JwtIdentidadAsistente(j,usuarios as never,()=>t).verificarActual())?.usuarioId===id,
          vigente,aceptar:async(id:string)=>{if(fallo) throw Error('SQL');estado.set(id,VERSION_AVISO_GROQ);},retirar:async(id:string)=>{if(fallo) throw Error('SQL');estado.delete(id);}})},
        {provide:FRONTERA_17B2,inject:[JwtService],useFactory:(j:JwtService)=>new FronteraAsistente17B2({
          identidad:t=>new JwtIdentidadAsistente(j,usuarios as never,()=>t),acceso:{leerActual:async()=>({espacioId:'espacio',asistenteActivo:true})},validarConsulta:validarConsultaGroqPersistente,
          verificarConsentimiento:async id=>{try{if(!await vigente(id)) throw error17B2('CONSENTIMIENTO_REQUERIDO');}catch(e){if(e instanceof Error && 'getStatus' in e) throw e;throw error17B2('NO_DISPONIBLE');}},
          cuota:{reservar:reserva},crear:()=>({ejecutar})})}]}).compile();
    app=m.createNestApplication({logger:false});instalarTransportePrivado17B2(app);app.setGlobalPrefix('api/v1');await app.init();
    jwt=m.get(JwtService);uno=jwt.sign({sub:'uno',tokenVersion:1},{expiresIn:'5m'});dos=jwt.sign({sub:'dos',tokenVersion:1},{expiresIn:'5m'});
  });
  afterAll(async()=>app.close());
  beforeEach(()=>{estado.clear();fallo=false;jest.clearAllMocks();});
  const url='/api/v1/asistente/consentimiento';
  test('requiere JWT; estado inicial no infiere aceptación',async()=>{
    await request(app.getHttpServer()).get(url).expect(401);
    const r=await request(app.getHttpServer()).get(url).auth(uno,{type:'bearer'}).expect(200);
    expect(r.body).toEqual({version:VERSION_AVISO_GROQ,aceptado:false});
  });
  test('solo versión exacta sin identidad ni extras, rechazo de versión vieja',async()=>{
    for(const body of [{version:'vieja'},{version:VERSION_AVISO_GROQ,usuarioId:'dos'},{}])
      await request(app.getHttpServer()).post(url).auth(uno,{type:'bearer'}).send(body).expect(400);
    expect(estado.size).toBe(0);
  });
  test('aceptación explícita solo del actor y retirada idempotente',async()=>{
    await request(app.getHttpServer()).post(url).auth(uno,{type:'bearer'}).send({version:VERSION_AVISO_GROQ}).expect(200,{version:VERSION_AVISO_GROQ,aceptado:true});
    await request(app.getHttpServer()).get(url).auth(dos,{type:'bearer'}).expect(200,{version:VERSION_AVISO_GROQ,aceptado:false});
    for(let i=0;i<2;i++) await request(app.getHttpServer()).delete(url).auth(uno,{type:'bearer'}).expect(200,{version:VERSION_AVISO_GROQ,aceptado:false});
  });
  test('falta, versión anterior y retirada impiden cuota y egreso',async()=>{
    const consultar=()=>request(app.getHttpServer()).post('/api/v1/proyectos/p/asistente/consultas').auth(uno,{type:'bearer'}).send({pregunta:'sintetica'});
    await consultar().expect(403,{statusCode:403,message:'Consentimiento del asistente requerido',error:'Forbidden'});
    estado.set('uno','vieja'); await consultar().expect(403);
    estado.set('uno',VERSION_AVISO_GROQ); await consultar().expect(200);
    await request(app.getHttpServer()).delete(url).auth(uno,{type:'bearer'}).expect(200);
    await consultar().expect(403);expect(reserva).toHaveBeenCalledTimes(1);expect(ejecutar).toHaveBeenCalledTimes(1);
  });
  test('fallo SQL produce 503 sin reserva ni proveedor',async()=>{
    fallo=true;await request(app.getHttpServer()).get(url).auth(uno,{type:'bearer'}).expect(503);
    await request(app.getHttpServer()).post('/api/v1/proyectos/p/asistente/consultas').auth(uno,{type:'bearer'}).send({pregunta:'sintetica'}).expect(503);
    expect(reserva).not.toHaveBeenCalled();expect(ejecutar).not.toHaveBeenCalled();
  });
  test('el body legacy aceptado por sintaxis no concede consentimiento ni toca cuota',async()=>{
    await request(app.getHttpServer()).post('/api/v1/proyectos/p/asistente/consultas').auth(uno,{type:'bearer'})
      .send({pregunta:'sintetica',aceptacion:{version:VERSION_AVISO_GROQ,acepto:true}}).expect(403);
    expect(estado.size).toBe(0);expect(reserva).not.toHaveBeenCalled();expect(ejecutar).not.toHaveBeenCalled();
  });
});
