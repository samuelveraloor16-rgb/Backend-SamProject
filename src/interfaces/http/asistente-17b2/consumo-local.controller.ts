import { Controller, Get, Header, Inject, Req, UseFilters, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { Jwt17B2Guard, credencialVerificada17B2 } from './jwt-17b2.guard';
import { FiltroPrivado17B2 } from './transporte-17b2';
import { error17B2, esControlada17B2 } from './errores-17b2';
export const CONSUMO_LOCAL = Symbol('CONSUMO_LOCAL');
export interface LecturaConsumoPropioLocal {
  verificar(token: string, usuarioId: string): Promise<boolean>;
  leer(usuarioId: string): Promise<unknown>;
}
/** Preparado únicamente en composición interna OFF; nunca acepta usuarioId de cliente. */
@Controller('asistente/consumo')
@UseGuards(Jwt17B2Guard)
@UseFilters(FiltroPrivado17B2)
export class ConsumoLocalController {
  constructor(@Inject(CONSUMO_LOCAL) private readonly servicio: LecturaConsumoPropioLocal) {}
  @Get()
  @Header('Cache-Control', 'private, no-store')
  async leer(@Req() req: Request) {
    if (Object.keys(req.query ?? {}).length || (req.body && Object.keys(req.body as object).length)) throw error17B2('VALIDACION');
    const c = credencialVerificada17B2(req);
    if (!c || !await this.servicio.verificar(c.token, c.usuarioId)) throw error17B2('NO_AUTENTICADO');
    try {
      const datos = await this.servicio.leer(c.usuarioId);
      if (!await this.servicio.verificar(c.token, c.usuarioId)) throw error17B2('NO_AUTENTICADO');
      return datos;
    } catch (e) { if (esControlada17B2(e)) throw e; throw error17B2('NO_DISPONIBLE'); }
  }
}
