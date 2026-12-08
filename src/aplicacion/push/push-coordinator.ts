import type { DetectorVencimientos } from './detector-vencimientos';
import type { PushDispatcher } from './push-dispatcher';
import { ModoRecordatorios, validarModoRecordatorios } from '../../dominio/puertos/vencimientos.repository';

/** Un lote por invocación. Sin timers, hooks de arranque ni limpieza implícita. */
export class PushCoordinator {
  private activo = false;
  private readonly barridos: Partial<Record<ModoRecordatorios, { ahora: Date; cursor?: string }>> = {};

  constructor(private readonly detector: Pick<DetectorVencimientos, 'ejecutar'>,
    private readonly dispatcher: Pick<PushDispatcher, 'despachar'>,
    private readonly transitorio: (error: unknown) => boolean,
    private readonly clock: () => Date = () => new Date()) {}

  async ejecutar(modo: ModoRecordatorios = 'DEFAULT') {
    validarModoRecordatorios(modo);
    if (this.activo) return { omitido: true as const };
    this.activo = true;
    try {
      this.barridos[modo] ??= { ahora: new Date(this.clock().getTime()) };
      const pagina = this.barridos[modo]!;
      let generadas = 0;
      let deteccion: 'OK' | 'ERROR' = 'ERROR';
      for (let intento = 0; intento < 3; intento++) {
        try {
          const instante = new Date(pagina.ahora.getTime());
          const resultado = modo === 'DEFAULT'
            ? await this.detector.ejecutar(instante, 100, pagina.cursor)
            : await this.detector.ejecutar(instante, 100, pagina.cursor, modo);
          // Solo confirmar cursor tras completar TODA la página. La repetición
          // conserva instante/cursor y la unicidad durable absorbe commits previos.
          this.barridos[modo] = resultado.siguiente === null ? undefined : { ahora: pagina.ahora, cursor: resultado.siguiente };
          generadas = resultado.encolados;
          deteccion = 'OK';
          break;
        } catch (error) {
          if (!this.transitorio(error)) break;
        }
      }
      if (modo === 'SOLO_INAPP') {
        return { omitido: false as const, deteccion, despacho: 'OMITIDO' as const, procesadas: 0, generadas };
      }
      // Un fallo de detección no impide procesar outbox ya confirmado.
      // No reejecutar el dispatcher ante un resultado incierto de I/O externo.
      try {
        return { omitido: false as const, deteccion, despacho: 'OK' as const, procesadas: await this.dispatcher.despachar(100) };
      } catch {
        return { omitido: false as const, deteccion, despacho: 'ERROR' as const, procesadas: 0 };
      }
    } finally {
      this.activo = false;
    }
  }
}
