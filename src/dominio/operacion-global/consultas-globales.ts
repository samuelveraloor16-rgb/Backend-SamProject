/** Proyecciones de negocio G0. Nunca son entidades Prisma ni autoridad. */
export const DEFINICION_STOCK_GLOBAL = 'global-stock-v1' as const;
export interface TotalesStockGlobal {
  usuariosRegistrados: number;
  espaciosExistentes: number;
  espaciosPersonales: number;
  espaciosEquipo: number;
  proyectosActivos: number;
  proyectosArchivados: number;
  bandejasExistentes: number;
  bandejasActivas: number;
  bandejasArchivadas: number;
}
export interface UsuarioDirectorioGlobal {
  referencia: string;
  emailMascarado: string;
  totalEspacios: number;
}
export interface EspacioDirectorioGlobal {
  referencia: string;
  esPersonal: boolean;
  totalMiembros: number;
  totalProyectosOrdinarios: number;
  totalBandejas: number;
}
/** Exclusivamente interno; jamás serializar en respuesta o logs. */
export interface PosicionDirectorioGlobal { creadoEn: Date; id: string }
export interface CorteDirectorioGlobal {
  limite: number;
  corte: Date;
  despues: PosicionDirectorioGlobal | null;
  idExacto: string | null;
}
export interface PaginaInternaGlobal<T> {
  datos: readonly T[];
  siguiente: PosicionDirectorioGlobal | null;
}
export interface PaginaDirectorioGlobal<T> {
  datos: readonly T[];
  meta: {
    limite: number;
    siguienteCursor: string | null;
    asOf: string;
    definicionVersion: typeof DEFINICION_STOCK_GLOBAL;
  };
}
