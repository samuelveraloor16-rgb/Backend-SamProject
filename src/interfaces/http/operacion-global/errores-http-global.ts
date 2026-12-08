import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { ErrorSeguridadGlobal } from '../../../aplicacion/operacion-global/error-seguridad-global';

export function errorHttpGlobal(error: unknown) {
  const statusCode = error instanceof ErrorSeguridadGlobal ? error.codigo : 500;
  const nombres = { 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 429: 'Too Many Requests',
    503: 'Service Unavailable', 500: 'Internal Server Error' } as const;
  return { statusCode, message: error instanceof ErrorSeguridadGlobal ? error.message : 'No se pudo completar la solicitud', error: nombres[statusCode] };
}

export function responderErrorGlobal(res: Response, error: unknown) {
  // Solo bootstrap401 deliberado puede emitir material: lo escribe el controller.
  res.removeHeader('Set-Cookie'); res.removeHeader('X-CSRF-Token');
  res.setHeader('Cache-Control', 'no-store');
  if (error instanceof ErrorSeguridadGlobal && error.codigo === 429) {
    res.setHeader('Retry-After', String(Number.isSafeInteger(error.reintentarEnSegundos) && error.reintentarEnSegundos! > 0 ? error.reintentarEnSegundos : 1));
  }
  const body = errorHttpGlobal(error);
  res.status(body.statusCode).json(body);
}

@Catch()
export class FiltroHttpOperacionGlobal implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) { responderErrorGlobal(host.switchToHttp().getResponse<Response>(), error); }
}
