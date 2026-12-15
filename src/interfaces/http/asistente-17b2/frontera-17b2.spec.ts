import 'reflect-metadata';
import type { Prisma } from '@prisma/client';
import { DobleCuotaReservas } from './doble-cuota-reservas.fixture';
import { DobleConsultaDurable } from './doble-consulta-durable.fixture';
import { randomUUID } from 'node:crypto';
import { INestApplication, Logger, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { APP_GUARD } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Duplex } from 'node:stream';
import type { Socket } from 'node:net';
import type { Request, Response } from 'express';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { USUARIO_REPOSITORY } from '../../../dominio/puertos/usuario.repository';
import { CuotaAgotada17C } from '../../../dominio/puertos/cuota-asistente-17c.port';
import { PrismaService } from '../../../infraestructura/prisma/prisma.service';
import { JwtIdentidadAsistente } from '../../../infraestructura/seguridad/jwt-identidad-asistente';
import { ProveedorNoConfigurado17B2 } from '../../../infraestructura/seguridad/proveedor-no-configurado-17b2';
import { PrismaAccesoResumenProyecto } from '../../../infraestructura/repositorios/prisma-acceso-resumen-proyecto';
import { PrismaCuotaAsistente17C, type BaseCuota17C } from '../../../infraestructura/repositorios/prisma-cuota-asistente-17c';
import { componerAsistente17A } from '../../../infraestructura/repositorios/componer-asistente-17a';
import { JwtStrategy } from '../jwt.strategy';
import { HttpExceptionFilter } from '../http-exception.filter';
import { Asistente17B2Controller } from './asistente-17b2.controller';
import { FRONTERA_17B2, FronteraAsistente17B2, componerFrontera17B2, type DependenciasFrontera17B2 } from './frontera-17b2';
import { Jwt17B2Guard } from './jwt-17b2.guard';
import { instalarTransportePrivado17B2 } from './transporte-17b2';
import { validarConsulta17B2 } from './consulta-17b2.dto';
import { respuesta17B2 } from './errores-17b2';

const secret = 'solo-fixture-17b2-no-produccion';
const ruta = '/api/v1/proyectos/opaco-asistente/asistente/consultas';
const errores = [
  ['VALIDACION', 503, 'Servicio no disponible', 'Service Unavailable'],
  ['NO_AUTENTICADO', 401, 'Autenticación requerida', 'Unauthorized'],
  ['NO_ENCONTRADO', 404, 'Recurso no encontrado', 'Not Found'],
  ['NO_PERMITIDO', 403, 'Asistente desactivado', 'Forbidden'],
  ['NO_DISPONIBLE', 503, 'Servicio no disponible', 'Service Unavailable'],
  ['INTERNO', 500, 'No se pudo completar la solicitud', 'Internal Server Error'],
] as const;
interface Wire { status: number; headers: Record<string, string>; body: unknown; raw: string }

/** Express + Nest reales, IncomingMessage/ServerResponse reales sobre Duplex de memoria.
 * Sin supertest.listen, puertos, sockets TCP, PG, PrismaModule ni AppModule.
 */
