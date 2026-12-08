import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import express from 'express';
import type { Server } from 'node:https';
import { OperacionMvpModule } from './operacion.module';
import { cargarConfiguracionOperacion, leerTlsOperacion, raizProyectoDesde } from './infraestructura/configuracion';
import { exigirTransporteInterfaz, exigirTransporteOperacion } from './interfaces/politica-http';
import { FiltroOperacionMvp, responderErrorOperacion } from './interfaces/filtro-errores';
import { esRutaApi, manejarInterfaz, resolverInterfazEstatica } from './interfaces/interfaz-estatica';

export async function iniciarOperacion(): Promise<void> {
  const raiz = raizProyectoDesde(__dirname);
  const config = cargarConfiguracionOperacion(raiz);
  const interfaz = resolverInterfazEstatica(raiz);
  if (config.puerto !== 8443) throw new Error('PUERTO_NO_APROBADO');
  const tls = leerTlsOperacion(config.directorioTls);
  const httpsOptions = { key: tls.key, cert: tls.cert, minVersion: 'TLSv1.2' as const, maxHeaderSize: 8192 };
  const app = await NestFactory.create(OperacionMvpModule, {
    httpsOptions,
    bodyParser: false, logger: false,
  });
  const server = app.getHttpAdapter().getInstance() as express.Express;
  server.disable('x-powered-by');
  server.set('trust proxy', false);
  server.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (esRutaApi(req)) {
      // Política de API intacta: HTTPS/Host/Origin/CSRF/Fetch Metadata/Authorization.
      try { exigirTransporteOperacion(req); next(); } catch (e) { responderErrorOperacion(res, e); }
      return;
    }
    // Interfaz y navegación: TLS/Host/GET-HEAD/sin Authorization; SPA y assets.
    try { exigirTransporteInterfaz(req); } catch (e) { responderErrorOperacion(res, e); return; }
    manejarInterfaz(req, res, interfaz);
  });
  server.use(express.json({ limit: 8192, strict: true, type: 'application/json' }));
  server.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    responderErrorOperacion(res, err);
  });
  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new FiltroOperacionMvp());
  app.enableShutdownHooks();
  const listener = app.getHttpServer() as Server;
  listener.maxHeadersCount = 64;
  listener.requestTimeout = 15000;
  listener.headersTimeout = 10000;
  await app.listen(8443, '127.0.0.1');
  console.log(`Operacion MVP: HTTPS localhost:8443, listener privado loopback; interfaz ${interfaz.disponible ? 'disponible' : 'no disponible (' + interfaz.motivo + ')'}; sin jobs.`);
}

if (require.main === module) void iniciarOperacion().catch(() => { console.error('OPERACION_INICIO_FALLIDO_SANEADO'); process.exitCode = 1; });
