import { ExecutionContext, HttpException, Injectable } from '@nestjs/common';
import { ExtractJwt } from 'passport-jwt';
import type { Request, Response } from 'express';
import { JwtAuthGuard } from '../jwt-auth.guard';
import { error17B2 } from './errores-17b2';
import { telemetriaSolicitudGroq } from './telemetria-groq';

const verificadas = new WeakMap<Request, Readonly<{ token: string; usuarioId: string }>>();
/** Solo el guard tras Passport puede emitir este vínculo; req.user aislado no es credencial. */
export function credencialVerificada17B2(req: Request) { return verificadas.get(req); }
@Injectable()
export class Jwt17B2Guard extends JwtAuthGuard {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const res = context.switchToHttp().getResponse<Response>();
    res.setHeader('Cache-Control', 'private, no-store');
    verificadas.delete(req);
    const evento=/^\/api\/v1\/proyectos\/[^/]+\/asistente\/consultas\/?$/.test(req.path) ? telemetriaSolicitudGroq(req) : undefined;
    evento?.('INICIO');
    const token = ExtractJwt.fromAuthHeaderAsBearerToken()(req);
    if (!token) { evento?.('JWT_RECHAZADO'); throw error17B2('NO_AUTENTICADO'); }
    // Captura previa; Passport y la identidad posterior usan la MISMA credencial servidor.
    try {
      const permitido = await super.canActivate(context);
      const user = req.user as { id?: unknown } | undefined;
      if (!permitido || !user || typeof user.id !== 'string' || !user.id ||
        ExtractJwt.fromAuthHeaderAsBearerToken()(req) !== token) throw error17B2('NO_AUTENTICADO');
      verificadas.set(req, Object.freeze({ token, usuarioId: user.id }));
      evento?.('JWT_OK');
      res.once('finish', () => verificadas.delete(req));
      res.once('close', () => verificadas.delete(req));
      return true;
    } catch (error) {
      // Fallos de infraestructura no se convierten en una identidad aceptada ni se filtran.
      if (error instanceof HttpException && error.getStatus() === 401) { evento?.('JWT_RECHAZADO'); throw error17B2('NO_AUTENTICADO'); }
      evento?.('JWT_ERROR');
      throw error17B2('INTERNO');
    }
  }
}
