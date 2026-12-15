import 'reflect-metadata';
import type { Prisma } from '@prisma/client';
import { DobleCuotaReservas } from './doble-cuota-reservas.fixture';
import { DobleConsultaDurable } from './doble-consulta-durable.fixture';
import { randomUUID } from 'node:crypto';
import { INestApplication, Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { json } from 'express';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Duplex } from 'node:stream';
import type { Socket } from 'node:net';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { USUARIO_REPOSITORY } from '../../../dominio/puertos/usuario.repository';
import { PrismaService } from '../../../infraestructura/prisma/prisma.service';
import { PrismaUsuarioRepository } from '../../../infraestructura/repositorios/prisma-usuario.repository';
import { PrismaCuotaAsistente17C } from '../../../infraestructura/repositorios/prisma-cuota-asistente-17c';
import { PrismaAccesoResumenProyecto } from '../../../infraestructura/repositorios/prisma-acceso-resumen-proyecto';
import { ProveedorNoConfigurado17B2 } from '../../../infraestructura/seguridad/proveedor-no-configurado-17b2';
import { HttpExceptionFilter } from '../http-exception.filter';
import { Asistente17B2Controller } from './asistente-17b2.controller';
import { FRONTERA_17B2, FronteraAsistente17B2 } from './frontera-17b2';
import { prepararModuloInternoAsistenteB1, registroProductivoAsistenteB1 } from './asistente-b1.module';
import { instalarTransportePrivado17B2 } from './transporte-17b2';

const ruta = '/api/v1/proyectos/opaco-b1/asistente/consultas';
const secreto = 'fixture-jwt-b1-solo-memoria';

/** Nest/Express sobre streams de memoria: nunca listen, supertest ni sockets TCP. */
async function enviar(app: INestApplication, token?: string, raw = '{"pregunta":"Resumen"}', path = ruta, method = 'POST') {
  const bloques: Buffer[] = [];
  const socket = new Duplex({ read() {}, write(chunk: Buffer, _encoding, done) { bloques.push(Buffer.from(chunk)); done(); } });
  Object.defineProperty(socket, 'remoteAddress', { value: '127.0.0.1' });
  const req = new IncomingMessage(socket as Socket);
  req.method = method; req.url = path; req.httpVersion = '1.1';
  req.httpVersionMajor = 1; req.httpVersionMinor = 1; req.complete = true;
  req.headers = { host: 'memoria.invalid', 'content-type': 'application/json',
    'content-length': String(Buffer.byteLength(raw)), 'idempotency-key':randomUUID() };
  if (token) req.headers.authorization = `Bearer ${token}`;
  const res = new ServerResponse(req); res.assignSocket(socket as Socket);
  const fin = new Promise<void>((done, reject) => {
    const timer = setTimeout(() => reject(new Error('Transporte B1 incompleto')), 2000);
    res.once('finish', () => { clearTimeout(timer); done(); });
    res.once('error', error => { clearTimeout(timer); reject(error); });
  });
  try {
    const handler = app.getHttpAdapter().getInstance() as (req: IncomingMessage, res: ServerResponse) => void;
    handler(req, res); req.push(Buffer.from(raw)); req.push(null); await fin;
    const texto = Buffer.concat(bloques).toString('utf8');
    return { status: res.statusCode, headers: res.getHeaders(),
      body: JSON.parse(texto.slice(texto.indexOf('\r\n\r\n') + 4)) as unknown, texto };
  } finally { socket.destroy(); }
}

