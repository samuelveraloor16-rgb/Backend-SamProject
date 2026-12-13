import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Duplex } from 'node:stream';
import type { Socket } from 'node:net';
import { ProyectosController } from './proyectos.controller';
import { ProyectosService } from '../../aplicacion/proyectos/proyectos.service';
import { catalogoPlantillas } from '../../aplicacion/proyectos/catalogo-plantillas';
import { USUARIO_REPOSITORY } from '../../dominio/puertos/usuario.repository';
import { JwtStrategy } from './jwt.strategy';

async function request(app: INestApplication, path: string, auth?: string) {
  const chunks: Buffer[] = [];
  const socket = new Duplex({ read() {}, write(b: Buffer, _e, done) { chunks.push(Buffer.from(b)); done(); } });
  const req = new IncomingMessage(socket as Socket);
  req.method = 'GET'; req.url = `/api/v1${path}`;
  req.headers = auth ? { authorization: auth } : {};
  const res = new ServerResponse(req); res.assignSocket(socket as Socket);
  const finished = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Pipeline incompleto')), 3000);
    res.once('finish', () => { clearTimeout(timer); resolve(); });
  });
  try {
    app.getHttpAdapter().getInstance()(req, res); req.push(null); await finished;
    const wire = Buffer.concat(chunks).toString();
    return { status: res.statusCode, body: JSON.parse(wire.slice(wire.indexOf('\r\n\r\n') + 4)) as unknown };
  } finally { socket.destroy(); }
}

describe('Plantillas HTTP con JWT', () => {
  let app: INestApplication;
  const jwt = new JwtService({ secret: 'PUBLIC_FIXTURE_PLANTILLAS' });
  const token = (version = 0) => `Bearer ${jwt.sign({ sub: 'yo', tokenVersion: version })}`;
  const crear = jest.fn().mockResolvedValue({ id: 'nuevo' });
  beforeAll(async () => {
    const module = await Test.createTestingModule({ controllers: [ProyectosController], providers: [JwtStrategy,
      { provide: ProyectosService, useValue: { catalogoPlantillas, crear } },
      { provide: ConfigService, useValue: { get: () => 'PUBLIC_FIXTURE_PLANTILLAS' } },
      { provide: USUARIO_REPOSITORY, useValue: { buscarPorId: async () => ({ id: 'yo', tokenVersion: 0 }) } },
    ] }).compile();
    app = module.createNestApplication({ logger: false }); app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
    await app.init();
  });
  afterAll(async () => { await app?.close(); });
  beforeEach(() => crear.mockClear());
  it('exige JWT válido y no revocado en el catálogo', async () => {
    for (const auth of [undefined, 'Bearer invalido', token(1)]) {
      expect((await request(app, '/plantillas-proyectos', auth)).status).toBe(401);
    }
    expect(crear).not.toHaveBeenCalled();
  });
  it('devuelve el catálogo exacto al autenticado', async () => {
    expect((await request(app, '/plantillas-proyectos', token())).body).toEqual(catalogoPlantillas());
  });
});
