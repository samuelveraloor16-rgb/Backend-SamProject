import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { PushCoordinator } from '../../aplicacion/push/push-coordinator';

/** Avisos internos normales: independientes de las compuertas de envío externo.
 * Un solo lote (100 candidatos, hasta tres intentos transitorios) por minuto.
 * El coordinador protege solapamientos; identidadAviso persiste la deduplicación
 * al reiniciar y permite recomenzar el barrido sin reproducir avisos.
 */
@Injectable()
export class InappReminderScheduler {
  private readonly logger = new Logger(InappReminderScheduler.name);

  constructor(private readonly coordinator: PushCoordinator) {}

  @Interval('rf21-inapp-reminders', 60_000)
  async tick(): Promise<void> {
    try {
      const result = await this.coordinator.ejecutar('SOLO_INAPP');
      if (!result.omitido && result.deteccion === 'ERROR') {
        this.logger.warn('RF21: lote interno incompleto; se conserva el cursor para reintento');
      }
    } catch {
      // No exponer SQL, identificadores ni configuración en los logs del timer.
      this.logger.warn('RF21: fallo de programación interna');
    }
  }
}
