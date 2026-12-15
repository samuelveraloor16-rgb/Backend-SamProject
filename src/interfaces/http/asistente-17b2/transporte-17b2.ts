import { ArgumentsHost, Catch, INestApplication } from '@nestjs/common';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { ThrottlerException } from '@nestjs/throttler';
import { json, type ErrorRequestHandler, type Request, type Response } from 'express';
import { HttpExceptionFilter } from '../http-exception.filter';
import { dtoInvalido17B2, error17B2, esControlada17B2 } from './errores-17b2';

@Catch()
export class FiltroPrivado17B2 extends HttpExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    host.switchToHttp().getResponse<Response>().setHeader('Cache-Control', 'private, no-store');
    // ThrottlerGuard instalado emite Retry-After default; no se reemplaza ni se invoca dos veces.
    const seguro = esControlada17B2(error) ? error : error instanceof ThrottlerException
      ? new ThrottlerException() : error17B2('INTERNO');
    super.catch(seguro, host); // Envelope del filtro REAL, nunca causa/stack no controlados.
  }
}

/** Adaptación privada PRE-parser para una futura composición aislada.
 * Llamar antes de app.init (y antes de cualquier parser global). NO se llama en main/AppModule.
 * Los errores de JSON ocurren antes de que Nest pueda seleccionar filtros de controlador.
 */
export function instalarTransportePrivado17B2(app: Pick<INestApplication, 'use'>): void {
  const ruta = /^\/api\/v1\/(?:proyectos\/[^/]+\/asistente\/consultas|asistente\/universal\/(?:consultas|zona-horaria))\/?$/;
  const parser = json({ strict: false, type: 'application/json' });
  app.use(ruta, (req: Request, res: Response, next: () => void) => {
    if (req.method === 'POST' || req.method === 'PATCH') res.setHeader('Cache-Control', 'private, no-store');
    next();
  }, (req: Request, res: Response, next: () => void) => {
    if (req.method !== 'POST' && req.method !== 'PATCH') { next(); return; }
    parser(req, res, next);
  }, ((error, req, res, next) => {
    if (!error || req.method !== 'POST' && req.method !== 'PATCH') { next(error); return; }
    let validacion = false;
    try {
      const tipo: unknown = typeof error === 'object' ? Object.getOwnPropertyDescriptor(error, 'type')?.value : undefined;
      validacion = typeof tipo === 'string' && ['entity.parse.failed', 'entity.too.large', 'encoding.unsupported',
        'charset.unsupported', 'request.aborted', 'request.size.invalid'].includes(tipo);
    } catch { /* Un error ajeno nunca se publica ni se convierte en causa del nuevo error. */ }
    new FiltroPrivado17B2().catch(validacion ? dtoInvalido17B2() : error17B2('INTERNO'),
      new ExecutionContextHost([req, res, next]));
  }) as ErrorRequestHandler);
}
