import type { AccesoResumenProyecto, IdentidadAsistente } from '../../dominio/puertos/resumen-proyecto-asistente.port';
import { fallo, type Resultado } from './obtener-resumen-proyecto';

/** Contexto inmutable servidor, sin credenciales en envelopes del modelo. */
export class Guarda17A {
  constructor(private readonly identidad: IdentidadAsistente, private readonly acceso: AccesoResumenProyecto,
    readonly proyectoId: string, readonly espacioId: string, readonly usuarioId: string) { Object.freeze(this); }
  async verificarActual(): Promise<Resultado<true>> {
    try {
      const i = await this.identidad.verificarActual();
      if (!i || i.usuarioId !== this.usuarioId) return fallo('NO_AUTENTICADO');
      const a = await this.acceso.leerActual(this.proyectoId, i.usuarioId);
      if (!a || a.espacioId !== this.espacioId) return fallo('NO_ENCONTRADO');
      if (!a.asistenteActivo) return fallo('NO_PERMITIDO');
      return { ok: true, datos: true };
    } catch { return fallo('NO_DISPONIBLE'); }
  }
}
