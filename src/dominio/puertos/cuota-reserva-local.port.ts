export type EstadoReservaCuota = 'RESERVADA' | 'CONFIRMADA' | 'LIBERADA';

/** Puerto para operaciones locales retenidas hasta confirmación durable. */
export interface ReservaLocalPort {
  readonly modoReserva: 'LOCAL_CON_LEASE';
  reservar(usuario: string, id: string): Promise<EstadoReservaCuota>;
  finalizar(usuario: string, id: string, exito: boolean): Promise<EstadoReservaCuota>;
}
