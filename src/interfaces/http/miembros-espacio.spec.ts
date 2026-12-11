import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { EspaciosController } from './espacios.controller';
import { EspaciosService } from '../../aplicacion/espacios/espacios.service';
import { JwtStrategy } from './jwt.strategy';
import { USUARIO_REPOSITORY } from '../../dominio/puertos/usuario.repository';

describe('RF07 HTTP fixture: JWT, directorio, DTO y rutas existentes', () => {
  let app: INestApplication, token: string;
  const s = { listarMiembros: jest.fn(), cambiarRol: jest.fn(), quitarMiembro: jest.fn(), salir: jest.fn() };
  beforeAll(async () => {
    const m = await Test.createTestingModule({ imports: [PassportModule.register({ defaultStrategy: 'jwt' }), JwtModule.register({ secret: 'MIEMBROS_FIXTURE_NO_REAL' })], controllers: [EspaciosController], providers: [JwtStrategy, { provide: ConfigService, useValue: { get: () => 'MIEMBROS_FIXTURE_NO_REAL' } }, { provide: USUARIO_REPOSITORY, useValue: { buscarPorId: async () => ({ id: 'a', tokenVersion: 1 }) } }, { provide: EspaciosService, useValue: s }] }).compile();
    app = m.createNestApplication({ logger: false }); app.setGlobalPrefix('api/v1'); app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true })); await app.init(); token = m.get(JwtService).sign({ sub: 'a', tokenVersion: 1 });
  });
  afterAll(async () => { await app.close(); });
  beforeEach(() => { jest.clearAllMocks(); s.listarMiembros.mockResolvedValue({ datos: [], meta: { pagina: 1, tamanoPagina: 20, total: 2, totalPaginas: 1, totalAdministradores: 2 } }); s.cambiarRol.mockResolvedValue({ usuarioId: 'b', espacioId: 'e', rol: 'MIEMBRO' }); });
  const api = () => request(app.getHttpServer());
  it.each(['get', 'patch', 'delete'] as const)('%s sinJWT401', async method => { await api()[method]('/api/v1/espacios/e/miembros' + (method === 'get' ? '' : '/b')).expect(401); });
  it('GET delega identidad de sesión/paginación y es privado', async () => {
    const r = await api().get('/api/v1/espacios/e/miembros?page=2&pageSize=10').set('Authorization', 'Bearer ' + token).expect(200).expect('Cache-Control', 'private, no-store');
    expect(r.body.meta.totalAdministradores).toBe(2);
    expect(s.listarMiembros).toHaveBeenCalledWith('e', 'a', { page: 2, pageSize: 10 });
  });
  it.each(['page=0', 'pageSize=101', 'usuarioId=otro', 'rol=ADMINISTRADOR', 'email=otro@example.invalid'])('GET rechaza query %s', async q => {
    await api().get('/api/v1/espacios/e/miembros?' + q).set('Authorization', 'Bearer ' + token).expect(400); expect(s.listarMiembros).not.toHaveBeenCalled();
  });
  it.each([{ rol: 'GLOBAL' }, { rol: 'MIEMBRO', actorId: 'otro' }, {}])('PATCH rechaza rol/identidad inválidos %j', async body => {
    await api().patch('/api/v1/espacios/e/miembros/b').set('Authorization', 'Bearer ' + token).send(body).expect(400); expect(s.cambiarRol).not.toHaveBeenCalled();
  });
  it('PATCH200, DELETE204, salir/me204 no colisionan ni toman actor del cliente', async () => {
    await api().patch('/api/v1/espacios/e/miembros/b').set('Authorization', 'Bearer ' + token).send({ rol: 'MIEMBRO' }).expect(200);
    expect(s.cambiarRol).toHaveBeenCalledWith('e', 'a', 'b', { rol: 'MIEMBRO' });
    await api().delete('/api/v1/espacios/e/miembros/b').set('Authorization', 'Bearer ' + token).expect(204);
    expect(s.quitarMiembro).toHaveBeenCalledWith('e', 'a', 'b');
    await api().delete('/api/v1/espacios/e/miembros/me').set('Authorization', 'Bearer ' + token).expect(204);
    expect(s.salir).toHaveBeenCalledWith('e', 'a');
  });
});
