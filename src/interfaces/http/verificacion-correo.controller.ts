import { Body, Controller, Get, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ConfirmarVerificacionCorreoDto } from '../../aplicacion/dtos/confirmar-verificacion-correo.dto';
import { VerificacionCorreoService } from '../../aplicacion/perfil/verificacion-correo.service';
import { CurrentUser, type UsuarioAutenticado } from './current-user.decorator';
import { JwtAuthGuard } from './jwt-auth.guard';

@Controller('perfil/correo')
export class VerificacionCorreoController {
  constructor(private readonly servicio: VerificacionCorreoService) {}

  @Get('verificacion')
  @UseGuards(JwtAuthGuard)
  estado(@CurrentUser() usuario: UsuarioAutenticado) { return this.servicio.estado(usuario.id); }

  @Post('verificacion/solicitar')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 3, ttl: 900_000 } })
  solicitar(@CurrentUser() usuario: UsuarioAutenticado) { return this.servicio.solicitar(usuario.id); }

  @Post('verificacion/confirmar')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  confirmar(@Body() dto: ConfirmarVerificacionCorreoDto) { return this.servicio.confirmar(dto.token); }
}
