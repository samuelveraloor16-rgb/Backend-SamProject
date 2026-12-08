import { ErrorSeguridadGlobal } from '../../aplicacion/operacion-global/error-seguridad-global';

/** BLOQUEO OPERATIVO independiente del código preparado B1-b. Generar tipos,
 * validar schema o pasar dobles NO acredita PG/SQL/grants/gate/custodia.
 * Sin flag/env/default para levantarlo. SOLO superficie global privada. */
export function exigirPersistenciaAuthB1(): void {
  throw new ErrorSeguridadGlobal(503);
}
