import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { TareasService } from '../../aplicacion/tareas/tareas.service';
import { USUARIO_REPOSITORY } from '../../dominio/puertos/usuario.repository';
import { TareasController } from './tareas.controller';
import { JwtStrategy } from './jwt.strategy';

describe('Recurrencia: JWT y DTO HTTP (servicio doble, sin BD)', () => {
  let app: INestApplication;
  const crear = jest.fn().mockResolvedValue({ id: 't1', recurrencia: { frecuencia: 'DIARIA', zonaHoraria: 'UTC', diaAncla: 1, horaAncla: '10:00:00.000' }, proximaTareaId: null });
  const actualizar = jest.fn().mockResolvedValue({ id: 't1' });
  const jwt = new JwtService({ secret: 'solo-prueba-recurrencia-no-productiva' });
  const token = `Bearer ${jwt.sign({ sub: 'u1', tokenVersion: 0 })}`;
  beforeAll(async () => {
    const m = await Test.createTestingModule({ controllers: [TareasController], providers: [JwtStrategy,
      { provide: TareasService, useValue: { crear, actualizar } },
      { provide: ConfigService, useValue: { get: () => 'solo-prueba-recurrencia-no-productiva' } },
      { provide: USUARIO_REPOSITORY, useValue: { buscarPorId: async () => ({ id: 'u1', tokenVersion: 0 }) } },
    ] }).compile();
    app = m.createNestApplication(); app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
    await app.init();
  });
  afterAll(async () => app.close());
  beforeEach(() => { crear.mockClear(); actualizar.mockClear(); });
  it('POST aditivo acepta las cuatro frecuencias y conserva campos existentes', async () => {
    for (const recurrencia of ['NO_REPETIR', 'DIARIA', 'SEMANAL', 'MENSUAL']) {
      const body = { titulo: 'QA', fechaLimite: '2026-01-01T10:00:00.000Z', recurrencia, ...(recurrencia !== 'NO_REPETIR' ? { zonaHoraria: 'UTC' } : {}) };
      const r = await request(app.getHttpServer()).post('/api/v1/proyectos/p1/tareas').set('Authorization', token).send(body).expect(201);
      expect(crear).toHaveBeenLastCalledWith('p1', 'u1', body);
      expect(r.body.proximaTareaId).toBeNull();
    }
  });
  it('PATCH desactiva; cliente antiguo sin campos sigue aceptado', async () => {
    await request(app.getHttpServer()).patch('/api/v1/tareas/t1').set('Authorization', token).send({ recurrencia: 'NO_REPETIR' }).expect(200);
    expect(actualizar).toHaveBeenCalledWith('t1', 'u1', { recurrencia: 'NO_REPETIR' });
    await request(app.getHttpServer()).post('/api/v1/proyectos/p1/tareas').set('Authorization', token).send({ titulo: 'sin regla' }).expect(201);
  });
  it.each([{ recurrencia: 'ANUAL' }, { recurrencia: null }, { zonaHoraria: null }, { zonaHoraria: 123 }, { proximaTareaId: 'injection' }])('rechaza campo inválido %j', async extra => {
    await request(app.getHttpServer()).post('/api/v1/proyectos/p1/tareas').set('Authorization', token).send({ titulo: 'QA', ...extra }).expect(400);
    expect(crear).not.toHaveBeenCalled();
  });
  it('subtareas no admiten campos de recurrencia', async () => {
    await request(app.getHttpServer()).post('/api/v1/tareas/t1/subtareas').set('Authorization', token).send({ titulo: 'hija', recurrencia: 'DIARIA', zonaHoraria: 'UTC' }).expect(400);
  });
  it('crear y editar exigen JWT', async () => {
    await request(app.getHttpServer()).post('/api/v1/proyectos/p1/tareas').send({ titulo: 'QA' }).expect(401);
    await request(app.getHttpServer()).patch('/api/v1/tareas/t1').send({ recurrencia: 'NO_REPETIR' }).expect(401);
    expect(crear).not.toHaveBeenCalled(); expect(actualizar).not.toHaveBeenCalled();
  });
});
