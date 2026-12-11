import { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { OperacionMvpController } from '../../operacion-mvp/interfaces/operacion-mvp.controller';
import { ConsultasMvpController } from '../../operacion-mvp/interfaces/consultas-mvp.controller';
import { GuardOperacionMvp } from '../../operacion-mvp/interfaces/guard-operacion';
import { CookieOperacion } from '../../operacion-mvp/interfaces/cookie-operacion';
import { OperacionMvpService } from '../../operacion-mvp/aplicacion/operacion-mvp.service';
import { ConsultasMvpService } from '../../operacion-mvp/aplicacion/consultas-mvp.service';
import { FiltroOperacionMvp } from '../../operacion-mvp/interfaces/filtro-errores';

/** Controllers/guard/cookies reales, servicios dobles: sin claves, BD ni operadores. */
describe('Admin global independiente después de retirar consola por espacio', () => {
  let app: INestApplication;
  const consultar = jest.fn();
  const validarSesion = jest.fn();
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [OperacionMvpController, ConsultasMvpController],
      providers: [CookieOperacion,
        { provide: APP_GUARD, useClass: GuardOperacionMvp },
        { provide: OperacionMvpService, useValue: {
          auditarAccesoRechazado: jest.fn(), validarSesion,
          bootstrap: jest.fn(async () => ({ tipo: 'sin-emision' })),
        } },
        { provide: ConsultasMvpService, useValue: { consultar } },
      ],
    }).compile();
    app = module.createNestApplication({ logger: false }); app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new FiltroOperacionMvp()); await app.init();
  });
  afterAll(async () => { await app?.close(); });
  it.each(['resumen', 'usuarios', 'espacios', 'proyectos', 'sistema/estado'])(
    '/operacion/%s conserva401 sin cookie aunque el cliente alegue autoridad móvil', async ruta => {
      await request(app.getHttpServer()).get(`/api/v1/operacion/${ruta}`).expect(401);
      await request(app.getHttpServer()).get(`/api/v1/operacion/${ruta}`)
        .set('Authorization', 'Bearer PUBLIC_FIXTURE_NO_GLOBAL_AUTH').set('X-Client', 'admin').expect(401);
      expect(consultar).not.toHaveBeenCalled(); expect(validarSesion).not.toHaveBeenCalled();
    });
  it('sesión anónima no obtiene autoridad global ni redirección a login JWT móvil', async () => {
    const r = await request(app.getHttpServer()).get('/api/v1/operacion/sesion').expect(401);
    expect(r.headers.location).toBeUndefined(); expect(r.headers['set-cookie']).toBeUndefined();
  });
});
