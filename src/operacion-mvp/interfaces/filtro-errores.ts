import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';
import type { Response } from 'express';
import { cuerpoError, ErrorOperacion } from '../dominio/errores';

function estadoSaneado(error: unknown): number {
  if (error instanceof ErrorOperacion) return error.statusCode;
  if (error && typeof error === 'object' && 'status' in error && (error.status === 400 || error.status === 413)) return 400;
  if (error instanceof HttpException) {
    const s = error.getStatus();
    if (s === 401 || s === 403 || s === 404 || s === 429 || s === 503) return s;
    if (s >= 400 && s < 500) return 400;
    return 500;
  }
  return 500;
}

export function responderErrorOperacion(res: Response, error: unknown): void {
  res.removeHeader('Set-Cookie');
  res.removeHeader('X-CSRF-Token');
  res.setHeader('Cache-Control', 'no-store');
  const statusCode = estadoSaneado(error);
  if (statusCode === 429) {
    const segundos = error instanceof ErrorOperacion && error.retryAfterSegundos
      ? error.retryAfterSegundos
      : 1;
    res.setHeader('Retry-After', String(Math.max(1, segundos)));
  }
  const cuerpo = cuerpoError(error);
  const saneado = { ...cuerpo, statusCode };
  if (statusCode === 400 && !(error instanceof ErrorOperacion)) {
    saneado.message = 'Solicitud no válida';
    saneado.error = 'Bad Request';
  }
  res.status(statusCode).json(saneado);
}

@Catch()
export class FiltroOperacionMvp implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    responderErrorOperacion(host.switchToHttp().getResponse<Response>(), error);
  }
}
