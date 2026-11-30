import type { TareaContable } from '../metricas/progreso';
import type { HistorialSemanal } from '../metricas/ritmo-semanal';

export const METRICAS_REPOSITORY = Symbol('METRICAS_REPOSITORY');

export interface ProyeccionResumenProyecto {
  espacioId: string;
  fechas: { fechaInicio: Date | null; fechaFin: Date | null };
  miembros: Array<{ id: string; nombre: string }>;
}

export interface MetricasRepository {
  /** Una instantánea y un corte BD; null oculta ajenos. */
  leerInstantaneaVisible(proyectoId: string, usuarioId: string, proyeccion?: 'RESUMEN_ASISTENTE'): Promise<{
    proyecto: { id: string; nombre: string };
    calculadoEn: Date;
    contables: TareaContable[];
    historial: HistorialSemanal;
    /** Solo al solicitarla; misma transacción/corte que contables e historial. */
    resumenProyecto?: ProyeccionResumenProyecto;
  } | null>;
}
