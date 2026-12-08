export const CAPACIDADES_OPERACION_MVP = [
  'plataforma:resumen:leer',
  'plataforma:usuarios:leer-mascarado',
  'plataforma:espacios:leer-estructura',
  'plataforma:proyectos:leer-estructura',
  'plataforma:salud:leer',
  'plataforma:usuarios:leer-directorio-v2',
  'plataforma:espacios:leer-directorio-v2',
  'plataforma:proyectos:leer-metricas-v2',
  'plataforma:resumen:leer-indicadores-v2',
  'plataforma:salud:leer-v2',
  'plataforma:sesion:leer-identificador-v2',
  'plataforma:sesion:renovar-inactividad',
] as const;

export type CapacidadOperacionMvp = (typeof CAPACIDADES_OPERACION_MVP)[number];

export const ORIGEN_EXACTO_MVP = 'https://localhost:8443';

export interface ContextoSolicitudOperacion {
  readonly requestId: string;
  readonly origen: string | null;
  readonly ip: string;
  readonly userAgent: string;
}

export interface OperadorPublicoOperacion {
  readonly referencia: string;
  readonly capacidades: readonly CapacidadOperacionMvp[];
}

export interface SesionValidadaOperacion {
  readonly sesionId: string;
  readonly operador: OperadorPublicoOperacion;
  readonly csrfToken: string;
  readonly expiraEn: Date;
  readonly ultimaActividadEn: Date;
}