async function enviar(app: INestApplication, token?: string, body: unknown = { pregunta: '  ¿Cómo vamos?  ' },
  opciones: { url?: string; raw?: string; type?: string } = {}): Promise<Wire> {
  const contenido = opciones.raw ?? JSON.stringify(body);
  const bloques: Buffer[] = [];
  const socket = new Duplex({ read() {}, write(chunk: Buffer, _encoding, callback) { bloques.push(Buffer.from(chunk)); callback(); } });
  Object.defineProperty(socket, 'remoteAddress', { value: '127.0.0.1' });
  const req = new IncomingMessage(socket as Socket);
  req.method = 'POST'; req.url = opciones.url ?? ruta;
  req.httpVersion = '1.1'; req.httpVersionMajor = 1; req.httpVersionMinor = 1;
  req.complete = true; // El transporte sintético entrega el mensaje completo, sin parser TCP.
  req.headers = { host: 'memoria.local', 'content-type': opciones.type ?? 'application/json', 'content-length': String(Buffer.byteLength(contenido)), 'idempotency-key':randomUUID() };
  if (token) req.headers.authorization = `Bearer ${token}`;
  const res = new ServerResponse(req);
  res.assignSocket(socket as Socket);
  const terminado = new Promise<void>((done, reject) => {
    const timer = setTimeout(() => reject(new Error(`Harness incompleto status=${res.statusCode} ended=${res.writableEnded} chunks=${bloques.length} reqEnd=${req.readableEnded} resFinished=${res.writableFinished}`)), 1500);
    res.on('finish', () => { clearTimeout(timer); done(); });
    res.on('error', e => { clearTimeout(timer); reject(e); });
  });
  const express = app.getHttpAdapter().getInstance() as (r: IncomingMessage, s: ServerResponse) => void;
  express(req, res);
  req.push(Buffer.from(contenido)); req.push(null);
  await terminado;
  const raw = Buffer.concat(bloques).toString('utf8');
  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(res.getHeaders())) headers[key] = String(value);
  const texto = raw.slice(raw.indexOf('\r\n\r\n') + 4);
  socket.destroy();
  return { status: res.statusCode, headers, body: JSON.parse(texto) as unknown, raw };
}
function privado(w: Wire, status: number) {
  expect(w.status).toBe(status);
  expect(w.headers['cache-control']).toBe('private, no-store');
  expect(w.raw).not.toMatch(/SECRETO|testigo|stack|tokenVersion|herramientas|credencial/);
}
function todosLosTs(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? todosLosTs(resolve(dir, e.name)) :
    e.name.endsWith('.ts') && !e.name.endsWith('.spec.ts') ? [resolve(dir, e.name)] : []);
}

