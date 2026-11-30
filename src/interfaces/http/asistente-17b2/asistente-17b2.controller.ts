import { Body, Controller, Header, HttpCode, Inject, Param, Post, Req, Res, UseFilters, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Consulta17B2Pipe } from './consulta-17b2.dto';
import { FRONTERA_17B2, FronteraAsistente17B2 } from './frontera-17b2';
import { Jwt17B2Guard } from './jwt-17b2.guard';
import { FiltroPrivado17B2 } from './transporte-17b2';

/** Metadatos privados únicamente: NO listado/importado por ningún módulo activo. */
@Controller('proyectos/:id/asistente/consultas')
@UseGuards(Jwt17B2Guard)
@UseFilters(FiltroPrivado17B2)
export class Asistente17B2Controller {
  constructor(@Inject(FRONTERA_17B2) private readonly frontera: FronteraAsistente17B2) {}
  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  consultar(@Req() req: Request, @Res({ passthrough: true }) res: Response,
    @Param('id') id: string, @Body(new Consulta17B2Pipe()) body: unknown) {
    return this.frontera.consultar(req, res, id, body);
  }
}
