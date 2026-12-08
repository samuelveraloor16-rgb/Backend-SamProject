import type { CapacidadOperacionGlobal } from './capacidad-operacion-global';

/**
 * Proyección mínima del principal independiente de Usuario/RolEspacio (G0 §2).
 * No acredita autenticación ni concesión vigente: se revalidarán en servidor.
 * No modela contraseñas, factores, membresías ni credenciales compartidas.
 */
export interface OperadorGlobal {
  readonly referencia: string;
  readonly capacidades: readonly CapacidadOperacionGlobal[];
}
