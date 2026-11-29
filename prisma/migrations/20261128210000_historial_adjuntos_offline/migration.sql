-- OFFLINE: evolución incremental §16.6. No backfill, RF22 ni retención.
BEGIN;
CREATE FUNCTION historial_adjunto_detalle_valido(a text, d jsonb, entidad_id text) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
SELECT COALESCE(CASE
 WHEN jsonb_typeof(d) IS DISTINCT FROM 'object' THEN false
 WHEN jsonb_typeof(d->'adjuntoId') IS DISTINCT FROM 'string' THEN false
 WHEN length(btrim(d->>'adjuntoId')) = 0 OR d->>'adjuntoId' IS DISTINCT FROM entidad_id THEN false
 WHEN a = 'ADJUNTO_ACEPTADO' THEN CASE
   WHEN d - ARRAY['adjuntoId','mimeType','bytes'] <> '{}'::jsonb
     OR jsonb_typeof(d->'mimeType') IS DISTINCT FROM 'string'
     OR jsonb_typeof(d->'bytes') IS DISTINCT FROM 'number' THEN false
   ELSE d->>'mimeType' IN ('application/pdf','image/png','image/jpeg')
     AND (d->>'bytes')::numeric BETWEEN 1 AND 5242880
     AND trunc((d->>'bytes')::numeric) = (d->>'bytes')::numeric END
 WHEN a IN ('ADJUNTO_LISTO','ADJUNTO_ELIMINACION_SOLICITADA','ADJUNTO_ELIMINADO_FISICAMENTE')
   THEN d - 'adjuntoId' = '{}'::jsonb
 ELSE false END, false)
$$;

-- Legacy autorizado conserva version NULL. Todo tipado falla cerrado ante UNKNOWN.
ALTER TABLE registro_de_cambios DROP CONSTRAINT historial_contexto_v1;
ALTER TABLE registro_de_cambios ADD CONSTRAINT historial_contexto_v1 CHECK (
 "versionHistorial" IS NULL OR COALESCE((
   "versionHistorial" = 1 AND "actorTipo" IN ('USUARIO','SISTEMA')
   AND ("actorTipo" <> 'SISTEMA' OR "usuarioId" IS NULL)
   AND "espacioId" IS NOT NULL AND "proyectoId" IS NOT NULL
   AND entidad IN ('PROYECTO','TAREA','ADJUNTO')
   AND accion IN ('CREADO','EDITADO','ESTADO_CAMBIADO','MOVIDO','ARCHIVADO','DESARCHIVADO','ELIMINADO',
     'ADJUNTO_ACEPTADO','ADJUNTO_LISTO','ADJUNTO_ELIMINACION_SOLICITADA','ADJUNTO_ELIMINADO_FISICAMENTE')
   AND (entidad <> 'TAREA' OR "tareaId" IS NOT NULL)
   AND (accion <> 'MOVIDO' OR ("proyectoOrigenId" IS NOT NULL AND "proyectoDestinoId" IS NOT NULL))
 ), false));

ALTER TABLE registro_de_cambios DROP CONSTRAINT historial_detalle_v1;
ALTER TABLE registro_de_cambios ADD CONSTRAINT historial_detalle_v1 CHECK (
 "versionHistorial" IS NULL OR COALESCE((
   (entidad IN ('PROYECTO','TAREA') AND historial_detalle_valido(accion, detalle))
   OR (entidad = 'ADJUNTO' AND historial_adjunto_detalle_valido(accion, detalle, "entidadId"))
 ), false));

ALTER TABLE registro_de_cambios DROP CONSTRAINT historial_entidad_contexto_v1;
ALTER TABLE registro_de_cambios ADD CONSTRAINT historial_entidad_contexto_v1 CHECK (
 "versionHistorial" IS NULL OR COALESCE((
   ((entidad = 'PROYECTO' AND "entidadId" = "proyectoId" AND "tareaId" IS NULL
       AND accion IN ('CREADO','EDITADO','ARCHIVADO','DESARCHIVADO','ELIMINADO'))
    OR (entidad = 'TAREA' AND "entidadId" = "tareaId"
       AND accion IN ('CREADO','EDITADO','ESTADO_CAMBIADO','MOVIDO','ELIMINADO'))
    OR (entidad = 'ADJUNTO'
       AND length(btrim("espacioId")) > 0 AND length(btrim("proyectoId")) > 0
       AND length(btrim("tareaId")) > 0 AND length(btrim("entidadId")) > 0
       AND "proyectoOrigenId" IS NULL AND "proyectoDestinoId" IS NULL
       AND accion IN ('ADJUNTO_ACEPTADO','ADJUNTO_LISTO','ADJUNTO_ELIMINACION_SOLICITADA','ADJUNTO_ELIMINADO_FISICAMENTE')
       AND historial_adjunto_detalle_valido(accion, detalle, "entidadId")))
   AND (accion <> 'MOVIDO' OR ("proyectoId" = "proyectoOrigenId"
     AND detalle->>'proyectoOrigenId' = "proyectoOrigenId" AND detalle->>'proyectoDestinoId' = "proyectoDestinoId"))
 ), false));
COMMIT;