describe('17B2 privada: transporte Nest/Express en memoria con JWT/Throttler reales', () => {
  let app: INestApplication;
  let jwt: JwtService;
  let token: string;
  let usuario: { id: string; email: string; nombre: string; tokenVersion: number } | null;
  let deps: DependenciasFrontera17B2;
  let frontera: FronteraAsistente17B2;
  let leer: jest.Mock;
  let reservar: jest.Mock;
  let ejecutar: jest.Mock;
  let crear: jest.Mock;
  let buscar: jest.Mock;
  beforeEach(async () => {
    usuario = { id: 'usuario-actual', email: 'solo-fixture@example.invalid', nombre: 'Fixture', tokenVersion: 3 };
    buscar = jest.fn(async () => usuario);
    leer = jest.fn(async () => ({ espacioId: 'espacio-actual', asistenteActivo: true }));
    reservar = jest.fn(async () => {});
    ejecutar = jest.fn(async () => ({ ok: true, datos: { respuesta: 'Texto backend' } }));
    crear = jest.fn(() => ({ ejecutar }));
    // Se asigna jwt antes de cualquier petición; todos los vínculos los emite Jwt17B2Guard.
    deps = { identidad: t => new JwtIdentidadAsistente(jwt, { buscarPorId: buscar }, () => t),
      acceso: { leerActual: leer }, cuota: { reservar }, verificarConsentimiento: async () => undefined, crear };
    frontera = new FronteraAsistente17B2(deps);
    const modulo = await Test.createTestingModule({
      imports: [JwtModule.register({ secret }), PassportModule.register({ defaultStrategy: 'jwt' }),
        ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 100 }])],
      controllers: [Asistente17B2Controller],
      providers: [Jwt17B2Guard, JwtStrategy,
        { provide: ConfigService, useValue: { get: () => secret } },
        { provide: USUARIO_REPOSITORY, useValue: { buscarPorId: buscar } },
        { provide: FRONTERA_17B2, useValue: { consultar: (...args: Parameters<FronteraAsistente17B2['consultar']>) => frontera.consultar(...args) } },
        { provide: APP_GUARD, useClass: ThrottlerGuard }],
    }).compile();
    app = modulo.createNestApplication({ logger: false });
    jwt = modulo.get(JwtService);
    token = jwt.sign({ sub: 'usuario-actual', tokenVersion: 3 }, { expiresIn: 300 });
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    instalarTransportePrivado17B2(app);
    await app.init();
  });
  afterEach(async () => { await app.close(); jest.restoreAllMocks(); });

  test('200 exacto, sin prefijo duplicado; conserva texto y liga los tres IDs servidor', async () => {
    const w = await enviar(app, token); privado(w, 200);
    expect(w.body).toEqual({ respuesta: 'Texto backend' });
    expect(ejecutar).toHaveBeenCalledWith('  ¿Cómo vamos?  ');
    expect(reservar).toHaveBeenCalledWith('usuario-actual');
    expect(crear.mock.calls[0]?.[1]).toEqual({ proyectoId: 'opaco-asistente', espacioId: 'espacio-actual', usuarioId: 'usuario-actual' });
    expect(Object.isFrozen(crear.mock.calls[0]?.[1])).toBe(true);
    expect(Number.isInteger(crear.mock.calls[0]?.[2])).toBe(true);
    expect(crear.mock.calls[0]?.[2]).toBeGreaterThan(0);
    expect(crear.mock.calls[0]?.[2]).toBeLessThanOrEqual(15000);
  });
  test.each([null, [], {}, { pregunta: null }, { pregunta: {} }, { pregunta: [] }, { pregunta: 42 }, { pregunta: '' },
    { pregunta: ' \t\n ' }, { pregunta: 'x'.repeat(2001) }, { pregunta: '😀'.repeat(1001) },
    ...['proyectoId', 'espacioId', 'usuarioId', 'identidad', 'rol', 'credencial', 'msg', 'mensajes', 'historial', 'history', 'herramienta', 'argumentos', 'contexto', 'configuracion']
      .map(k => ({ pregunta: 'hola', [k]: null }))])('DTO inválido %#: 400 genérico sin reserva', async body => {
    const w = await enviar(app, token, body); privado(w, 400);
    expect(w.body).toEqual({ statusCode: 400, message: ['Argumentos no válidos'], error: 'Bad Request' });
    expect(reservar).not.toHaveBeenCalled(); expect(crear).not.toHaveBeenCalled();
  });
  test('1000 emoji son 2000 unidades UTF-16 aceptadas literalmente', async () => {
    const pregunta = '😀'.repeat(1000);
    privado(await enviar(app, token, { pregunta }), 200);
    expect(ejecutar).toHaveBeenCalledWith(pregunta);
  });
  test('2001 unidades UTF-16 se rechazan antes de reservar', async () => {
    const w = await enviar(app, token, { pregunta: '😀'.repeat(1000) + 'x' });
    privado(w, 400); expect(reservar).not.toHaveBeenCalled();
  });
  test.each(['?history=SECRETO', '?pregunta=x', '?usuarioId=x', '?x', '?x[]=a'])('query rechazada %s', async query => {
    const w = await enviar(app, token, undefined, { url: ruta + query }); privado(w, 400);
    expect(w.body).toEqual({ statusCode: 400, message: ['Argumentos no válidos'], error: 'Bad Request' });
    expect(reservar).not.toHaveBeenCalled();
  });
  test.each(['{', '{"pregunta":', '', '{"pregunta":"SECRETO",', 'null', '[]', '"hola"'])('parser/body malformado %# controlado y no-store', async raw => {
    const w = await enviar(app, token, undefined, { raw }); privado(w, 400);
    expect(w.body).toEqual({ statusCode: 400, message: ['Argumentos no válidos'], error: 'Bad Request' });
    expect(reservar).not.toHaveBeenCalled();
  });
  test.each(['text/plain', 'application/x-www-form-urlencoded', 'application/problem+json'])('Content-Type %s rechazado', async type => {
    privado(await enviar(app, token, undefined, { type }), 400); expect(reservar).not.toHaveBeenCalled();
  });
  test.each(['ausente', 'firma', 'expirado', 'revocado', 'usuario-borrado'])('JWT %s normaliza401/no-store sin reservar', async modo => {
    let t: string | undefined = token;
    if (modo === 'ausente') t = undefined;
    if (modo === 'firma') t = new JwtService({ secret: 'otro-solo-fixture' }).sign({ sub: 'usuario-actual', tokenVersion: 3 });
    if (modo === 'expirado') t = jwt.sign({ sub: 'usuario-actual', tokenVersion: 3 }, { expiresIn: -1 });
    if (modo === 'revocado' && usuario) usuario.tokenVersion++;
    if (modo === 'usuario-borrado') usuario = null;
    const w = await enviar(app, t); privado(w, 401);
    expect(w.body).toEqual({ statusCode: 401, message: 'Autenticación requerida', error: 'Unauthorized' });
    expect(reservar).not.toHaveBeenCalled(); expect(leer).not.toHaveBeenCalled();
  });
  test('req.user falsificado sin vínculo del guard no autentica', async () => {
    const req = { headers: { 'content-type': 'application/json' }, query: {}, user: { id: 'usuario-actual' } } as unknown as Request;
    const res = { setHeader: jest.fn() } as unknown as Response;
    await expect(frontera.consultar(req, res, 'p', { pregunta: 'hola' })).rejects.toMatchObject({ status: 401 });
    expect(reservar).not.toHaveBeenCalled();
  });
  test('tokenVersion cambia entre Passport y precondición:401 antes de cuota', async () => {
    buscar.mockImplementationOnce(async () => ({ ...usuario })).mockImplementation(async () => ({ ...usuario, tokenVersion: 4 }));
    privado(await enviar(app, token), 401); expect(reservar).not.toHaveBeenCalled();
  });
  test('identidad actual distinta al vínculo Passport se rechaza', async () => {
    deps.identidad = () => ({ verificarActual: async () => ({ usuarioId: 'otro' }) });
    privado(await enviar(app, token), 401); expect(leer).not.toHaveBeenCalled(); expect(reservar).not.toHaveBeenCalled();
  });
  test.each(['inexistente', 'ajeno', 'eliminado', 'membresia-revocada'])('404 idéntico %s antes del flag', async () => {
    leer.mockResolvedValue(null); const w = await enviar(app, token); privado(w, 404);
    expect(w.body).toEqual({ statusCode: 404, message: 'Recurso no encontrado', error: 'Not Found' });
    expect(reservar).not.toHaveBeenCalled();
  });
  test('403 solo para visible con flag=false', async () => {
    leer.mockResolvedValue({ espacioId: 'espacio-actual', asistenteActivo: false });
    const w = await enviar(app, token); privado(w, 403);
    expect(w.body).toEqual({ statusCode: 403, message: 'Asistente desactivado', error: 'Forbidden' });
    expect(reservar).not.toHaveBeenCalled();
  });
  test.each(errores)('mapper %s conserva clasificación17A y envelope del filtro real', async (tipo, status, message, error) => {
    ejecutar.mockResolvedValue({ ok: false, error: { tipo, mensaje: 'SECRETO' } });
    const w = await enviar(app, token); privado(w, status); expect(w.body).toEqual({ statusCode: status, message, error });
    expect(reservar).toHaveBeenCalledTimes(1);
  });
  test('validación interna desconocida es 503 sin registrar contenido ni atribuirla al usuario', async () => {
    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    ejecutar.mockResolvedValue({ ok: false, error: { tipo: 'VALIDACION', mensaje: 'SECRETO' } });
    const w = await enviar(app, token); privado(w, 503);
    expect(w.body).toEqual({ statusCode: 503, message: 'Servicio no disponible', error: 'Service Unavailable' });
    expect(log).not.toHaveBeenCalled(); expect(reservar).toHaveBeenCalledTimes(1);
  });
  test.each([null, {}, { ok: true, datos: { respuesta: '' } }, { ok: true, datos: { respuesta: 'parcial', contexto: 'SECRETO' } },
    { ok: true, datos: { respuesta: 'parcial' }, testigo: 'SECRETO' }, { ok: false, error: { tipo: 'OTRO', mensaje: 'SECRETO' } }])('resultado inválido %# nunca expone internals', async resultado => {
    ejecutar.mockResolvedValue(resultado); const w = await enviar(app, token); privado(w, 500);
    expect(w.body).toEqual({ statusCode: 500, message: 'No se pudo completar la solicitud', error: 'Internal Server Error' });
  });
  test('getter de resultado no se ejecuta', () => {
    const getter = jest.fn(() => 'SECRETO');
    expect(() => respuesta17B2({ ok: true, datos: Object.defineProperty({}, 'respuesta', { get: getter }) })).toThrow();
    expect(getter).not.toHaveBeenCalled();
  });
  test.each(['guard', 'acceso', 'core'])('fallo ajeno %s:500 controlado sin stack/cause/log del filtro', async punto => {
    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    const error = new UnauthorizedException('SECRETO');
    if (punto === 'guard') buscar.mockRejectedValue(new Error('SECRETO'));
    if (punto === 'acceso') leer.mockRejectedValue(error);
    if (punto === 'core') ejecutar.mockRejectedValue(error);
    const w = await enviar(app, token); privado(w, 500);
    expect(w.body).toEqual({ statusCode: 500, message: 'No se pudo completar la solicitud', error: 'Internal Server Error' });
    expect(log).not.toHaveBeenCalled();
  });
  test('orden prechecks -> reserva await confirmación -> crear17A; no trabajo antes del commit', async () => {
    let confirmar!: () => void; let dentro!: () => void;
    const barrera = new Promise<void>(r => { confirmar = r; });
    const iniciada = new Promise<void>(r => { dentro = r; });
    reservar.mockImplementation(async () => { expect(leer).toHaveBeenCalled(); dentro(); await barrera; });
    const pendiente = enviar(app, token);
    await iniciada; expect(crear).not.toHaveBeenCalled(); expect(ejecutar).not.toHaveBeenCalled();
    confirmar(); privado(await pendiente, 200); expect(reservar).toHaveBeenCalledTimes(1);
  });
  test.each(['precondicion', 'reserva'])('deadline agotado en %s impide17A sin ampliar el presupuesto', async punto => {
    const ahora = performance.now.bind(performance); let retraso = 0;
    jest.spyOn(performance, 'now').mockImplementation(() => ahora() + retraso);
    if (punto === 'precondicion') leer.mockImplementation(async () => {
      retraso = 16000; return { espacioId: 'espacio-actual', asistenteActivo: true };
    });
    else reservar.mockImplementation(async () => { retraso = 16000; });
    privado(await enviar(app, token), 503); expect(crear).not.toHaveBeenCalled();
    expect(reservar).toHaveBeenCalledTimes(punto === 'precondicion' ? 0 : 1);
  });
  test('credencial exacta capturada por guard se vuelve a verificar, no identidad cliente', async () => {
    const verificar = jest.spyOn(jwt, 'verifyAsync');
    privado(await enviar(app, token), 200);
    expect(verificar).toHaveBeenCalledWith(token);
    expect(Object.keys(crear.mock.calls[0]?.[1])).toEqual(['proyectoId', 'espacioId', 'usuarioId']);
  });
  test('10/11 con doble de cuota:11 es429 exacto/Retry-After BD sin17A', async () => {
    let usadas = 0;
    reservar.mockImplementation(async () => { if (usadas >= 10) throw new CuotaAgotada17C(1234); usadas++; });
    for (let n = 0; n < 10; n++) privado(await enviar(app, token), 200);
    const w = await enviar(app, token); privado(w, 429);
    expect(w.body).toEqual({ statusCode: 429, message: 'Límite de consultas del asistente alcanzado', error: 'Too Many Requests' });
    expect(w.headers['retry-after']).toBe('1234'); expect(ejecutar).toHaveBeenCalledTimes(10);
  });
  test.each(['commit-incierto', 'dependencia', 'retry-invalido'])('cuota %s:503 fail-closed, una tentativa, no core', async modo => {
    reservar.mockRejectedValue(modo === 'retry-invalido' ? new CuotaAgotada17C(0) : new Error('SECRETO'));
    const w = await enviar(app, token); privado(w, 503);
    expect(w.body).toEqual({ statusCode: 503, message: 'Servicio no disponible', error: 'Service Unavailable' });
    expect(reservar).toHaveBeenCalledTimes(1); expect(crear).not.toHaveBeenCalled();
  });
  test('101 requests: Throttler default real antes de JWT,429/Retry-After/no-store sin cuota', async () => {
    for (let n = 0; n < 100; n++) privado(await enviar(app), 401);
    const w = await enviar(app); privado(w, 429);
    // ThrottlerException instalada contiene response string; el filtro global real usa exception.name.
    expect(w.body).toEqual({ statusCode: 429, message: 'ThrottlerException: Too Many Requests', error: 'ThrottlerException' });
    expect(Number(w.headers['retry-after'])).toBeGreaterThan(0);
    expect(Number.isSafeInteger(Number(w.headers['retry-after']))).toBe(true);
    expect(reservar).not.toHaveBeenCalled();
  });

  test('composición privada: reserva confirmada ANTES de17A original/OFF ->503 con liberación identificada', async () => {
    const eventos: string[] = [];
    let usadas=0;const ledger=new DobleCuotaReservas(()=>usadas,n=>{usadas=n;});
    const durable=new DobleConsultaDurable(()=>usadas,n=>{usadas=n;});
    const prisma = {
      proyecto: { findFirst: jest.fn(async () => { eventos.push('acceso'); return { espacioId: 'e', espacio: { asistenteActivo: true } }; }) },
      $queryRaw:async(q:Prisma.Sql)=>durable.query(q),
      $transaction: jest.fn(async (fn: Parameters<BaseCuota17C['$transaction']>[0]) => {
        eventos.push('reserva');
        const resultado = await fn({ $executeRaw: async (q:Prisma.Sql) => durable.execute(q)??ledger.execute(q)??0, $queryRaw: async <T>(q:Prisma.Sql) => {
          const r=durable.query(q)??ledger.query(q);if(r===undefined)throw Error('SQL_DOBLE_NO_DEFINIDO');return r as T;
        } });
        eventos.push('commit'); return resultado;
      }),
    } as unknown as PrismaService;
    frontera = componerFrontera17B2(prisma, jwt, { buscarPorId: buscar });
    const off = jest.spyOn(ProveedorNoConfigurado17B2.prototype, 'responder');
    const w = await enviar(app, token); privado(w, 503);
    expect(w.body).toEqual({ statusCode: 503, message: 'Servicio no disponible', error: 'Service Unavailable' });
    expect(prisma.$transaction).toHaveBeenCalledTimes(3); expect(off).toHaveBeenCalledTimes(1);expect(usadas).toBe(0);
    expect(eventos.filter(e=>e==='commit')).toHaveLength(3);expect(eventos.indexOf('commit')).toBeGreaterThan(eventos.indexOf('reserva'));
    expect(ProveedorNoConfigurado17B2.prototype.responder.length).toBe(0);
  });
  test('commit incierto en repositorio17C ORIGINAL impide crear17A', async () => {
    const db: BaseCuota17C = { $transaction: async fn => {
      await fn({ $executeRaw: async () => 0, $queryRaw: async <T>() => [{ admitida: true, retryAfterSegundos: 50 }] as T });
      throw new Error('SECRETO commit incierto');
    } };
    deps.cuota = new PrismaCuotaAsistente17C(db);
    privado(await enviar(app, token), 503); expect(crear).not.toHaveBeenCalled();
  });
  test.each(['membresia', 'flag', 'espacio', 'identidad'])('revalidación17A original conserva descarte después de reserva: %s', async modo => {
    const prisma = { proyecto: { findFirst: jest.fn(async () => ({ espacioId: 'espacio-actual', espacio: { asistenteActivo: true } })) } } as unknown as PrismaService;
    const acceso = new PrismaAccesoResumenProyecto(prisma);
    const identidad = new JwtIdentidadAsistente(jwt, { buscarPorId: buscar }, () => token);
    const off = jest.spyOn(ProveedorNoConfigurado17B2.prototype, 'responder');
    deps.crear = (_i, contexto) => {
      // Cambio entre admisión y primera guarda17A: no se libera ningún dato ni llama al proveedor.
      if (modo === 'identidad' && usuario) usuario.tokenVersion++;
      if (modo === 'membresia') jest.mocked(prisma.proyecto.findFirst).mockResolvedValue(null);
      if (modo === 'flag') jest.mocked(prisma.proyecto.findFirst).mockResolvedValue({ espacioId: 'espacio-actual', espacio: { asistenteActivo: false } } as never);
      if (modo === 'espacio') jest.mocked(prisma.proyecto.findFirst).mockResolvedValue({ espacioId: 'otro', espacio: { asistenteActivo: true } } as never);
      return componerAsistente17A(prisma, identidad, acceso, contexto, new ProveedorNoConfigurado17B2(), { maxIteraciones: 3, deadlineTotalMs: 15000 });
    };
    privado(await enviar(app, token), modo === 'identidad' ? 401 : modo === 'flag' ? 403 : 404);
    expect(reservar).toHaveBeenCalledTimes(1); expect(off).not.toHaveBeenCalled();
  });
  test.each(['membresia', 'flag', 'espacio', 'identidad'])('revalidación17A POSTproveedor descarta salida completa: %s', async modo => {
    const findFirst = jest.fn(async () => ({ espacioId: 'espacio-actual', espacio: { asistenteActivo: true } } as
      { espacioId: string; espacio: { asistenteActivo: boolean } } | null));
    const prisma = { proyecto: { findFirst } } as unknown as PrismaService;
    const acceso = new PrismaAccesoResumenProyecto(prisma);
    const responder = jest.fn(async () => {
      if (modo === 'identidad' && usuario) usuario.tokenVersion++;
      if (modo === 'membresia') findFirst.mockResolvedValue(null);
      if (modo === 'flag') findFirst.mockResolvedValue({ espacioId: 'espacio-actual', espacio: { asistenteActivo: false } });
      if (modo === 'espacio') findFirst.mockResolvedValue({ espacioId: 'otro', espacio: { asistenteActivo: true } });
      return { tipo: 'final', respuesta: 'SECRETO parcial', referencias: [] };
    }); // Doble EXCLUSIVO de esta prueba; nunca disponible en la fábrica productiva OFF.
    deps.crear = (identidad, contexto) => componerAsistente17A(prisma, identidad, acceso, contexto, { responder },
      { maxIteraciones: 3, deadlineTotalMs: 15000 });
    const w = await enviar(app, token);
    privado(w, modo === 'identidad' ? 401 : modo === 'flag' ? 403 : 404);
    expect(reservar).toHaveBeenCalledTimes(1); expect(responder).toHaveBeenCalledTimes(1);
  });
});

