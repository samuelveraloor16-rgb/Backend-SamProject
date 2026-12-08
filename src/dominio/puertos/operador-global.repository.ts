import type { RegistroConcesionGlobal, RegistroFactorTotp, RegistroOperadorGlobal } from '../operacion-global/registros-internos';

/** Sin provider, Usuario/JWT ni roles de espacio. */
export interface OperadorGlobalRepository {
  buscarPorReferencia(referencia: string): Promise<RegistroOperadorGlobal | null>;
  buscarPorIdentificador(identificadorInterno: string): Promise<RegistroOperadorGlobal | null>;
  obtenerConcesion(operadorReferencia: string): Promise<RegistroConcesionGlobal | null>;
  obtenerFactor(operadorReferencia: string): Promise<RegistroFactorTotp | null>;
}
/** Evidencias por referencias, verificadas independientemente fuera del puerto.
 * No autoautorización, recuperación unilateral ni bypass (G1.3-C).
 */
export interface ActoRecuperacionCliGlobal {
  readonly actoReferencia: string;
  readonly operadorReferencia: string;
  readonly verificacionIdentidadReferencia: string;
  readonly verificacionAutoridadReferencia: string;
  readonly autorizacionIndependienteReferencia: string;
  readonly ejecutorReferencia: string;
  readonly requestId: string;
}
export interface RecuperacionOperadorGlobalRepository {
  /** Indivisible: revalidar autorización/versiones, trazar duraderamente y
   * revocar sesiones/material utilizable/factor anterior. Fail-closed.
   * Nuevo enrolamiento CLI10min/un uso y confirmación aparte; sin códigos,
   * sesión, grant nuevo/reactivado ni privilegios automáticos. Custodia,
   * atribución CLI y frontera transaccional concreta pendientes.
   */
  iniciarRecuperacionAtomica(
    acto: ActoRecuperacionCliGlobal,
    versionesEsperadas: { readonly credencial: number; readonly factor: number; readonly concesion: number },
  ): Promise<'INVALIDADA_PENDIENTE_REENROLAMIENTO' | 'RECHAZADA'>;
}
