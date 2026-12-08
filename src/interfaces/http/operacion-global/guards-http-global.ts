import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { ErrorSeguridadGlobal } from '../../../aplicacion/operacion-global/error-seguridad-global';
import { COOKIE_PREAUTH_GLOBAL } from './cookie-http-global';
import { FRONTERA_HTTP_GLOBAL, FronteraHttpGlobal } from './frontera-http-global';

@Injectable()
export class ContextoHttpGlobalGuard implements CanActivate {
  constructor(@Inject(FRONTERA_HTTP_GLOBAL) private readonly f: FronteraHttpGlobal) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<Request>(); this.f.contexto(req);
    return true;
  }
}
@Injectable()
export class PreauthHttpGlobalGuard implements CanActivate {
  constructor(@Inject(FRONTERA_HTTP_GLOBAL) private readonly f: FronteraHttpGlobal) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<Request>();
    try {
      if (!this.f.cookies.leer(req, COOKIE_PREAUTH_GLOBAL)) throw new ErrorSeguridadGlobal(403);
      this.f.csrf(req);
    } catch (e) { return this.f.rechazar(req, e instanceof ErrorSeguridadGlobal ? e : new ErrorSeguridadGlobal(503)); }
    return true;
  }
}
@Injectable()
export class SesionHttpGlobalGuard implements CanActivate {
  constructor(@Inject(FRONTERA_HTTP_GLOBAL) private readonly f: FronteraHttpGlobal) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<Request>();
    let credencial;
    try { credencial = this.f.credencial(req); }
    catch (e) { return this.f.rechazar(req, e instanceof ErrorSeguridadGlobal ? e : new ErrorSeguridadGlobal(503)); }
    await this.f.seguridad.validarSesion(this.f.contexto(req), credencial);
    return true; // No autoridad cacheable: casos de lectura/logout revalidan siempre.
  }
}
