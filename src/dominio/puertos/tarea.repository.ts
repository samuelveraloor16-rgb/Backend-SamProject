// Puerto (Clean Architecture): tareas y subtareas. Los adaptadores concretos viven en infraestructura/.
import type { FrecuenciaRecurrencia, ReglaRecurrencia } from '../tareas/recurrencia';

export type EstadoTarea = 'PENDIENTE' | 'EN_CURSO' | 'HECHA';
export type PrioridadTarea = 'BAJA' | 'MEDIA' | 'ALTA' | 'URGENTE';

export interface TareaEntity {
  recurrencia?: ReglaRecurrencia;
  proximaTareaId?: string | null;
  id: string;
  titulo: string;
  descripcion: string | null;
  estado: EstadoTarea;
  prioridad: PrioridadTarea;
  fechaLimite: Date | null;
  fechaFinalizacion: Date | null;
  proyectoId: string;
  responsableId: string | null;
  tareaPadreId: string | null;
  creadoEn: Date;
  actualizadoEn: Date;
}

export interface EtiquetaRef {
  id: string;
  nombre: string;
  color: string | null;
}

export interface UsuarioRef {
  id: string;
  nombre: string;
  email: string;
}

/** Tarea con sus relaciones planas para serializar el objeto `Tarea` de la API. */
export interface TareaCompleta extends TareaEntity {
  responsable: UsuarioRef | null;
  etiquetas: EtiquetaRef[];
  totalSubtareas: number;
}

export type OrdenTareas = 'creadoEn' | 'fechaLimite' | 'prioridad';

export interface FiltrosTareas {
  estado?: EstadoTarea;
  prioridad?: PrioridadTarea;
  responsableId?: string;
  q?: string;
  vencidas?: boolean; // RF-15: fechaLimite pasada (inicio de hoy) y estado != HECHA
  orden: OrdenTareas;
}

export interface DatosCrearTarea {
  /** Procedencia HTTP: revalidar bajo lock si se activa recurrencia concurrentemente. */
  fechaLimiteOffsetExplicito?: boolean;
  recurrenciaFrecuencia?: FrecuenciaRecurrencia;
  zonaHoraria?: string;
  titulo: string;
  descripcion?: string | null;
  prioridad: PrioridadTarea;
  fechaLimite?: Date | null;
  responsableId?: string | null;
  proyectoId: string;
  tareaPadreId?: string | null;
  etiquetasIds: string[];
}

/** Actualización genérica: NO puede cambiar `estado` ni `fechaFinalizacion`.
 * Esas columnas solo se modifican por `cambiarEstado`, junto con su evento RF22. */
export interface DatosActualizarTarea {
  fechaLimiteOffsetExplicito?: boolean;
  recurrenciaFrecuencia?: FrecuenciaRecurrencia;
  zonaHoraria?: string;
  titulo?: string | null;
  descripcion?: string | null;
  prioridad?: PrioridadTarea;
  fechaLimite?: Date | null;
  responsableId?: string | null;
  etiquetasIds?: string[]; // reemplaza el conjunto completo
}

export interface TareaRepository {
  /** RF-18: tareas (NO subtareas) con fechaLimite dentro de la ventana, de proyectos NO archivados del espacio (la Bandeja de entrada se incluye). */
  listarCalendario(espacioId: string, rango: RangoCalendarioConsulta): Promise<TareaCompleta[]>;
  /** Aplica filtros en BD y devuelve TODAS las coincidencias sin ordenar (el servicio ordena y pagina). */
  listar(proyectoId: string, filtros: FiltrosTareas): Promise<TareaCompleta[]>;
  buscarPorId(id: string): Promise<TareaCompleta | null>;
  listarSubtareas(padreId: string): Promise<TareaCompleta[]>;
  crear(datos: DatosCrearTarea, usuarioId: string): Promise<TareaCompleta>;
  crearSubtareaAutorizada(datos: DatosCrearTarea, usuarioId: string): Promise<TareaCompleta>;
  actualizar(id: string, datos: DatosActualizarTarea, usuarioId: string): Promise<TareaCompleta>;
  /**
   * RF-14/RF-22: cambia el estado y, si hay transición real hacia/desde HECHA,
   * registra el evento en la misma transacción. Deriva el estado anterior con la
   * fila bloqueada, para que PATCH concurrentes no dupliquen ni inventen eventos.
   */
  cambiarEstado(id: string, estado: EstadoTarea, usuarioId: string): Promise<TareaCompleta>;
  /** Borra la tarea y sus subtareas (cascada). */
  eliminar(id: string, usuarioId: string): Promise<void>;
  /** Mueve la tarea y sus subtareas al proyecto destino (mismo espacio, validado en servicio). */
  moverConSubtareas(tareaId: string, destinoProyectoId: string, usuarioId: string): Promise<TareaCompleta>;
}

/** Ventana efectiva del calendario (RF-18). `null` = sin límite en ese extremo. */
export interface RangoCalendarioConsulta {
  desde: Date | null;
  hasta: Date | null;
}

export const TAREA_REPOSITORY = Symbol('TAREA_REPOSITORY');
