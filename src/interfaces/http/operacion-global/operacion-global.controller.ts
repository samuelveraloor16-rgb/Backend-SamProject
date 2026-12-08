import { Controller, Get, HttpCode, Inject, Post, Req, Res, UseFilters, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ErrorSeguridadGlobal } from '../../../aplicacion/operacion-global/error-seguridad-global';
import { COOKIE_PREAUTH_GLOBAL, COOKIE_SESION_GLOBAL } from './cookie-http-global';
import { InicioHttpGlobalDto, MfaHttpGlobalDto } from './dtos-http-global';
import { errorHttpGlobal, FiltroHttpOperacionGlobal } from './errores-http-global';
import { ContextoHttpGlobalGuard, PreauthHttpGlobalGuard, SesionHttpGlobalGuard } from './guards-http-global';
import { FRONTERA_HTTP_GLOBAL, FronteraHttpGlobal } from './frontera-http-global';

@Controller('operacion')
@UseFilters(FiltroHttpOperacionGlobal)
@UseGuards(ContextoHttpGlobalGuard)
export class OperacionGlobalHttpController {
  constructor(@Inject(FRONTERA_HTTP_GLOBAL) private readonly f: FronteraHttpGlobal) {}

  @Get('sesion')
  async sesion(@Req() req: Request, @Res() res: Response) {
    try {
      const body = await this.f.seguridad.validarSesion(this.f.contexto(req), this.f.credencial(req));
      res.status(200).json(body); return;
    } catch (e) { if (!(e instanceof ErrorSeguridadGlobal) || e.codigo !== 401) throw e; }
    // Solo 401 de sesión permite bootstrap; 503/capacidad nunca se convierten en él.
    let preauth;
    try { preauth = this.f.cookies.leer(req, COOKIE_PREAUTH_GLOBAL); }
    catch { this.f.cookies.borrar(res, COOKIE_PREAUTH_GLOBAL); res.status(401).json(errorHttpGlobal(new ErrorSeguridadGlobal(401))); return; }
    let entrega;
    try { entrega = await this.f.seguridad.prepararPreauth(this.f.contexto(req), preauth); }
    catch (e) {
      if (!(e instanceof ErrorSeguridadGlobal) || e.codigo !== 401) throw e;
      if (e.borrarPreauth) this.f.cookies.borrar(res, COOKIE_PREAUTH_GLOBAL);
      // Sin emisión en esta respuesta. No borrar padre canónico que podría
      // vincular desafío vivo; preservarlo no le devuelve autoridad PREAUTH.
      res.status(401).json(errorHttpGlobal(e)); return;
    }
    entrega.consumirTransporte(m => {
      this.f.cookies.emitir(res, COOKIE_PREAUTH_GLOBAL, m.preauth!, entrega.respuesta.expiraEn);
      res.setHeader('X-CSRF-Token', m.csrf!);
    });
    res.status(401).json(errorHttpGlobal(new ErrorSeguridadGlobal(401)));
  }
  @Post('auth/iniciar')
  @HttpCode(202)
  @UseGuards(PreauthHttpGlobalGuard)
  async iniciar(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    let dto;
    try { dto = InicioHttpGlobalDto.leer(req.body, this.f.maxEntrada); }
    catch { return this.f.rechazar(req, new ErrorSeguridadGlobal(400)); }
    const preauth = this.f.cookies.leer(req, COOKIE_PREAUTH_GLOBAL)!;
    const entrega = await this.f.seguridad.iniciarPassword(this.f.contexto(req), preauth, this.f.csrf(req), dto);
    entrega.consumirTransporte(m => {
      res.setHeader('X-CSRF-Token', m.csrf!);
      // Conserva navegador hasta fin de desafío; NO revive preauth ya consumido.
      this.f.cookies.emitir(res, COOKIE_PREAUTH_GLOBAL, preauth, entrega.respuesta.expiraEn);
    });
    return entrega.respuesta;
  }
  @Post('auth/verificar-mfa')
  @HttpCode(200)
  @UseGuards(PreauthHttpGlobalGuard)
  async mfa(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    let dto;
    try { dto = MfaHttpGlobalDto.leer(req.body, this.f.maxEntrada); }
    catch { return this.f.rechazar(req, new ErrorSeguridadGlobal(400)); }
    let anterior;
    try { anterior = this.f.cookies.leer(req, COOKIE_SESION_GLOBAL); }
    catch (e) { return this.f.rechazar(req, e instanceof ErrorSeguridadGlobal ? e : new ErrorSeguridadGlobal(503)); }
    const entrega = await this.f.seguridad.verificarMfa(this.f.contexto(req), this.f.cookies.leer(req, COOKIE_PREAUTH_GLOBAL)!, this.f.csrf(req), dto,
      anterior ? { clase: 'SESION_OPACA_OPERACION', identificador: anterior } : undefined);
    entrega.consumirTransporte(m => this.f.cookies.emitir(res, COOKIE_SESION_GLOBAL, m.sesion!, entrega.respuesta.expiraEn));
    this.f.cookies.borrar(res, COOKIE_PREAUTH_GLOBAL);
    return entrega.respuesta;
  }
  @Post('auth/salir')
  @HttpCode(204)
  @UseGuards(SesionHttpGlobalGuard)
  async salir(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    let csrf;
    try { csrf = this.f.csrf(req); } catch { return this.f.rechazar(req, new ErrorSeguridadGlobal(403)); }
    await this.f.seguridad.salir(this.f.contexto(req), this.f.credencial(req), csrf);
    this.f.cookies.borrar(res, COOKIE_SESION_GLOBAL);
  }
  @Get('resumen')
  @UseGuards(SesionHttpGlobalGuard)
  resumen(@Req() req: Request) { return this.f.resumen(req); }
}
