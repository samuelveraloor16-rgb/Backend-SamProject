import type { EstadoTarea, PrioridadTarea } from './tarea.repository';

export interface ArgumentosListarTareas {
  proyectoId: string;
  estado?: EstadoTarea;
  responsableId?: string;
  prioridad?: PrioridadTarea;
  vencidas?: true;
  page: number;
  pageSize: number;
}

/** Solo la allowlist RF25, no el DTO REST/ORM. */
export interface TareaListadoAsistente {
  id: string;
  titulo: string;
  estado: EstadoTarea;
  prioridad: PrioridadTarea;
  fechaLimite: string | null;
  proyectoId: string;
  tareaPadreId: string | null;
  responsable: { id: string; nombre: string } | null;
  vencida: boolean;
}
export interface ListadoTareasAsistente {
  datos: TareaListadoAsistente[];
  meta: { pagina: number; tamanoPagina: number; total: number; totalPaginas: number };
}

/** Evidencia interna de TODA la población contada, no se publica al modelo. */
export interface ContextoTareaListado {
  id: string;
  proyectoId: string;
  tareaPadreId: string | null;
  tareaPadre: { id: string; proyectoId: string; tareaPadreId: string | null } | null;
}
export interface InstantaneaListadoAsistente {
  espacioId: string;
  listado: ListadoTareasAsistente;
  contextos: ContextoTareaListado[];
}
export interface ListarTareasAsistentePort {
  /** Autorización, count, página y relaciones en el mismo snapshot. Null = no visible. */
  leerPagina(args: ArgumentosListarTareas, usuarioId: string, espacioId: string): Promise<InstantaneaListadoAsistente | null>;
  /** Prisma raíz, fuera del snapshot. Solo deniega/libera; nunca recompone payload. */
  verificarRelacionesActuales(args: ArgumentosListarTareas, instantanea: InstantaneaListadoAsistente): Promise<boolean>;
}
