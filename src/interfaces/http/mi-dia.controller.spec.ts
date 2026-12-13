import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Duplex } from 'node:stream';
import type { Socket } from 'node:net';
import { MiDiaModule } from '../../infraestructura/mi-dia/mi-dia.module';
import { PrismaService } from '../../infraestructura/prisma/prisma.service';
import { MI_DIA } from '../../dominio/puertos/mi-dia.port';
import { USUARIO_REPOSITORY } from '../../dominio/puertos/usuario.repository';
import { JwtStrategy } from './jwt.strategy';

// Pipeline HTTP real en memoria; no listen/servicios/BD/proveedor externo.
async function enviar(app: INestApplication, query: string, authorization?: string) {
  const chunks: Buffer[] = [];
  const socket = new Duplex({ read() {}, write(b: Buffer, _e, done) { chunks.push(Buffer.from(b)); done(); } });
  const req = new IncomingMessage(socket as Socket);
  req.method = 'GET'; req.url = `/api/v1/experimental/mi-dia?${query}`;
  req.headers = authorization ? { authorization } : {};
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

describe('GET experimental/mi-dia con JWT real', () => {
  let app: INestApplication;
  const jwt = new JwtService({ secret: 'PUBLIC_FIXTURE_EXPERIMENTAL_MI_DIA' });
  const token = (version = 0) => `Bearer ${jwt.sign({ sub: 'yo', tokenVersion: version })}`;
  const leer = jest.fn().mockResolvedValue({ items: [], meta: { total: 0 } });
  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [MiDiaModule], providers: [JwtStrategy,
      { provide: ConfigService, useValue: { get: () => 'PUBLIC_FIXTURE_EXPERIMENTAL_MI_DIA' } },
      { provide: USUARIO_REPOSITORY, useValue: { buscarPorId: async () => ({ id: 'yo', tokenVersion: 0 }) } },
    ] }).overrideProvider(MI_DIA).useValue({ leer }).overrideProvider(PrismaService).useValue({}).compile();
    app = module.createNestApplication({ logger: false }); app.setGlobalPrefix('api/v1'); await app.init();
  });
  beforeEach(() => leer.mockClear());
  afterAll(async () => { await app?.close(); });
  it('401 sin JWT, firma inválida y versión revocada; no consulta puerto', async () => {
    for (const auth of [undefined, 'Bearer invalido', token(1)]) {
      expect((await enviar(app, 'zona=UTC&grupo=HOY', auth)).status).toBe(401);
    }
    expect(leer).not.toHaveBeenCalled();
  });
  it('200 para usuario autenticado sin membresías; no revela scopes ajenos', async () => {
    expect((await enviar(app, 'zona=UTC&grupo=HOY', token())).body).toEqual({ items: [], meta: { total: 0 } });
    expect(leer).toHaveBeenCalledWith('yo', { zona: 'UTC', grupo: 'HOY', page: 1, pageSize: 20 });
  });
  it.each(['grupo=HOY', 'zona=UTC', 'zona=UTC&grupo=TODO', 'zona=UTC&grupo=HOY&responsableId=otro',
    'zona=UTC&grupo=HOY&actorId=otro', 'zona=UTC&grupo=HOY&page=0', 'zona=UTC&grupo=HOY&pageSize=101',
    'zona=UTC&zona=UTC&grupo=HOY', 'zona=NoExiste&grupo=HOY'])('400 sin ejecutar lectura: %s', async query => {
    expect((await enviar(app, query, token())).status).toBe(400);
    expect(leer).not.toHaveBeenCalled();
  });
});
