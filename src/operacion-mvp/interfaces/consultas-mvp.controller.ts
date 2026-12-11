import { Controller, Get, Query, Req, UseFilters } from '@nestjs/common';
import type { Request } from 'express';
import { ConsultasMvpService, type RutaConsultaMvp } from '../aplicacion/consultas-mvp.service';
import { COOKIE_SESION_OPERACION } from '../aplicacion/operacion-mvp.service';
import { CookieOperacion } from './cookie-operacion';
import { contextoDesde } from './guard-operacion';
import { FiltroOperacionMvp } from './filtro-errores';
import { ErrorOperacion } from '../dominio/errores';

@Controller('operacion')
@UseFilters(FiltroOperacionMvp)
export class ConsultasMvpController {
  constructor(private readonly consultas: ConsultasMvpService, private readonly cookies: CookieOperacion) {}
  private leer(ruta: RutaConsultaMvp, req: Request, query: Record<string, unknown>) {
    if (req.body !== undefined) throw ErrorOperacion.entrada();
    return this.consultas.consultar(contextoDesde(req), this.cookies.leerOpcional(req, COOKIE_SESION_OPERACION), ruta, query);
  }
  @Get('resumen') resumen(@Req() req:Request,@Query() q:Record<string,unknown>) {return this.leer('resumen',req,q);}
  @Get('usuarios') usuarios(@Req() req:Request,@Query() q:Record<string,unknown>) {return this.leer('usuarios',req,q);}
  @Get('espacios') espacios(@Req() req:Request,@Query() q:Record<string,unknown>) {return this.leer('espacios',req,q);}
  @Get('proyectos') proyectos(@Req() req:Request,@Query() q:Record<string,unknown>) {return this.leer('proyectos',req,q);}
  @Get('sistema/estado') salud(@Req() req:Request,@Query() q:Record<string,unknown>) {return this.leer('sistema/estado',req,q);}
  @Get('integrantes') integrantes(@Req() req:Request,@Query() q:Record<string,unknown>) {return this.leer('integrantes',req,q);}
  @Get('tareas') tareas(@Req() req:Request,@Query() q:Record<string,unknown>) {return this.leer('tareas',req,q);}
  @Get('sistema/consumo-ia') consumo(@Req() req:Request,@Query() q:Record<string,unknown>) {return this.leer('sistema/consumo-ia',req,q);}
}
