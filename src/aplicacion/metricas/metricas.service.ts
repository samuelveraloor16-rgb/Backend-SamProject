import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { calcularProgreso } from '../../dominio/metricas/progreso';
import { METRICAS_REPOSITORY, type MetricasRepository } from '../../dominio/puertos/metricas.repository';
import { calcularRitmoSemanal } from '../../dominio/metricas/ritmo-semanal';

@Injectable()
export class MetricasService {
  constructor(@Inject(METRICAS_REPOSITORY) private readonly metricas: MetricasRepository) {}

  async obtener(proyectoId: string, usuarioId: string) {
    return (await this.obtenerResumenIdentificado(proyectoId, usuarioId)).metricas;
  }

  /** Proyección interna: identificación y cifras de la misma lectura autorizada. */
  async obtenerResumenIdentificado(proyectoId: string, usuarioId: string) {
    const instantanea = await this.metricas.leerInstantaneaVisible(proyectoId, usuarioId);
    if (instantanea === null) throw new NotFoundException('Proyecto no encontrado');
    return { proyecto: instantanea.proyecto, metricas: this.calcular(proyectoId, instantanea) };
  }

  /** RF25: amplía únicamente metadatos, sin otra lectura ni otra fórmula de métricas. */
  async obtenerResumenAsistente(proyectoId: string, usuarioId: string) {
    const instantanea = await this.metricas.leerInstantaneaVisible(proyectoId, usuarioId, 'RESUMEN_ASISTENTE');
    if (instantanea === null) throw new NotFoundException('Proyecto no encontrado');
    if (!instantanea.resumenProyecto) throw new Error('Proyección de resumen no disponible');
    return { ...instantanea.resumenProyecto, metricas: this.calcular(proyectoId, instantanea) };
  }

  private calcular(proyectoId: string, instantanea: NonNullable<Awaited<ReturnType<MetricasRepository['leerInstantaneaVisible']>>>) {
    const { contables, calculadoEn } = instantanea;
    const resumen = calcularProgreso(contables, calculadoEn);
    return {
      proyectoId,
      calculadoEn,
      ...resumen,
      trabajoPendiente: resumen.pendientes + resumen.enCurso,
      ritmo: calcularRitmoSemanal(calculadoEn, instantanea.historial),
    };
  }
}
