import { BadRequestException, Inject, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import {
  CORREO_VERIFICACION_SENDER,
  type CorreoVerificacionSender,
  type EstadoVerificacionCorreo,
  VERIFICACION_CORREO_GATE,
  type VerificacionCorreoGate,
  VERIFICACION_CORREO_REPOSITORY,
  type VerificacionCorreoRepository,
} from '../../dominio/puertos/verificacion-correo.port';

export const VERIFICACION_CORREO_TTL_MINUTOS = 30;
export const RESPUESTA_SOLICITUD_VERIFICACION =
  'Si la dirección actual puede verificarse, recibirás un enlace temporal.';
const ERROR_TOKEN = 'El enlace de verificación es inválido o ha caducado';

const sha256 = (valor: string) => createHash('sha256').update(valor).digest('hex');

@Injectable()
export class VerificacionCorreoService {
  private readonly logger = new Logger(VerificacionCorreoService.name);
  constructor(
    @Inject(VERIFICACION_CORREO_REPOSITORY) private readonly repositorio: VerificacionCorreoRepository,
    @Inject(CORREO_VERIFICACION_SENDER) private readonly correo: CorreoVerificacionSender,
    @Inject(VERIFICACION_CORREO_GATE) private readonly gate: VerificacionCorreoGate,
  ) {}

  async estado(usuarioId: string): Promise<EstadoVerificacionCorreo> {
    const estado = await this.repositorio.estado(usuarioId);
    if (!estado) throw new UnauthorizedException('Usuario no encontrado');
    return estado;
  }

  async solicitar(usuarioId: string): Promise<{ mensaje: string }> {
    if (!this.gate.habilitada()) return { mensaje: RESPUESTA_SOLICITUD_VERIFICACION };
    const token = randomBytes(32).toString('hex');
    const destino = await this.repositorio.reemplazarToken(
      usuarioId, sha256(token), VERIFICACION_CORREO_TTL_MINUTOS,
    );
    if (destino) {
      try {
        const base = 'samproject://verify-email';
        const enviado = await this.correo.enviar({
          para: destino.email,
          nombre: destino.nombre,
          enlace: `${base}?token=${token}`,
          ttlMinutos: VERIFICACION_CORREO_TTL_MINUTOS,
        });
        if (!enviado) this.logger.warn('No se pudo confirmar el envío de verificación');
      } catch {
        this.logger.warn('No se pudo confirmar el envío de verificación');
      }
    }
    return { mensaje: RESPUESTA_SOLICITUD_VERIFICACION };
  }

  async confirmar(token: string): Promise<{ mensaje: string }> {
    if (!await this.repositorio.consumir(sha256(token))) throw new BadRequestException(ERROR_TOKEN);
    return { mensaje: 'Correo verificado correctamente' };
  }
}
