import { Body, Controller, Get, HttpCode, Post, Req, Res, UseFilters } from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  COOKIE_PREAUTH_OPERACION,
  COOKIE_SESION_OPERACION,
  OperacionMvpService,
} from '../aplicacion/operacion-mvp.service';
import { CookieOperacion } from './cookie-operacion';
import { leerDtoInicio, leerDtoMfa } from './dtos';
import { ErrorOperacion, cuerpoError } from '../dominio/errores';
import { FiltroOperacionMvp, responderErrorOperacion } from './filtro-errores';
import { contextoDesde, SinSesion } from './guard-operacion';
import { ORIGEN_EXACTO_MVP } from '../dominio/tipos';
import { csrfValido } from '../dominio/validacion';

function exigirOrigen(req: Request, obligatorio: boolean): void {
  const origen = req.headers.origin;
  if (origen === undefined) {
    if (obligatorio) throw ErrorOperacion.prohibido();
    return;
  }
  if (typeof origen !== 'string' || origen !== ORIGEN_EXACTO_MVP) throw ErrorOperacion.prohibido();
}

function leerCsrf(req: Request): string {
  const valor = req.headers['x-csrf-token'];
  let veces = 0;
  for (let i = 0; i < req.rawHeaders.length; i += 2) {
    if (req.rawHeaders[i]?.toLowerCase() === 'x-csrf-token') veces++;
  }
  if (veces !== 1 || !csrfValido(valor)) throw ErrorOperacion.prohibido();
  return valor;
}

@Controller('operacion')
@UseFilters(FiltroOperacionMvp)
export class OperacionMvpController {
  constructor(
    private readonly servicio: OperacionMvpService,
    private readonly cookies: CookieOperacion,
  ) {}

  @Get('sesion')
  @SinSesion()
  async sesion(@Req() req: Request, @Res() res: Response): Promise<void> {
    res.setHeader('Cache-Control', 'no-store');
    try {
      exigirOrigen(req, false);
      if (req.body !== undefined || Object.keys(req.query).some(k => k !== 'version') || ('version' in req.query && req.query.version !== '2')) throw ErrorOperacion.entrada();
      const ctx = contextoDesde(req);
      const tokenSesion = this.cookies.leerOpcional(req, COOKIE_SESION_OPERACION);
      if (req.query.version === '2') {
        const cuerpo = await this.servicio.sesionIdentificada(ctx,tokenSesion);
        res.setHeader('X-CSRF-Token',cuerpo.csrfToken);
        res.status(200).json(cuerpo);
        return;
      }
      const tokenPreauth = this.cookies.leerOpcional(req, COOKIE_PREAUTH_OPERACION);
      const resultado = await this.servicio.bootstrap(ctx, tokenSesion, tokenPreauth);
      if (resultado.tipo === 'sesion') {
        res.setHeader('X-CSRF-Token', (resultado.cuerpo as { csrfToken: string }).csrfToken);
        res.status(200).json(resultado.cuerpo);
        return;
      }
      if (resultado.tipo === 'preauth') {
        this.cookies.emitir(res, COOKIE_PREAUTH_OPERACION, resultado.preauth, resultado.expiraEn);
        res.setHeader('X-CSRF-Token', resultado.csrf);
        res.status(401).json(cuerpoError(ErrorOperacion.noAutenticado()));
        return;
      }
      res.status(401).json(cuerpoError(ErrorOperacion.noAutenticado()));
    } catch (e) {
      responderErrorOperacion(res, e);
    }
  }

  @Post('auth/iniciar')
  @HttpCode(202)
  @SinSesion()
  async iniciar(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() body: unknown,
  ): Promise<unknown> {
    exigirOrigen(req, true);
    const dto = leerDtoInicio(body);
    const tokenPreauth = this.cookies.leer(req, COOKIE_PREAUTH_OPERACION);
    const csrf = leerCsrf(req);
    const resultado = await this.servicio.iniciar(contextoDesde(req), tokenPreauth, csrf, dto);
    this.cookies.emitir(res, COOKIE_PREAUTH_OPERACION, tokenPreauth!, resultado.preauthExpiracion);
    res.setHeader('X-CSRF-Token', resultado.csrf);
    return resultado.cuerpo;
  }

  @Post('auth/verificar-mfa')
  @HttpCode(200)
  @SinSesion()
  async verificarMfa(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() body: unknown,
  ): Promise<unknown> {
    exigirOrigen(req, true);
    const dto = leerDtoMfa(body);
    const tokenPreauth = this.cookies.leer(req, COOKIE_PREAUTH_OPERACION);
    const csrf = leerCsrf(req);
    const resultado = await this.servicio.verificarMfa(contextoDesde(req), tokenPreauth, csrf, dto);
    this.cookies.emitir(res, COOKIE_SESION_OPERACION, resultado.sesion, resultado.expiraEn);
    this.cookies.borrar(res, COOKIE_PREAUTH_OPERACION);
    res.setHeader('X-CSRF-Token', resultado.csrf);
    return resultado.cuerpo;
  }

  @Post('auth/salir')
  @HttpCode(204)
  async salir(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    exigirOrigen(req, true);
    const csrf = leerCsrf(req);
    const tokenSesion = this.cookies.leer(req, COOKIE_SESION_OPERACION);
    await this.servicio.salir(contextoDesde(req), tokenSesion, csrf);
    this.cookies.borrar(res, COOKIE_SESION_OPERACION);
  }

  @Post('sesion/renovar-inactividad')
  @HttpCode(200)
  async renovar(@Req() req: Request, @Res({passthrough:true}) res: Response) {
    exigirOrigen(req,true);
    if (req.body !== undefined || Object.keys(req.query).length) throw ErrorOperacion.entrada();
    const token = this.cookies.leerOpcional(req,COOKIE_SESION_OPERACION);
    const resultado = await this.servicio.renovarInactividad(contextoDesde(req),token,leerCsrf(req));
    this.cookies.emitir(res,COOKIE_SESION_OPERACION,token!,new Date(resultado.expiraEn));
    return resultado;
  }
}
