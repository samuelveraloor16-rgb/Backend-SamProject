-- ÚNICO cambio autorizado: ampliar CHECK; no concede ni revoca capacidades.
ALTER TABLE public.capacidades_operador_mvp
  DROP CONSTRAINT capacidades_operador_mvp_capacidad_check;
ALTER TABLE public.capacidades_operador_mvp
  ADD CONSTRAINT capacidades_operador_mvp_capacidad_check CHECK (capacidad IN (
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
    'plataforma:sesion:renovar-inactividad'
  )) NOT VALID;
ALTER TABLE public.capacidades_operador_mvp
  VALIDATE CONSTRAINT capacidades_operador_mvp_capacidad_check;
