import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PassportModule } from '@nestjs/passport';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { USUARIO_REPOSITORY } from '../../../dominio/puertos/usuario.repository';
import { LecturaAsistenteNoDisponible } from '../../../dominio/puertos/resumen-proyecto-asistente.port';
import { JwtIdentidadAsistente } from '../../../infraestructura/seguridad/jwt-identidad-asistente';
import { JwtStrategy } from '../jwt.strategy';
import { AsistenteGroqController } from './asistente-groq.controller';
import { CONSUMO_LOCAL, ConsumoLocalController } from './consumo-local.controller';
import { FRONTERA_17B2, FronteraAsistente17B2 } from './frontera-17b2';
import { Jwt17B2Guard } from './jwt-17b2.guard';
import { instalarTransportePrivado17B2 } from './transporte-17b2';
import { validarConsultaGroq, VERSION_AVISO_GROQ } from './aviso-groq';
import * as telemetria from './telemetria-groq';

describe('HTTP LAN aislado: JWT fixture, ningún actor/SQL/DPAPI/egreso real',()=>{
  let app:INestApplication,jwt:JwtService,token:string;
  const actor={id:'actor-tecnico-fixture',tokenVersion:7,email:'fixture@example.invalid',nombre:'Fixture',fotoUrl:null,passwordHash:'FICTICIO',resetTokenHash:null,resetTokenExpires:null,creadoEn:new Date('2026-01-01'),actualizadoEn:new Date('2026-01-01')};
  const usuarios={buscarPorId:async(id:string)=>id===actor.id?actor:null};
  const reservar=jest.fn(async()=>{});
  const proveedor=jest.fn(async()=>{throw new LecturaAsistenteNoDisponible();});
  const leer=jest.fn(async(usuarioId:string)=>({actorPropio:usuarioId===actor.id,proveedorActivo:true,invocacionDisponible:true}));
  beforeAll(async()=>{
    const m=await Test.createTestingModule({imports:[PassportModule.register({defaultStrategy:'jwt'}),JwtModule.register({secret:'FICTICIO_SOLO_PRUEBA_SIN_USUARIOS_REALES'})],
      controllers:[AsistenteGroqController,ConsumoLocalController],providers:[JwtStrategy,Jwt17B2Guard,
        {provide:ConfigService,useValue:{get:()=> 'FICTICIO_SOLO_PRUEBA_SIN_USUARIOS_REALES'}},{provide:USUARIO_REPOSITORY,useValue:usuarios},
        {provide:FRONTERA_17B2,inject:[JwtService],useFactory:(j:JwtService)=>new FronteraAsistente17B2({
          identidad:t=>new JwtIdentidadAsistente(j,usuarios,()=>t),validarConsulta:validarConsultaGroq,
          acceso:{leerActual:async()=>({espacioId:'espacio-fixture',asistenteActivo:true})},cuota:{reservar},crear:()=>({ejecutar:proveedor})})},
        {provide:CONSUMO_LOCAL,inject:[JwtService],useFactory:(j:JwtService)=>({verificar:async(t:string,id:string)=>(await new JwtIdentidadAsistente(j,usuarios,()=>t).verificarActual())?.usuarioId===id,leer})},
      ]}).compile();
    app=m.createNestApplication({logger:false});instalarTransportePrivado17B2(app);app.setGlobalPrefix('api/v1');await app.init();
    jwt=m.get(JwtService);token=jwt.sign({sub:actor.id,tokenVersion:actor.tokenVersion},{expiresIn:'5m'});
  });
  afterAll(async()=>{await app?.close();});
  beforeEach(()=>jest.clearAllMocks());
  test('sin JWT ambas rutas son401, incluso body sin aceptación',async()=>{
    await request(app.getHttpServer()).get('/api/v1/asistente/consumo').expect(401);
    await request(app.getHttpServer()).post('/api/v1/proyectos/proyecto-fixture/asistente/consultas').send({pregunta:'Sintético'}).expect(401);
    expect(reservar).not.toHaveBeenCalled();expect(proveedor).not.toHaveBeenCalled();
  });
  test('guard registra JWT rechazado y admitido con etapas sin credencial',async()=>{
    const eventos=jest.fn();const spy=jest.spyOn(telemetria,'telemetriaSolicitudGroq').mockReturnValue(eventos);
    try {
      await request(app.getHttpServer()).post('/api/v1/proyectos/proyecto-fixture/asistente/consultas').send({pregunta:'Sintético'}).expect(401);
      expect(eventos.mock.calls).toEqual([['INICIO'],['JWT_RECHAZADO']]);
      eventos.mockClear();
      await request(app.getHttpServer()).post('/api/v1/proyectos/proyecto-fixture/asistente/consultas').auth(token,{type:'bearer'}).send({pregunta:'Sintético'}).expect(400);
      expect(eventos.mock.calls).toEqual([['INICIO'],['JWT_OK']]);
      expect(JSON.stringify(eventos.mock.calls)).not.toContain(token);
    } finally { spy.mockRestore(); }
  });
  test('JWT fixture vigente pero falta aceptación:400 antes de cuota/proveedor',async()=>{
    await request(app.getHttpServer()).post('/api/v1/proyectos/proyecto-fixture/asistente/consultas').auth(token,{type:'bearer'}).send({pregunta:'Sintético'}).expect(400);
    expect(reservar).not.toHaveBeenCalled();expect(proveedor).not.toHaveBeenCalled();
  });
  test('consumo autenticado usa solo actor verificado, no selector de tercero',async()=>{
    const r=await request(app.getHttpServer()).get('/api/v1/asistente/consumo').auth(token,{type:'bearer'}).expect(200);
    expect(r.body).toEqual({actorPropio:true,proveedorActivo:true,invocacionDisponible:true});expect(leer).toHaveBeenCalledWith(actor.id);
    await request(app.getHttpServer()).get('/api/v1/asistente/consumo?usuarioId=otro').auth(token,{type:'bearer'}).expect(400);
  });
  test('tokenVersion anterior permanece401 sin cuota/proveedor',async()=>{
    const viejo=jwt.sign({sub:actor.id,tokenVersion:actor.tokenVersion-1},{expiresIn:'5m'});
    await request(app.getHttpServer()).get('/api/v1/asistente/consumo').auth(viejo,{type:'bearer'}).expect(401);
    expect(leer).not.toHaveBeenCalled();
  });
  test('caída DOBLE proveedor produce503 sanitizado; GET consumo sigue disponible',async()=>{
    const r=await request(app.getHttpServer()).post('/api/v1/proyectos/proyecto-fixture/asistente/consultas').auth(token,{type:'bearer'})
      .send({pregunta:'Sintético',aceptacion:{version:VERSION_AVISO_GROQ,acepto:true}}).expect(503);
    expect(r.body).toEqual({statusCode:503,message:'Servicio no disponible',error:'Service Unavailable'});
    expect(reservar).toHaveBeenCalledTimes(1);expect(proveedor).toHaveBeenCalledTimes(1);
    await request(app.getHttpServer()).get('/api/v1/asistente/consumo').auth(token,{type:'bearer'}).expect(200);
  });
});
