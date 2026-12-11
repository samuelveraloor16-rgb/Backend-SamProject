import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { EspaciosController, InvitacionesController } from './espacios.controller';
import { EspaciosService } from '../../aplicacion/espacios/espacios.service';
import { JwtStrategy } from './jwt.strategy';
import { USUARIO_REPOSITORY } from '../../dominio/puertos/usuario.repository';

describe('RF06 HTTP interno: contrato, identidad y DTO (solo fixture)',()=>{
  let app:INestApplication,token:string;
  const servicio={invitar:jest.fn(),listarInvitacionesPendientes:jest.fn(),aceptarInvitacionPorId:jest.fn(),rechazarInvitacion:jest.fn(),aceptarInvitacion:jest.fn()};
  beforeAll(async()=>{
    const m=await Test.createTestingModule({imports:[PassportModule.register({defaultStrategy:'jwt'}),JwtModule.register({secret:'INVITACIONES_FIXTURE_NO_REAL'})],controllers:[EspaciosController,InvitacionesController],providers:[JwtStrategy,{provide:ConfigService,useValue:{get:()=> 'INVITACIONES_FIXTURE_NO_REAL'}},{provide:USUARIO_REPOSITORY,useValue:{buscarPorId:async(id:string)=>id==='actor-fixture'?{id,tokenVersion:1}:null}},{provide:EspaciosService,useValue:servicio}]}).compile();
    app=m.createNestApplication({logger:false});app.setGlobalPrefix('api/v1');app.useGlobalPipes(new ValidationPipe({transform:true,whitelist:true,forbidNonWhitelisted:true}));await app.init();token=m.get(JwtService).sign({sub:'actor-fixture',tokenVersion:1});
  });
  afterAll(async()=>{await app.close();});
  beforeEach(()=>{
    jest.clearAllMocks();servicio.invitar.mockResolvedValue({id:'invite-fixture',email:'b@example.invalid',rol:'MIEMBRO',expiraEn:'2027-01-01T00:00:00Z'});
    servicio.listarInvitacionesPendientes.mockResolvedValue({datos:[],meta:{pagina:1,tamanoPagina:20,total:0,totalPaginas:0}});
    servicio.aceptarInvitacionPorId.mockResolvedValue({espacio:{id:'esp-fixture',nombre:'Equipo sintético',miRol:'MIEMBRO'},mensaje:'Invitación aceptada'});
    servicio.rechazarInvitacion.mockResolvedValue({mensaje:'Invitación rechazada'});servicio.aceptarInvitacion.mockResolvedValue({mensaje:'Invitación aceptada'});
  });
  const api=()=>request(app.getHttpServer());
  test.each(['/invitaciones/recibidas','/invitaciones/enviadas'])('GET%s sinJWT401',async ruta=>{await api().get('/api/v1'+ruta).expect(401);expect(servicio.listarInvitacionesPendientes).not.toHaveBeenCalled();});
  test.each([['recibidas','RECIBIDAS'],['enviadas','ENVIADAS']])('GET %s vincula usuario servidor y paginación',async(ruta,tipo)=>{
    await api().get('/api/v1/invitaciones/'+ruta).set('Authorization','Bearer '+token).expect(200).expect('Cache-Control','private, no-store');
    expect(servicio.listarInvitacionesPendientes).toHaveBeenCalledWith('actor-fixture',tipo,{page:1,pageSize:20});
  });
  test.each(['?page=0','?pageSize=101','?usuarioId=ajeno','?email=b@example.invalid','?estado=ACEPTADA'])('listado rechaza query%s',async query=>{
    await api().get('/api/v1/invitaciones/recibidas'+query).set('Authorization','Bearer '+token).expect(400);expect(servicio.listarInvitacionesPendientes).not.toHaveBeenCalled();
  });
  test('crear normaliza correo y nunca admite actor/rol fuera de DTO',async()=>{
    const r=await api().post('/api/v1/espacios/esp-fixture/invitaciones').set('Authorization','Bearer '+token).send({email:'  B@EXAMPLE.INVALID ',rol:'MIEMBRO'}).expect(201);
    expect(servicio.invitar).toHaveBeenCalledWith('esp-fixture','actor-fixture',{email:'b@example.invalid',rol:'MIEMBRO'});expect(r.body).not.toHaveProperty('token');expect(r.body).not.toHaveProperty('tokenHash');
    await api().post('/api/v1/espacios/esp-fixture/invitaciones').set('Authorization','Bearer '+token).send({email:'b@example.invalid',usuarioId:'otro'}).expect(400);
  });
  test.each(['NO_ROL','admin',''])('crear rechaza rol inválido %s',async rol=>{await api().post('/api/v1/espacios/esp-fixture/invitaciones').set('Authorization','Bearer '+token).send({email:'b@example.invalid',rol}).expect(400);});
  test('aceptar y rechazar porID son rutas distintas del token legado',async()=>{
    await api().post('/api/v1/invitaciones/recibidas/invite-fixture/aceptar').set('Authorization','Bearer '+token).expect(200);
    expect(servicio.aceptarInvitacionPorId).toHaveBeenCalledWith('invite-fixture','actor-fixture');
    await api().post('/api/v1/invitaciones/recibidas/invite-fixture/rechazar').set('Authorization','Bearer '+token).expect(200);
    expect(servicio.rechazarInvitacion).toHaveBeenCalledWith({id:'invite-fixture'},'actor-fixture');
    await api().post('/api/v1/invitaciones/token-fixture/aceptar').set('Authorization','Bearer '+token).expect(200);expect(servicio.aceptarInvitacion).toHaveBeenCalledWith('token-fixture','actor-fixture');
  });
  test.each(['aceptar','rechazar'])('%s no acepta body de identidad o rol',async accion=>{
    await api().post('/api/v1/invitaciones/recibidas/invite-fixture/'+accion).set('Authorization','Bearer '+token).send({usuarioId:'ajeno',rol:'ADMINISTRADOR'}).expect(400);expect(servicio.aceptarInvitacionPorId).not.toHaveBeenCalled();expect(servicio.rechazarInvitacion).not.toHaveBeenCalled();
  });
});
