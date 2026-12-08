/** No guarda causes, input, tokens, hashes ni errores de proveedores. */
export class ErrorSeguridadGlobal extends Error {
  constructor(
    readonly codigo: 400 | 401 | 403 | 429 | 503,
    readonly reintentarEnSegundos?: number,
    /** Señal interna de transporte, jamás parte del envelope. */
    readonly borrarPreauth = false,
  ) {
    super(codigo === 503 ? 'Seguridad no verificable' : codigo === 429 ? 'Límite temporal' : 'Solicitud no autorizada');
    this.name = 'ErrorSeguridadGlobal';
  }
}
/** Rechazo conocido ANTES de una intención T1. Nunca clasifica errores de una
 * transacción iniciada ni ACK incierto como recuperables. Solo servidor interno. */
export class RechazoAdmisionConocido extends ErrorSeguridadGlobal {
  constructor(codigo: 429 | 503, segundos = 1, readonly global = false) { super(codigo, segundos); }
}
