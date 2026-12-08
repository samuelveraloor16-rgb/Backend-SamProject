import { Body, Controller, Delete, Get, Header, HttpCode, Inject, Post, Req, UseFilters, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { credencialVerificada17B2, Jwt17B2Guard } from './jwt-17b2.guard';
import { FiltroPrivado17B2 } from './transporte-17b2';
import { error17B2, esControlada17B2 } from './errores-17b2';
import { VERSION_AVISO_GROQ } from './aviso-groq';

export const CONSENTIMIENTO_GROQ = Symbol('CONSENTIMIENTO_GROQ');
export interface ServicioConsentimientoGroq {
  verificar(token:string, usuarioId:string):Promise<boolean>;
  vigente(usuarioId:string):Promise<boolean>;
  aceptar(usuarioId:string):Promise<void>;
  retirar(usuarioId:string):Promise<void>;
}
@Controller('asistente/consentimiento')
@UseGuards(Jwt17B2Guard)
@UseFilters(FiltroPrivado17B2)
export class ConsentimientoGroqController {
  constructor(@Inject(CONSENTIMIENTO_GROQ) private readonly servicio:ServicioConsentimientoGroq) {}
  private async operar(req:Request, accion:'leer'|'aceptar'|'retirar', body?:unknown) {
    if (Object.keys(req.query ?? {}).length) throw error17B2('VALIDACION');
    if (accion === 'aceptar') {
      if (!body || typeof body !== 'object' || Array.isArray(body) || ![Object.prototype,null].includes(Object.getPrototypeOf(body)) ||
          Reflect.ownKeys(body).length !== 1 || Object.getOwnPropertyDescriptor(body,'version')?.value !== VERSION_AVISO_GROQ) throw error17B2('VALIDACION');
    } else if (body !== undefined && (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length)) throw error17B2('VALIDACION');
    const c=credencialVerificada17B2(req);
    if (!c) throw error17B2('NO_AUTENTICADO');
    try {
      if (!await this.servicio.verificar(c.token,c.usuarioId)) throw error17B2('NO_AUTENTICADO');
      if (accion === 'aceptar') await this.servicio.aceptar(c.usuarioId);
      if (accion === 'retirar') await this.servicio.retirar(c.usuarioId);
      const aceptado=await this.servicio.vigente(c.usuarioId);
      if (!await this.servicio.verificar(c.token,c.usuarioId)) throw error17B2('NO_AUTENTICADO');
      return {version:VERSION_AVISO_GROQ,aceptado};
    } catch(e) { if (esControlada17B2(e)) throw e; throw error17B2('NO_DISPONIBLE'); }
  }
  @Get() @Header('Cache-Control','private, no-store') leer(@Req() req:Request) { return this.operar(req,'leer',req.body); }
  @Post() @HttpCode(200) @Header('Cache-Control','private, no-store') aceptar(@Req() req:Request,@Body() body:unknown) { return this.operar(req,'aceptar',body); }
  @Delete() @Header('Cache-Control','private, no-store') retirar(@Req() req:Request) { return this.operar(req,'retirar',req.body); }
}