describe('17B2 reglas privadas y ausencia de exposición', () => {
  test('DTO conserva string sin setters/getters ni coerción', () => {
    const getter = jest.fn(() => 'hola');
    expect(() => validarConsulta17B2(Object.defineProperty({}, 'pregunta', { get: getter }))).toThrow();
    expect(getter).not.toHaveBeenCalled();
    expect(() => validarConsulta17B2({ pregunta: new String('hola') })).toThrow();
  });
  test('acceso ORIGINAL usa miembro del espacio actual sin ProyectoMiembro/rol/archivado/Bandeja', async () => {
    const findFirst = jest.fn(async () => ({ espacioId: 'e', espacio: { asistenteActivo: true } }));
    const acceso = new PrismaAccesoResumenProyecto({ proyecto: { findFirst } } as unknown as PrismaService);
    expect(await acceso.leerActual('p', 'u')).toEqual({ espacioId: 'e', asistenteActivo: true });
    expect(findFirst).toHaveBeenCalledWith({ where: { id: 'p', eliminadoEn: null, espacio: { membresias: { some: { usuarioId: 'u' } } } },
      select: { espacioId: true, espacio: { select: { asistenteActivo: true } } } });
  });
  test('grafo main registra solo universal local; B1/Groq/proveedor externo permanecen fuera', () => {
    const src = resolve(__dirname, '../../..');
    const pendientes = [resolve(src, 'main.ts')]; const visitados = new Set<string>();
    while (pendientes.length) {
      const archivo = pendientes.pop()!; if (visitados.has(archivo)) continue;
      visitados.add(archivo); const texto = readFileSync(archivo, 'utf8');
      expect(archivo.slice(resolve('src').length)).not.toMatch(/asistente-b1\.module|asistente-groq\.module|proveedor-groq|transporte-groq/);
      for (const m of texto.matchAll(/(?:from\s+|import\s*\(|require\s*\()\s*['"](\.[^'"]+)['"]/g)) {
        const base = resolve(dirname(archivo), m[1]!);
        const candidatos = [base + '.ts', resolve(base, 'index.ts')];
        const existente = candidatos.find(c => { try { readFileSync(c); return true; } catch { return false; } });
        if (existente) pendientes.push(existente);
      }
    }
    expect(visitados.has(resolve(src, 'app.module.ts'))).toBe(true);
    expect(visitados.size).toBeGreaterThan(30);
    const productivos = todosLosTs(src);
    for (const file of productivos) {
      const texto = readFileSync(file, 'utf8');
      expect(texto).not.toMatch(/(?:from\s+|import\s*\(|require\s*\()\s*['"][^'"]*(?:proveedor-falso|test\/helpers)/i);
    }
    expect(visitados.has(resolve(src,'interfaces/http/asistente-17b2/asistente-universal.module.ts'))).toBe(true);
    expect(readFileSync(resolve(src, 'app.module.ts'), 'utf8')).not.toMatch(/AsistenteB1|AsistenteGroq/);
  });
});
