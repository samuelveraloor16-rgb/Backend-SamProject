/** Allowlist cerrada de G0 §2; no incluye permisos de workspace ni escritura. */
export const CAPACIDADES_OPERACION_GLOBAL = [
  'plataforma:resumen:leer',
  'plataforma:usuarios:leer-mascarado',
  'plataforma:espacios:leer-estructura',
  'plataforma:proyectos:leer-estructura',
  'plataforma:salud:leer',
] as const;
export type CapacidadOperacionGlobal = (typeof CAPACIDADES_OPERACION_GLOBAL)[number];
