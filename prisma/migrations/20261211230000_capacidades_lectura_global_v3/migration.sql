-- Preparada, NO aplicada por esta entrega. No grants, credenciales ni tablas IA.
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
    'plataforma:sesion:renovar-inactividad',
    'plataforma:espacios:leer-integrantes-v3',
    'plataforma:proyectos:leer-tareas-v3',
    'plataforma:ia:leer-consumo-agregado-v3'
  )) NOT VALID;
ALTER TABLE public.capacidades_operador_mvp
  VALIDATE CONSTRAINT capacidades_operador_mvp_capacidad_check;
