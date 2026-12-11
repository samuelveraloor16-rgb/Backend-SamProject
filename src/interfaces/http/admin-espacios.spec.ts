import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AdminEspaciosService } from '../../aplicacion/admin/admin-espacios.service';
import { EspaciosService } from '../../aplicacion/espacios/espacios.service';
import { ProyectosService } from '../../aplicacion/proyectos/proyectos.service';
import { MetricasService } from '../../aplicacion/metricas/metricas.service';
import { ESPACIO_REPOSITORY } from '../../dominio/puertos/espacio.repository';
import { PROYECTO_REPOSITORY } from '../../dominio/puertos/proyecto.repository';
import { USUARIO_REPOSITORY } from '../../dominio/puertos/usuario.repository';
import { AdminEspaciosController } from './admin-espacios.controller';
import { JwtStrategy } from './jwt.strategy';
import { HttpExceptionFilter } from './http-exception.filter';

describe('RF29/31 HTTP JWT real, puertos dobles, sin AppModule/BD', () => {
  let app: INestApplication;
  let role: string;
  const metricas = jest.fn();
  const jwt = new JwtService({ secret: 'qa-admin-only' });
  const token = (id = 'admin') => `Bearer ${jwt.sign({ sub: id, tokenVersion: 0, rol: 'ADMINISTRADOR' })}`;
  const urls = ['/admin/espacios', '/admin/espacios/s', '/admin/espacios/s/proyectos', '/admin/espacios/s/proyectos/p/metricas'];
  beforeEach(async () => {
    role = 'ADMINISTRADOR'; metricas.mockReset(); metricas.mockResolvedValue({ total: 3 });
    const module = await Test.createTestingModule({ controllers: [AdminEspaciosController], providers: [
      AdminEspaciosService, JwtStrategy,
      { provide: ConfigService, useValue: { get: () => 'qa-admin-only' } },
      { provide: USUARIO_REPOSITORY, useValue: { buscarPorId: async (id: string) => ({ id, tokenVersion: 0 }) } },
      { provide: ESPACIO_REPOSITORY, useValue: {
        obtenerMembresia: async (space: string, id: string) => space !== 's' || id === 'outsider' ? null : { rol: id === 'member' ? 'MIEMBRO' : role },
        listarDeUsuario: async (id: string) => id === 'admin' ? [{ espacio: { id: 's', creadoEn: new Date(0) }, miRol: role, totalMiembros: 2 }] : [],
      } },
      { provide: PROYECTO_REPOSITORY, useValue: { buscarDetalleVisible: async (id: string) => id === 'p' ? { espacioId: 's' } : null } },
      { provide: EspaciosService, useValue: { obtener: async () => ({ id: 's' }) } },
      { provide: ProyectosService, useValue: { listar: async () => ({ datos: [] }) } },
      { provide: MetricasService, useValue: { obtener: metricas } },
    ] }).compile();
    app = module.createNestApplication(); app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
    app.useGlobalFilters(new HttpExceptionFilter()); await app.init();
  });
  afterEach(async () => { await app.close(); });
  it.each(urls)('%s: 401/403/200 y degradación sin cambiar JWT', async url => {
    const server = app.getHttpServer(); const route = `/api/v1${url}`; const auth = token();
    await request(server).get(route).expect(401);
    await request(server).get(route).set('Authorization', token('member')).set('X-Client', 'admin').expect(403);
    await request(server).get(route).set('Authorization', auth).expect('Cache-Control', 'private, no-store').expect(200);
    role = 'MIEMBRO';
    await request(server).get(route).set('Authorization', auth).expect(403);
  });
  it.each(urls.slice(1))('%s: ajeno y espacio inexistente404 indistinguibles', async url => {
    const a = await request(app.getHttpServer()).get(`/api/v1${url}`).set('Authorization', token('outsider')).expect(404);
    const b = await request(app.getHttpServer()).get(`/api/v1${url.replace('/s', '/missing')}`).set('Authorization', token()).expect(404);
    expect(a.body).toEqual(b.body);
  });
  it('métricas no aceptan query/body ajenos ni registran escrituras', async () => {
    const url = '/api/v1/admin/espacios/s/proyectos/p/metricas';
    for (const query of ['calculadoEn=x', 'desde=x', 'estado=HECHA', 'page=1'])
      await request(app.getHttpServer()).get(`${url}?${query}`).set('Authorization', token()).expect(400);
    await request(app.getHttpServer()).get(url).set('Authorization', token()).send({ rol: 'ADMINISTRADOR' }).expect(400);
    for (const method of ['post', 'patch', 'delete', 'put'] as const)
      await request(app.getHttpServer())[method](url).set('Authorization', token()).expect(404);
    expect(metricas).not.toHaveBeenCalled();
  });
});
