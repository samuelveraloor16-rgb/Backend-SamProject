import {
  CuotaAgotada17C, CuotaIndisponible17C,
  type CuotaAsistente17CPort, type PrecondicionesAdmision17CPort,
} from '../../dominio/puertos/cuota-asistente-17c.port';

/** Wrapper privado sin DI/controller. No recibe identidad ni proyecto del cliente.
 * La composición futura debe implementar las precondiciones con las guardas reales.
 */
export class AdmisionAsistente17C {
  constructor(private readonly precondiciones: PrecondicionesAdmision17CPort,
    private readonly cuota: CuotaAsistente17CPort) {}

  async ejecutar<T>(trabajo17A: () => Promise<T>): Promise<T> {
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
