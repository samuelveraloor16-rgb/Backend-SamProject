import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MODULE_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Duplex } from 'node:stream';
import type { Socket } from 'node:net';
import { AppModule } from '../../app.module';
import { EspaciosService } from '../../aplicacion/espacios/espacios.service';
import { ProyectosService } from '../../aplicacion/proyectos/proyectos.service';
import { MetricasService } from '../../aplicacion/metricas/metricas.service';
import { USUARIO_REPOSITORY } from '../../dominio/puertos/usuario.repository';
import { METRICAS_REPOSITORY } from '../../dominio/puertos/metricas.repository';
import { MetricasModule } from '../../infraestructura/metricas/metricas.module';
import { EspaciosController } from './espacios.controller';
import { ProyectosController } from './proyectos.controller';
import { MetricasController } from './metricas.controller';
import { JwtStrategy } from './jwt.strategy';

// Solo reflexión del registro: PDF y Prisma no se construyen ni ejecutan aquí.
jest.mock('../../infraestructura/reportes/resumen.renderer', () => ({ ResumenRenderer: class {} }));

/** Pipeline Nest en memoria: sin listen, BD, configuración operativa o scheduler. */
async function enviar(app: INestApplication, ruta: string, authorization?: string) {
  const chunks: Buffer[] = [];
  const socket = new Duplex({ read() {}, write(b: Buffer, _e, done) { chunks.push(Buffer.from(b)); done(); } });
  const req = new IncomingMessage(socket as Socket);
  req.method = 'GET'; req.url = `/api/v1${ruta}`;
  req.headers = authorization ? { authorization } : {};
  req.rawHeaders = Object.entries(req.headers).flatMap(([k, v]) => [k, String(v)]);
  const res = new ServerResponse(req); res.assignSocket(socket as Socket);
  const finished = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Pipeline incompleto')), 3000);
    res.once('finish', () => { clearTimeout(timer); resolve(); });
  });
  try {
    const handler = app.getHttpAdapter().getInstance() as (r: IncomingMessage, s: ServerResponse) => void;
    handler(req, res); req.push(null); await finished;
    const wire = Buffer.concat(chunks).toString();
    return { status: res.statusCode, body: JSON.parse(wire.slice(wire.indexOf('\r\n\r\n') + 4)) as unknown };
  } finally { socket.destroy(); }
}

describe('Retirada exclusiva AdminWeb por espacio', () => {
  let app: INestApplication;
  const jwt = new JwtService({ secret: 'PUBLIC_FIXTURE_WORKSPACE_REMOVAL' });
  const auth = `Bearer ${jwt.sign({ sub: 'miembro', tokenVersion: 0 })}`;
  const leer = jest.fn(async () => ({ proyecto: { id: 'p', nombre: 'Ejemplo' },
    calculadoEn: new Date('2026-01-01T00:00:00Z'), contables: [], fisicos: { tareasPrincipales: 0, subtareas: 0 },
    historial: { desde: null, coberturaAcreditada: false, grupos: [] } }));
  beforeAll(async () => {
    // Usa la lista REAL del root, sin instanciar sus imports/infraestructura.
    const root = Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, AppModule) as unknown[];
    const metrics = Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, MetricasModule) as unknown[];
    expect(root).toEqual(expect.arrayContaining([EspaciosController, ProyectosController]));
    expect(metrics).toContain(MetricasController);
    expect(root.map(c => Reflect.getMetadata(PATH_METADATA, c as object))).not.toContain('admin/espacios');
    const module = await Test.createTestingModule({
      controllers: root.filter(c => c === EspaciosController || c === ProyectosController).concat(
        metrics.filter(c => c === MetricasController)) as [typeof EspaciosController, typeof ProyectosController, typeof MetricasController],
      providers: [JwtStrategy, MetricasService,
        { provide: ConfigService, useValue: { get: () => 'PUBLIC_FIXTURE_WORKSPACE_REMOVAL' } },
        { provide: USUARIO_REPOSITORY, useValue: { buscarPorId: async () => ({ id: 'miembro', tokenVersion: 0 }) } },
        { provide: METRICAS_REPOSITORY, useValue: { leerInstantaneaVisible: leer } },
        { provide: EspaciosService, useValue: { listar: async () => ({ datos: [], meta: { total: 0 } }), obtener: async () => ({ id: 's', miRol: 'MIEMBRO' }) } },
        { provide: ProyectosService, useValue: { listar: async () => ({ datos: [], meta: { total: 0 } }) } },
      ],
    }).compile();
    app = module.createNestApplication({ logger: false }); app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
    await app.init();
  });
  afterAll(async () => { await app?.close(); });
  it.each(['/admin/espacios', '/admin/espacios/s', '/admin/espacios/s/proyectos', '/admin/espacios/s/proyectos/p/metricas'])(
    '%s devuelve404 con y sin JWT, sin redirección a móvil', async ruta => {
      expect((await enviar(app, ruta)).status).toBe(404);
      expect((await enviar(app, ruta, auth)).status).toBe(404);
    });
  it.each(['/espacios', '/espacios/s', '/espacios/s/proyectos', '/proyectos/p/metricas'])(
    '%s conserva JWT401 y miembro legítimo200', async ruta => {
      expect((await enviar(app, ruta)).status).toBe(401);
      expect((await enviar(app, ruta, auth)).status).toBe(200);
    });
  it('conserva el DTO y cálculo canónico móvil sin agregar métricas globales', async () => {
    const r = await enviar(app, '/proyectos/p/metricas', auth);
    expect(r.body).toEqual({ proyectoId: 'p', calculadoEn: '2026-01-01T00:00:00.000Z', total: 0,
      hechas: 0, pendientes: 0, enCurso: 0, vencidas: 0, progreso: 0, tareasPrincipales: 0, subtareas: 0, trabajoPendiente: 0,
      ritmo: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } });
    expect(leer).toHaveBeenCalledWith('p', 'miembro');
  });
});
