import { randomUUID } from 'node:crypto';
import { CuotaIndisponible17C, type PrecondicionesAdmision17CPort } from '../../dominio/puertos/cuota-asistente-17c.port';
import type { ReservaLocalPort } from '../../dominio/puertos/cuota-reserva-local.port';
export type { ReservaLocalPort } from '../../dominio/puertos/cuota-reserva-local.port';

/** Admisión de consultas con resultado retenido hasta confirmación durable.
 * No autoriza egreso remoto ni interpreta su resultado; el llamador conserva sus guardas. */
export class AdmisionReservaLocal {
  constructor(private readonly precondiciones: PrecondicionesAdmision17CPort, private readonly cuota: ReservaLocalPort) {}

  async ejecutar<T>(trabajo: () => Promise<T>, esExito: (valor: T) => boolean, verificarVigencia: () => void): Promise<T> {
    const identidad = await this.precondiciones.verificarActual();
    if (!identidad || typeof identidad.usuarioId !== 'string' || !identidad.usuarioId) throw new CuotaIndisponible17C();
    const usuario = identidad.usuarioId;
    const id = randomUUID();
    verificarVigencia();
    const reserva = await this.cuota.reservar(usuario, id);
    if (reserva !== 'RESERVADA') throw new CuotaIndisponible17C();
    let resultado: T;
    let exito: boolean;
    try {
      verificarVigencia();
      resultado = await trabajo();
      verificarVigencia();
      exito = esExito(resultado);
      if (typeof exito !== 'boolean') throw new CuotaIndisponible17C();
    } catch (error) {
      if (await this.cuota.finalizar(usuario, id, false) !== 'LIBERADA') throw new CuotaIndisponible17C();
      throw error;
    }
    if (!exito) {
      if (await this.cuota.finalizar(usuario, id, false) !== 'LIBERADA') throw new CuotaIndisponible17C();
      return resultado;
    }
    // Si la confirmación es incierta, nunca compensar a ciegas: no se libera el resultado.
    if (await this.cuota.finalizar(usuario, id, true) !== 'CONFIRMADA') throw new CuotaIndisponible17C();
    verificarVigencia();
    return resultado;
  }
}
