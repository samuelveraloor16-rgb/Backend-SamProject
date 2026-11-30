import type { ContextoTareaListado, ListadoTareasAsistente, TareaListadoAsistente } from './listar-tareas-asistente.port';

export type TipoVentanaVencimientos = 'HOY' | 'ESTA_SEMANA' | 'PROXIMOS_14_DIAS';
export interface ArgumentosProximosVencimientos {
  proyectoId: string;
  ventana: TipoVentanaVencimientos;
  page: number;
  pageSize: number;
}
export interface ProximosVencimientosAsistente {
  datos: Array<Omit<TareaListadoAsistente, 'estado' | 'fechaLimite'> & {
    estado: 'PENDIENTE' | 'EN_CURSO'; fechaLimite: string;
  }>;
  meta: ListadoTareasAsistente['meta'];
  ventana: { tipo: TipoVentanaVencimientos; zonaHoraria: 'UTC'; desde: string; hastaExclusivo: string };
  calculadoEn: string;
}
export interface InstantaneaProximosVencimientos {
  espacioId: string;
  listado: ProximosVencimientosAsistente;
  contextos: ContextoTareaListado[];
}
export interface ProximosVencimientosAsistentePort {
  leerPagina(args: ArgumentosProximosVencimientos, usuarioId: string, espacioId: string): Promise<InstantaneaProximosVencimientos | null>;
  verificarRelacionesActuales(args: ArgumentosProximosVencimientos, instantanea: InstantaneaProximosVencimientos): Promise<boolean>;
}
