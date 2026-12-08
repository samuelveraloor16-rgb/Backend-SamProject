import type { TransaccionSeguridadGlobal, UnidadSeguridadOperacionGlobal } from '../../dominio/puertos/seguridad-operacion-global.port';
import { ErrorSeguridadGlobal } from '../../aplicacion/operacion-global/error-seguridad-global';
import { exigir, type BarreraDurableSeguridadGlobal, type ClientePrismaSeguridadGlobal, type TiempoBdSeguridadGlobal } from './prisma-seguridad-global.types';
import { ejecutarTrabajoSeguridad } from './transaccion-seguridad-global';
import { exigirPersistenciaAuthB1 } from './compatibilidad-auth-b1';

/** Sin Nest/PrismaService ni instanciacion/conexion de cliente. No retries:
 * ni P2034, ni unicidad, ni commit desconocido reejecutan callbacks/credenciales.
 * Un fallo deja gate DURABLE cerrado (incluye fallo al reabrir tras commit).
 * No se afirma que rollback conserve quemas ni que 503 signifique sin efectos.
 */
export class PrismaUnidadSeguridadGlobal implements UnidadSeguridadOperacionGlobal {
  constructor(private readonly cliente: ClientePrismaSeguridadGlobal, private readonly tiempo: TiempoBdSeguridadGlobal,
    private readonly barrera: BarreraDurableSeguridadGlobal) {
    exigir(cliente && typeof cliente.$transaction === 'function' && tiempo && typeof tiempo.ahora === 'function'
      && barrera && typeof barrera.adquirir === 'function');
  }
  async ejecutar<T>(trabajo: (tx: TransaccionSeguridadGlobal) => Promise<T>): Promise<T> {
    exigirPersistenciaAuthB1(); // Antes de claim/TX/conexión: contrato incompatible.
    try {
      const cierre = await this.barrera.adquirir();
      exigir(cierre && typeof cierre.confirmarCommit === 'function');
      const resultado = await this.cliente.$transaction(async tx =>
        (await ejecutarTrabajoSeguridad(tx, this.tiempo, trabajo)).valor, { isolationLevel: 'Serializable' });
      await cierre.confirmarCommit();
      return resultado; // Ningun valor antes del commit conocido + gate confirmado.
    } catch { throw new ErrorSeguridadGlobal(503); }
  }
}
