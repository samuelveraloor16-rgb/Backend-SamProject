import { CanActivate, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { randomUUID } from 'node:crypto';
import { COOKIE_SESION_OPERACION, OperacionMvpService } from '../aplicacion/operacion-mvp.service';
import { CookieOperacion } from './cookie-operacion';
import { ErrorOperacion } from '../dominio/errores';
import type { CapacidadOperacionMvp, ContextoSolicitudOperacion, SesionValidadaOperacion } from '../dominio/tipos';

export const CLAVE_SIN_SESION = 'operacion:sin-sesion';
export const CLAVE_CAPACIDAD = 'operacion:capacidad';
export const SinSesion = (): MethodDecorator & ClassDecorator => SetMetadata(CLAVE_SIN_SESION, true);
export const RequiereCapacidad = (capacidad: CapacidadOperacionMvp): MethodDecorator =>
  SetMetadata(CLAVE_CAPACIDAD, capacidad);

export const PROPIEDAD_SESION = 'operacionSesionMvp';

export function contextoDesde(req: Request): ContextoSolicitudOperacion {
  const ip = req.socket.remoteAddress ?? req.ip ?? 'desconocida';
  const userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
  return { requestId: randomUUID(), origen: typeof req.headers.origin === 'string' ? req.headers.origin : null, ip, userAgent };
}

/**
 * Guard global deny-by-default: toda ruta sin @SinSesion exige sesión válida,
 * factor activo y versiones vigentes revalidadas en cada petición. La
 * capacidad se comprueba contra la allowlist persistida.
 */
@Injectable()
export class GuardOperacionMvp implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly servicio: OperacionMvpService,
    private readonly cookies: CookieOperacion,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const handler = contexto.getHandler();
    const clase = contexto.getClass();
    const sinSesion = this.reflector.getAllAndOverride<boolean>(CLAVE_SIN_SESION, [handler, clase]);
    if (sinSesion) return true;

    const req = contexto.switchToHttp().getRequest<Request>();
    const ctx = contextoDesde(req);
    let token: string | undefined;
    try {
      token = this.cookies.leer(req, COOKIE_SESION_OPERACION);
    } catch {
      token = undefined;
    }
    if (!token) {
      await this.servicio.auditarAccesoRechazado(ctx, null, 401);
      throw ErrorOperacion.noAutenticado();
    }
    let sesion: SesionValidadaOperacion;
    try {
      sesion = await this.servicio.validarSesion(ctx, token);
    } catch (e) {
      if (e instanceof ErrorOperacion && e.statusCode >= 500) throw e;
      await this.servicio.auditarAccesoRechazado(ctx, null, 401);
      throw ErrorOperacion.noAutenticado();
    }
    const capacidad = this.reflector.getAllAndOverride<CapacidadOperacionMvp | undefined>(CLAVE_CAPACIDAD, [handler, clase]);
    if (capacidad && !sesion.operador.capacidades.includes(capacidad)) {
      await this.servicio.auditarAccesoRechazado(ctx, sesion.operador.referencia, 403);
      throw ErrorOperacion.prohibido();
    }
    (req as unknown as Record<string, unknown>)[PROPIEDAD_SESION] = sesion;
    return true;
  }
}
