import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { calcularProgreso } from '../../dominio/metricas/progreso';
import { METRICAS_REPOSITORY, type MetricasRepository } from '../../dominio/puertos/metricas.repository';
import { calcularRitmoSemanal } from '../../dominio/metricas/ritmo-semanal';
import type { TareaContable } from '../../dominio/metricas/progreso';

/** Principal global explícito: el caller mantiene autorización y auditoría hasta commit.
 * No representa una membresía móvil ni habilita lectura de contenido de tareas. */
export function resumenContableGlobal(principal: {
  tipo: 'OPERADOR_GLOBAL'; operadorReferencia: string;
  capacidad: 'plataforma:proyectos:leer-metricas-v2' | 'plataforma:resumen:leer-indicadores-v2';
}, contables: TareaContable[], corte: Date) {
  if (principal.tipo !== 'OPERADOR_GLOBAL' || !principal.operadorReferencia
    || !['plataforma:proyectos:leer-metricas-v2','plataforma:resumen:leer-indicadores-v2'].includes(principal.capacidad)) throw new Error('Principal global inválido');
  return calcularProgreso(contables, corte);
}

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
      // §11 aditiva v1.8.2: conteos físicos de la misma instantánea/corte. No derivan
      // de `contables` y NO suman `total` (los padres con subtareas se incluyen aquí,
      // pero siguen excluidos del denominador RF11).
      ...instantanea.fisicos,
      trabajoPendiente: resumen.pendientes + resumen.enCurso,
      ritmo: calcularRitmoSemanal(calculadoEn, instantanea.historial),
    };
  }
}
