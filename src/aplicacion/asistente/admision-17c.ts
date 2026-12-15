import {
  CuotaAgotada17C, CuotaIndisponible17C,
  type CuotaAsistente17CPort, type PrecondicionesAdmision17CPort,
} from '../../dominio/puertos/cuota-asistente-17c.port';
import type { ReservaLocalPort } from '../../dominio/puertos/cuota-reserva-local.port';
import { AdmisionReservaLocal } from './admision-reserva-local';

/** Wrapper privado sin DI/controller. No recibe identidad ni proyecto del cliente.
 * La composición futura debe implementar las precondiciones con las guardas reales.
 */
export class AdmisionAsistente17C {
  constructor(private readonly precondiciones: PrecondicionesAdmision17CPort,
    private readonly cuota: CuotaAsistente17CPort | ReservaLocalPort) {}

  async ejecutar<T>(trabajo17A: () => Promise<T>, verificarVigencia: () => void = () => undefined): Promise<T> {
    if ('modoReserva' in this.cuota) {
      if (this.cuota.modoReserva !== 'LOCAL_CON_LEASE') throw new CuotaIndisponible17C();
      return new AdmisionReservaLocal(this.precondiciones, this.cuota).ejecutar(trabajo17A, valor => {
        if (!valor || typeof valor !== 'object' || !Object.hasOwn(valor, 'ok')) return true;
        const ok = Object.getOwnPropertyDescriptor(valor, 'ok');
        if (!ok || !Object.hasOwn(ok, 'value') || typeof ok.value !== 'boolean') throw new CuotaIndisponible17C();
        return ok.value;
      }, verificarVigencia);
    }
    const identidad = await this.precondiciones.verificarActual();
    if (typeof identidad.usuarioId !== 'string' || !identidad.usuarioId.length) {
      throw new CuotaIndisponible17C();
    }
    try {
      await this.cuota.reservar(identidad.usuarioId);
    } catch (error) {
      if (error instanceof CuotaAgotada17C && Number.isSafeInteger(error.retryAfterSegundos)
        && error.retryAfterSegundos > 0) throw error;
      throw new CuotaIndisponible17C();
    }
    // Ningún catch/finally reembolsa; ni siquiera si trabajo falla o se desconecta.
    return trabajo17A();
  }
}
