import type { CargaPersonaRepository, InstantaneaCarga } from '../../dominio/puertos/carga-persona.repository';
import { calcularCargaPersona, ContextoCargaNoVerificable } from '../../dominio/metricas/carga-persona';

/** Proyección reusable de métricas; sin registro DI público ni dependencia del ejecutor IA. */
export class CargaPersonaService {
  constructor(private readonly repositorio: CargaPersonaRepository) {}

  async obtener(proyectoId: string, usuarioId: string, espacioId: string) {
    const instantanea = await this.repositorio.leerVisible(proyectoId, usuarioId, espacioId);
    if (instantanea === null) return null;
    if (instantanea.proyectoId !== proyectoId || instantanea.espacioId !== espacioId) return null;
    try {
      return { instantanea, carga: calcularCargaPersona(instantanea) };
    } catch (error) {
      if (error instanceof ContextoCargaNoVerificable) return null;
      throw error;
    }
  }

  verificarActual(proyectoId: string, usuarioId: string, instantanea: InstantaneaCarga) {
    return this.repositorio.verificarActual(proyectoId, usuarioId, instantanea);
  }
}
