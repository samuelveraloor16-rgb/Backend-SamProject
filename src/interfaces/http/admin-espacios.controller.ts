import { Body, Controller, Get, Header, Param, Query, UseGuards } from '@nestjs/common';
import { AdminEspaciosService } from '../../aplicacion/admin/admin-espacios.service';
import { PaginacionDto } from '../../aplicacion/comun/paginacion';
import { ListarProyectosQueryDto } from '../../aplicacion/dtos/proyecto-dtos';
import { CurrentUser, type UsuarioAutenticado } from './current-user.decorator';
import { JwtAuthGuard } from './jwt-auth.guard';
import { ConsultaMetricasDto } from './metricas.controller';

@Controller('admin/espacios')
@UseGuards(JwtAuthGuard)
export class AdminEspaciosController {
  constructor(private readonly admin: AdminEspaciosService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  listar(@CurrentUser() usuario: UsuarioAutenticado, @Query() query: PaginacionDto) {
    return this.admin.listar(usuario.id, query);
  }

  @Get(':espacioId')
  @Header('Cache-Control', 'private, no-store')
  obtener(@CurrentUser() usuario: UsuarioAutenticado, @Param('espacioId') espacioId: string,
    @Query() _query: ConsultaMetricasDto) {
    return this.admin.obtener(espacioId, usuario.id);
  }

  @Get(':espacioId/proyectos')
  @Header('Cache-Control', 'private, no-store')
  listarProyectos(@CurrentUser() usuario: UsuarioAutenticado, @Param('espacioId') espacioId: string,
    @Query() query: ListarProyectosQueryDto) {
    return this.admin.listarProyectos(espacioId, usuario.id, query);
  }

  @Get(':espacioId/proyectos/:proyectoId/metricas')
  @Header('Cache-Control', 'private, no-store')
  obtenerMetricas(@CurrentUser() usuario: UsuarioAutenticado, @Param('espacioId') espacioId: string,
    @Param('proyectoId') proyectoId: string, @Query() _query: ConsultaMetricasDto,
    @Body() _body: ConsultaMetricasDto) {
    return this.admin.obtenerMetricas(espacioId, proyectoId, usuario.id);
  }
}
