import { CanActivate, ExecutionContext, INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import { VerificacionCorreoService } from '../../aplicacion/perfil/verificacion-correo.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { VerificacionCorreoController } from './verificacion-correo.controller';

class GuardFixture implements CanActivate {
  canActivate(contexto: ExecutionContext) {
    const req = contexto.switchToHttp().getRequest<{ headers: Record<string, string | undefined>; user?: unknown }>();
    if (req.headers.authorization !== 'Bearer fixture') throw new UnauthorizedException();
    req.user = { id: 'u1' };
    return true;
  }
}

describe('VerificacionCorreoController HTTP', () => {
  let app: INestApplication;
  const servicio = {
    estado: jest.fn().mockResolvedValue({ email: 'ana@example.com', verificado: false, verificadoEn: null }),
    solicitar: jest.fn().mockResolvedValue({ mensaje: 'Si la dirección actual puede verificarse, recibirás un enlace temporal.' }),
    confirmar: jest.fn().mockResolvedValue({ mensaje: 'Correo verificado correctamente' }),
  };
  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 100 }])],
      controllers: [VerificacionCorreoController],
      providers: [
        { provide: VerificacionCorreoService, useValue: servicio },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
      ],
    }).overrideGuard(JwtAuthGuard).useClass(GuardFixture).compile();
    app = modulo.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
    await app.init();
  });
  afterAll(() => app.close());

  it('estado y solicitud no aceptan identidad de cliente y exigen JWT', async () => {
    await request(app.getHttpServer()).get('/api/v1/perfil/correo/verificacion').expect(401);
    const estado = await request(app.getHttpServer()).get('/api/v1/perfil/correo/verificacion')
      .set('Authorization', 'Bearer fixture').expect(200);
    expect(estado.body).toEqual({ email: 'ana@example.com', verificado: false, verificadoEn: null });
    expect(servicio.estado).toHaveBeenLastCalledWith('u1');
  });

  it('solicitud limita a 3/15 min', async () => {
    for (let i = 0; i < 3; i++) await request(app.getHttpServer())
      .post('/api/v1/perfil/correo/verificacion/solicitar').set('Authorization', 'Bearer fixture').send({}).expect(200);
    await request(app.getHttpServer()).post('/api/v1/perfil/correo/verificacion/solicitar')
      .set('Authorization', 'Bearer fixture').send({}).expect(429);
  });

  it('confirmación pública solo admite token y no usuario/correo', async () => {
    await request(app.getHttpServer()).post('/api/v1/perfil/correo/verificacion/confirmar')
      .send({ token: 'a'.repeat(64) }).expect(200);
    await request(app.getHttpServer()).post('/api/v1/perfil/correo/verificacion/confirmar')
      .send({ token: 'a'.repeat(64), usuarioId: 'u1' }).expect(400);
  });
});