describe('B1: barrera productiva y composición DI interna real, sin IO externo', () => {
  afterEach(() => jest.restoreAllMocks());

  it.each([undefined, false, 'false', 'true', 1, null, {}, 'inválido'])('OFF estricto (%p): sin dependencias, controlador ni cuota', async valor => {
    const metadata = prepararModuloInternoAsistenteB1(valor);
    expect(metadata.imports).toBeUndefined(); expect(metadata.controllers).toBeUndefined();
    expect(metadata.providers).toBeUndefined();
    const module = await Test.createTestingModule({ imports: [metadata] }).compile();
    const app = module.createNestApplication({ logger: false, bodyParser: false });
    try {
      app.setGlobalPrefix('api/v1'); await app.init();
      expect((await enviar(app)).status).toBe(404);
      for (const token of [FRONTERA_17B2, PrismaService, PrismaCuotaAsistente17C, ProveedorNoConfigurado17B2]) {
        expect(() => module.get(token)).toThrow();
      }
    } finally { await app.close(); }
  });

  it('env ordinario true y configuración explícita true NO abren registro productivo; root intacto', async () => {
    const anterior = process.env.ASISTENTE_HABILITADO;
    process.env.ASISTENTE_HABILITADO = 'true';
    try {
      for (const valor of [undefined, true, 'true', { habilitado: true }]) {
        const metadata = registroProductivoAsistenteB1(valor);
        expect(metadata).toEqual({ module: metadata.module });
        const module = await Test.createTestingModule({ imports: [metadata] }).compile();
        const app = module.createNestApplication({ logger: false, bodyParser: false });
        try { app.setGlobalPrefix('api/v1'); await app.init(); expect((await enviar(app)).status).toBe(404); }
        finally { await app.close(); }
      }
      for (const file of ['src/app.module.ts', 'src/main.ts']) {
        expect(readFileSync(resolve(file), 'utf8')).not.toMatch(/asistente-b1|prepararModuloInternoAsistenteB1|registroProductivoAsistenteB1/);
      }
    } finally {
      if (anterior === undefined) delete process.env.ASISTENTE_HABILITADO;
      else process.env.ASISTENTE_HABILITADO = anterior;
    }
  });

  it('grafo preparado tiene una sola cuotaPrisma y único proveedor OFF, sin selector/env/dobles', () => {
    const providers = prepararModuloInternoAsistenteB1(true).providers!;
    expect(providers.filter(p => p === ProveedorNoConfigurado17B2)).toHaveLength(1);
    expect(providers.filter(p => typeof p === 'object' && 'provide' in p && p.provide === PrismaCuotaAsistente17C)).toHaveLength(1);
    const frontera = providers.find(p => typeof p === 'object' && 'provide' in p && p.provide === FRONTERA_17B2);
    expect(frontera).toMatchObject({ inject: [PrismaService, JwtService, USUARIO_REPOSITORY,
      PrismaAccesoResumenProyecto, PrismaCuotaAsistente17C, ProveedorNoConfigurado17B2] });
    expect(readFileSync(resolve('src/interfaces/http/asistente-17b2/asistente-b1.module.ts'), 'utf8'))
      .not.toMatch(/ProveedorFalso|Cuota\w*Memoria|test\/helpers|process\.env|IA_PROVIDER/);
  });

  describe('módulo interno con overrides SOLO de frontera BD/config, no dobles de servicios', () => {
    let app: INestApplication;
    let token: string;
    let reserva: jest.Mock;
    let transaccion: jest.Mock;
    let proyecto: jest.Mock;
    let usuario: jest.Mock;
    let proveedor: jest.SpyInstance;
    let logger: jest.SpyInstance;
    let consoleError: jest.SpyInstance;
    let txAbierta: boolean;
    let consumidas: number;
    beforeEach(async () => {
      txAbierta = false;
      consumidas=0;
      usuario = jest.fn().mockResolvedValue({ id: 'actor-b1', email: 'fixture@example.invalid', nombre: 'Fixture', tokenVersion: 1 });
      proyecto = jest.fn().mockResolvedValue({ espacioId: 'espacio-b1', espacio: { asistenteActivo: true } });
      const ledger=new DobleCuotaReservas(()=>consumidas,n=>{consumidas=n;});
      const durable=new DobleConsultaDurable(()=>consumidas,n=>{consumidas=n;});
      reserva = jest.fn(async (sql:Prisma.Sql)=>{
        const d=durable.query(sql);if(d!==undefined)return d;
        const r=ledger.query(sql);
        if(r===undefined)throw Error('SQL_DOBLE_NO_DEFINIDO');
        return sql.sql.includes('INSERT INTO "cuotas_asistente_diarias"')?[{...(r[0] as object),retryAfterSegundos:123}]:r;
      });
      // Doble de DRIVER SQL, NO repositorio/cuota en memoria: ninguna garantía de durabilidad.
      transaccion = jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
        txAbierta = true;
        try { return await fn({ $executeRaw: async(q:Prisma.Sql)=>durable.execute(q)??ledger.execute(q)??0, $queryRaw: reserva }); }
        finally { txAbierta = false; }
      });
      const module = await Test.createTestingModule({
        imports: [prepararModuloInternoAsistenteB1(true), ThrottlerModule.forRoot([{ name: 'default', ttl: 60000, limit: 100 }])],
        providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
      }).overrideProvider(PrismaService).useValue({ usuario: { findUnique: usuario },
        proyecto: { findFirst: proyecto }, $queryRaw:reserva,$transaction: transaccion })
        .overrideProvider(ConfigService).useValue(new ConfigService({ JWT_SECRET: secreto })).compile();
      app = module.createNestApplication({ logger: false, bodyParser: false });
      app.setGlobalPrefix('api/v1');
      // REQUISITO: privado antes de parser global y de app.init, no solo controller DI.
      instalarTransportePrivado17B2(app); app.use(json());
      app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
      app.useGlobalFilters(new HttpExceptionFilter());
      await app.init();
      token = module.get(JwtService).sign({ sub: 'actor-b1', tokenVersion: 1 }, { expiresIn: '5m' });
      expect(module.get(USUARIO_REPOSITORY)).toBe(module.get(PrismaUsuarioRepository));
      expect(module.get(PrismaAccesoResumenProyecto)).toBeInstanceOf(PrismaAccesoResumenProyecto);
      expect(module.get(PrismaCuotaAsistente17C)).toBeInstanceOf(PrismaCuotaAsistente17C);
      expect(module.get(Asistente17B2Controller)).toBeInstanceOf(Asistente17B2Controller);
      const real=ProveedorNoConfigurado17B2.prototype.responder;
      proveedor = jest.spyOn(module.get(ProveedorNoConfigurado17B2), 'responder').mockImplementation(function(this:ProveedorNoConfigurado17B2,...args){expect(txAbierta).toBe(false);return real.apply(this,args);});
      logger = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
      consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(async () => {
      try { expect(logger).not.toHaveBeenCalled(); expect(consoleError).not.toHaveBeenCalled(); }
      finally { await app.close(); }
    });
    it('consumo GET reusa JWT, solo propio, sin proveedor/tools/reserva ni consulta de proyectos', async () => {
      consumidas=2;const original=reserva.getMockImplementation()!;
      reserva.mockImplementation((sql: Prisma.Sql) => {
        if (sql.text.includes(' AS refill')) return [{ dia: '2026-12-07', refill: '2026-12-08T00:00:00.000Z', retry: 100 }];
        if (sql.text.includes('UPDATE "cuotas_asistente_reservas"')) return [];
        if(sql.text.includes(' AS consultas'))return [{ consultas: 2, usuario: 4n, global: 4n, inciertas: 0, confirmados: 4n }];
        return original(sql);
      });
      const r = await enviar(app, token, '', '/api/v1/asistente/consumo', 'GET');
      expect(r.status).toBe(200); expect(r.body).toMatchObject({ proveedorActivo: false,
        consultas: { consumidas: 2 }, tokens: { cargadosOReservados: 4, realesConfirmados: 4 } });
      expect(proyecto).not.toHaveBeenCalled(); expect(proveedor).not.toHaveBeenCalled();
      for (const [sql] of reserva.mock.calls as Array<[{ text: string; values: unknown[] }]>) {
        expect(sql.text).not.toMatch(/INSERT INTO asistente_peticiones|DELETE/);
        if(sql.text.trimStart().startsWith('UPDATE'))expect(sql.text).toMatch(/venceEn/);
      }
    });
    it('consumo sin JWT401 y usuarioId de cliente400: ninguna lectura', async () => {
      expect((await enviar(app, undefined, '', '/api/v1/asistente/consumo', 'GET')).status).toBe(401);
      expect((await enviar(app, token, '', '/api/v1/asistente/consumo?usuarioId=otro', 'GET')).status).toBe(400);
      expect(reserva).not.toHaveBeenCalled(); expect(proyecto).not.toHaveBeenCalled();
    });
    function seguro(wire: Awaited<ReturnType<typeof enviar>>, status: number) {
      expect(wire.status).toBe(status); expect(wire.headers['cache-control']).toBe('private, no-store');
      expect(wire.texto).not.toMatch(/SECRETO|stack|tokenVersion|testigo|passwordHash/);
    }

    it('proveedor OFF real pasa por JWT, acceso, reserva y17A; falla503 y libera una sola consulta', async () => {
      const w = await enviar(app, token); seguro(w, 503);
      expect(w.body).toEqual({ statusCode: 503, message: 'Servicio no disponible', error: 'Service Unavailable' });
      expect(transaccion).toHaveBeenCalledTimes(3);expect(consumidas).toBe(0);
      expect(proveedor).toHaveBeenCalledTimes(1); expect(txAbierta).toBe(false);
      expect(usuario.mock.calls.length).toBeGreaterThanOrEqual(3);
      expect(proyecto.mock.calls.length).toBeGreaterThanOrEqual(2);
      const sql = reserva.mock.calls.find(([q]:[Prisma.Sql])=>q.sql.includes('FROM asistente_ventanas')&&q.sql.includes('FOR UPDATE'))![0] as Prisma.Sql;
      expect(sql.values).toContain('actor-b1');expect(sql.sql).toContain('FOR UPDATE');
    });
    it('429 nace de cuotaPrisma real; Retry-After y proveedor no invocado', async () => {
      consumidas=10;
      const w = await enviar(app, token); seguro(w, 429);
      expect(w.headers['retry-after']).toBe('43200');
      expect(w.body).toEqual({ statusCode: 429, message: 'Límite de consultas del asistente alcanzado', error: 'Too Many Requests' });
      expect(proveedor).not.toHaveBeenCalled(); expect(transaccion).toHaveBeenCalledTimes(2);
    });
    it('commit incierto en driver real->cuotaPrisma->admisión->503, sin retry ni proveedor', async () => {
      transaccion.mockRejectedValue(new Error('SECRETO commit SQL testigo'));
      const w = await enviar(app, token); seguro(w, 503);
      expect(transaccion).toHaveBeenCalledTimes(1); expect(proveedor).not.toHaveBeenCalled();
    });
    it('JSON malformado interceptado PRE-parser; no cuota ni Passport', async () => {
      const w = await enviar(app, token, '{"pregunta":"SECRETO",'); seguro(w, 400);
      expect(w.body).toEqual({ statusCode: 400, message: ['Argumentos no válidos'], error: 'Bad Request' });
      expect(usuario).not.toHaveBeenCalled(); expect(transaccion).not.toHaveBeenCalled();
    });
    it('guard JWT real rechaza firma ajena antes de construir operación/reservar', async () => {
      const w = await enviar(app, `${token}alterado`); seguro(w, 401);
      expect(transaccion).not.toHaveBeenCalled(); expect(proveedor).not.toHaveBeenCalled();
    });
    it('accesoPrisma inexistente/ajeno es el mismo404 y precede flag/cuota', async () => {
      proyecto.mockResolvedValue(null);
      const w = await enviar(app, token); seguro(w, 404);
      expect(w.body).toEqual({ statusCode: 404, message: 'Recurso no encontrado', error: 'Not Found' });
      expect(transaccion).not.toHaveBeenCalled(); expect(proveedor).not.toHaveBeenCalled();
      expect(proyecto.mock.calls[0]![0]).toMatchObject({ where: { eliminadoEn: null,
        espacio: { membresias: { some: { usuarioId: 'actor-b1' } } } } });
    });
    it('flag real restringe tras visibilidad, antes de cuota', async () => {
      proyecto.mockResolvedValue({ espacioId: 'espacio-b1', espacio: { asistenteActivo: false } });
      const w = await enviar(app, token); seguro(w, 403);
      expect(transaccion).not.toHaveBeenCalled(); expect(proveedor).not.toHaveBeenCalled();
    });
    it('revalidación17A real detecta revocación tras reserva:404 sin proveedor y con liberación', async () => {
      proyecto.mockResolvedValueOnce({ espacioId: 'espacio-b1', espacio: { asistenteActivo: true } })
        .mockResolvedValueOnce({ espacioId: 'espacio-b1', espacio: { asistenteActivo: true } }).mockResolvedValue(null);
      const w = await enviar(app, token); seguro(w, 404);
      expect(transaccion).toHaveBeenCalledTimes(3); expect(proveedor).not.toHaveBeenCalled();expect(consumidas).toBe(0);
    });
    it('fallo inesperado controlador pasa por filtro privado500 sin log ni causa', async () => {
      jest.spyOn(app.get<FronteraAsistente17B2>(FRONTERA_17B2), 'consultar').mockImplementation(() => { throw new Error('SECRETO stack testigo'); });
      const w = await enviar(app, token); seguro(w, 500);
      expect(w.body).toEqual({ statusCode: 500, message: 'No se pudo completar la solicitud', error: 'Internal Server Error' });
      expect(transaccion).not.toHaveBeenCalled();
    });
    it('montaje interno conserva throttler real default100/min y Retry-After sin cuota', async () => {
      for (let n = 0; n < 100; n++) expect((await enviar(app)).status).toBe(401);
      const w = await enviar(app); seguro(w, 429);
      expect(Number(w.headers['retry-after'])).toBeGreaterThan(0);
      expect(transaccion).not.toHaveBeenCalled(); expect(proveedor).not.toHaveBeenCalled();
    });
  });
});
