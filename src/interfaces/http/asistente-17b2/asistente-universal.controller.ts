import { Body, Controller, Get, Header, HttpCode, HttpException, Inject, Param, Patch, Post, Req, Res, UseFilters, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { credencialVerificada17B2, Jwt17B2Guard } from './jwt-17b2.guard';
import { controlar17B2, dtoInvalido17B2, error17B2 } from './errores-17b2';
import { validarTransporte17B2 } from './consulta-17b2.dto';
import { validarConsultaUniversal, type ConsultaUniversalDto } from './consulta-universal.dto';
import { validarClaveConsulta, validarZonaUsuario } from '../../../infraestructura/repositorios/prisma-consulta-durable';
import { CuotaAgotada17C } from '../../../dominio/puertos/cuota-asistente-17c.port';
import { FiltroPrivado17B2 } from './transporte-17b2';

export const CONSULTA_UNIVERSAL = Symbol('CONSULTA_UNIVERSAL');
export interface ConsultaUniversalPort {
  /** El adaptador servidor debe revalidar identidad, alcance y cuota antes de liberar cualquier dato. */
  consultar(credencial: Readonly<{ token: string; usuarioId: string }>, dto: ConsultaUniversalDto, clave: string): Promise<unknown>;
  historial?(c: {token:string;usuarioId:string}, id:string, antes?:number):Promise<unknown>;
  consumo?(c:{token:string;usuarioId:string}):Promise<unknown>;
  zona?(c:{token:string;usuarioId:string},zona?:string):Promise<unknown>;
}

/** Motor local registrado. No construye ni habilita proveedor externo. */
@Controller('asistente/universal')
@UseGuards(Jwt17B2Guard)
@UseFilters(FiltroPrivado17B2)
export class AsistenteUniversalController {
  constructor(@Inject(CONSULTA_UNIVERSAL) private readonly servicio: ConsultaUniversalPort) {}

  @Post('consultas')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  consultar(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: unknown): Promise<unknown> {
    res.setHeader('Cache-Control', 'private, no-store');
    validarTransporte17B2(req);
    const dto = validarConsultaUniversal(body);
    const credencial = credencialVerificada17B2(req);
    if (!credencial) throw error17B2('NO_AUTENTICADO');
    let clave:string;
    try {clave=validarClaveConsulta(req.headers['idempotency-key']);}catch{throw dtoInvalido17B2();}
    return this.seguro(this.servicio.consultar(credencial, dto, clave),res).then(r=>{
      const operacion=r as {pendiente?:boolean;resultado?:unknown;repetida?:boolean};
      if(operacion.pendiente){res.status(202);res.setHeader('Retry-After','1');return{estado:'EN_CURSO',reintentarConMismaClave:true};}
      res.setHeader('Idempotency-Replayed',String(operacion.repetida===true));
      return operacion.resultado??r;
    });
  }
  private async seguro(p:Promise<unknown>,res:Response){
    try{return await p;}catch(e){
      if(e instanceof CuotaAgotada17C){res.setHeader('Retry-After',String(e.retryAfterSegundos));throw controlar17B2(new HttpException({statusCode:429,message:'Límite de consultas del asistente alcanzado',error:'Too Many Requests'},429));}
      if(e instanceof HttpException && [400,401,403,404,409].includes(e.getStatus()))throw controlar17B2(e);
      res.setHeader('Retry-After','1');res.setHeader('X-Sam-Request-Status','REINTENTAR_MISMA_CLAVE');throw error17B2('NO_DISPONIBLE');
    }
  }
  private propia(req:Request){const c=credencialVerificada17B2(req);if(!c)throw error17B2('NO_AUTENTICADO');return c;}
  @Get('consumo')
  consumo(@Req() req:Request,@Res({passthrough:true})res:Response){
    if(Reflect.ownKeys(req.query).length||req.body&&Reflect.ownKeys(req.body).length)throw dtoInvalido17B2();
    if(!this.servicio.consumo)throw error17B2('NO_DISPONIBLE');return this.seguro(this.servicio.consumo(this.propia(req)),res);
  }
  @Get('conversaciones/:id')
  historial(@Req()req:Request,@Res({passthrough:true})res:Response,@Param('id')id:string){
    if(Object.keys(req.query).some(k=>k!=='antesDeTurno')||req.body&&Reflect.ownKeys(req.body).length)throw dtoInvalido17B2();
    let antes:number|undefined;try{validarClaveConsulta(id);}catch{throw dtoInvalido17B2();}
    if(req.query.antesDeTurno!==undefined){if(typeof req.query.antesDeTurno!=='string'||!/^\d{1,10}$/.test(req.query.antesDeTurno))throw dtoInvalido17B2();antes=Number(req.query.antesDeTurno);if(antes<1||antes>2147483647)throw dtoInvalido17B2();}
    if(!this.servicio.historial)throw error17B2('NO_DISPONIBLE');return this.seguro(this.servicio.historial(this.propia(req),id,antes),res);
  }
  @Get('zona-horaria')
  zona(@Req()req:Request,@Res({passthrough:true})res:Response){
    if(Reflect.ownKeys(req.query).length||req.body&&Reflect.ownKeys(req.body).length)throw dtoInvalido17B2();
    if(!this.servicio.zona)throw error17B2('NO_DISPONIBLE');return this.seguro(this.servicio.zona(this.propia(req)),res);
  }
  @Patch('zona-horaria')
  cambiarZona(@Req()req:Request,@Res({passthrough:true})res:Response,@Body()body:unknown){
    validarTransporte17B2(req);
    if(!body||typeof body!=='object'||Reflect.ownKeys(body).length!==1)throw dtoInvalido17B2();
    const d=Object.getOwnPropertyDescriptor(body,'zona');let zona:string;
    try{if(!d||!Object.hasOwn(d,'value'))throw Error();zona=validarZonaUsuario(d.value);}catch{throw dtoInvalido17B2();}
    if(!this.servicio.zona)throw error17B2('NO_DISPONIBLE');return this.seguro(this.servicio.zona(this.propia(req),zona),res);
  }
}
