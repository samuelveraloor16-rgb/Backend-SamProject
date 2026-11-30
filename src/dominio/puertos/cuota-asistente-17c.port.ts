/** Errores de admisión EXTERNOS a los seis Resultado.error.tipo de 17A. Sin HTTP. */
export class CuotaAgotada17C extends Error {
  readonly tipo = 'CUOTA_AGOTADA_17C';
  constructor(readonly retryAfterSegundos: number) {
    super('Límite de consultas del asistente alcanzado');
  }
}

export class CuotaIndisponible17C extends Error {
  readonly tipo = 'CUOTA_INDISPONIBLE_17C';
  constructor() { super('Servicio no disponible'); }
}

export interface CuotaAsistente17CPort {
  /** Solo identidad servidor. Resolve ÚNICAMENTE después de confirmación durable. */
  reservar(usuarioId: string): Promise<void>;
}

/** Puerto privado de composición servidor, no DTO ni prueba de autorización cliente.
 * Debe comprobar body/JWT/proyecto/membresía/flag actuales ANTES de retornar.
 * No sustituye guardas ni revalidaciones integrales de 17A.
 */
export interface PrecondicionesAdmision17CPort {
  verificarActual(): Promise<Readonly<{ usuarioId: string }>>;
}
