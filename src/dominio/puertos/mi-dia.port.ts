/** Experimento móvil independiente de métricas/RF-15. No acepta scopes del cliente. */
export const MI_DIA = Symbol('MI_DIA');
export type GrupoMiDia = 'VENCIDAS' | 'HOY' | 'PROXIMAS';
export interface ConsultaMiDia {
  zona: string;
  grupo: GrupoMiDia;
  page: number;
  pageSize: number;
  /** Exclusivamente servidor para el asistente; validarMiDia no admite estos campos HTTP. */
  soloAsistente?: true;
  proyectos?: string[];
}
export interface ItemMiDia {
  id: string;
  titulo: string;
  prioridad: 'BAJA' | 'MEDIA' | 'ALTA' | 'URGENTE';
  estado: 'PENDIENTE' | 'EN_CURSO';
  fechaLimite: string | null;
  vencida: boolean;
  tareaPadreId: string | null;
  proyecto: { id: string; nombre: string };
  espacio: { id: string; nombre: string };
}
export interface PaginaMiDia {
  zona: string;
  corte: string;
  inicioHoy: string;
  inicioManana: string;
  grupo: GrupoMiDia;
  items: ItemMiDia[];
  meta: { page: number; pageSize: number; total: number; totalPaginas: number; sinFechaEnProximas: true };
}
export interface MiDiaPort {
  leer(usuarioId: string, consulta: ConsultaMiDia): Promise<PaginaMiDia>;
}
