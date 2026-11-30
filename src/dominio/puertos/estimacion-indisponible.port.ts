import type { ResumenProgreso } from '../metricas/progreso';
import type { calcularRitmoSemanal } from '../metricas/ritmo-semanal';

export interface TestigoEstimacion {
  id: string; proyectoId: string; tareaPadreId: string | null;
  estado: 'PENDIENTE' | 'EN_CURSO' | 'HECHA'; fechaLimite: Date | null;
  tareaPadre: { id: string; proyectoId: string; tareaPadreId: string | null } | null;
  subtareas: Array<{ id: string; proyectoId: string; tareaPadreId: string | null }>;
}
export interface LecturaEstimacion {
  proyectoId: string;
  espacioId: string;
  metricas: ResumenProgreso & { proyectoId: string; calculadoEn: Date;
    trabajoPendiente: number; ritmo: ReturnType<typeof calcularRitmoSemanal> };
  testigos: TestigoEstimacion[];
}
/** Solo lectura. Cifras originales RF22 y testigos internos, nunca públicos. */
export interface EstimacionIndisponiblePort {
  leer(proyectoId: string, usuarioId: string, espacioId: string): Promise<LecturaEstimacion | null>;
  verificarActual(proyectoId: string, usuarioId: string, lectura: LecturaEstimacion): Promise<boolean>;
}
