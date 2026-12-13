import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { MiDiaService } from '../../aplicacion/mi-dia/mi-dia.service';
import { CurrentUser, type UsuarioAutenticado } from './current-user.decorator';
import { JwtAuthGuard } from './jwt-auth.guard';

@Controller('experimental/mi-dia')
@UseGuards(JwtAuthGuard)
export class MiDiaController {
  constructor(private readonly miDia: MiDiaService) {}
  @Get()
  listar(@CurrentUser() usuario: UsuarioAutenticado, @Query() query: Record<string, unknown>) {
    return this.miDia.listar(usuario.id, query);
  }
}
