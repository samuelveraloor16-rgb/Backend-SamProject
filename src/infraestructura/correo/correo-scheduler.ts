import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { CorreoDispatcher } from '../../aplicacion/correo/correo-dispatcher';
import { PrismaCorreoVencimientos } from './prisma-correo-vencimientos';

/** No es un flag de usuario: falta integrar evidencia verificada y ratificar
 * vigencia de asignaciones/comentarios. Ninguna variable de entorno suple esto. */
@Injectable()
export class CorreoPreparacion {
  disponible(): boolean { return false; }
}

@Injectable()
export class CorreoScheduler {
  private ocupado = false;
  private readonly logger = new Logger(CorreoScheduler.name);
  constructor(private readonly dispatcher: CorreoDispatcher,
    private readonly vencimientos: PrismaCorreoVencimientos,
    private readonly preparacion: CorreoPreparacion) {}

  @Interval('rf21-correo', 60000)
  async tick(): Promise<void> {
    if (this.ocupado || process.env.RF21_CORREO_ENABLED !== 'true'
      || process.env.RF21_CORREO_SCHEDULER_ENABLED !== 'true' || !this.preparacion.disponible()) return;
    this.ocupado = true;
    try {
      await this.vencimientos.ejecutar();
      await this.dispatcher.ejecutar();
    } catch {
      // Nunca loguear excepción, SMTP, identidad, dirección ni contenido.
      this.logger.warn('CORREO_LOTE_NO_COMPLETADO');
    } finally { this.ocupado = false; }
  }
}
