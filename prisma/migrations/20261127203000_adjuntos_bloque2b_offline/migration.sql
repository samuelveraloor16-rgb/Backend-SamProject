-- OFFLINE ONLY, after 2A. No migration executed by this block.
CREATE INDEX "reservas_adjuntos_actorId_idx" ON reservas_adjuntos("actorId");
CREATE INDEX "reservas_adjuntos_tareaId_idx" ON reservas_adjuntos("tareaId");
-- Defense against an unadapted writer: reject rather than orphan private IO/debt.
-- No ledger lock here (a trigger runs after parent locks). Real writers must take
-- ledger -> projects -> tasks -> reservations/outbox BEFORE their DELETE.
CREATE FUNCTION exigir_captura_adjuntos() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS (
   SELECT 1 FROM reservas_adjuntos r
   WHERE r."liberadoEn" IS NULL AND
     ((TG_TABLE_NAME='tareas' AND r."tareaId"=OLD.id) OR
      (TG_TABLE_NAME='proyectos' AND r."tareaId" IN (SELECT id FROM tareas WHERE "proyectoId"=OLD.id)) OR
      (TG_TABLE_NAME='usuarios' AND r."actorId"=OLD.id) OR
      (TG_TABLE_NAME='espacios_de_trabajo' AND r."espacioId"=OLD.id) OR
       -- Shared trigger: other OLD row types have no reservaId. JSON extraction
       -- is safe regardless of OR evaluation order; legacy NULL never matches id.
       (TG_TABLE_NAME='adjuntos' AND r.id=to_jsonb(OLD)->>'reservaId'))
     AND (r.estado <> 'ELIMINACION_PENDIENTE' OR NOT EXISTS (
       SELECT 1 FROM ordenes_eliminar_adjuntos o WHERE o."reservaId"=r.id
       AND o.clave=r.clave AND o.generacion=r.generacion
       AND o."espacioId"=r."espacioId" AND o."tareaId"=r."tareaId"
     ))
 ) THEN RAISE EXCEPTION 'ADJUNTO_CAPTURA_REQUERIDA' USING ERRCODE='23514'; END IF;
 RETURN OLD;
END $$;
CREATE TRIGGER captura_adjuntos_tarea BEFORE DELETE ON tareas FOR EACH ROW EXECUTE FUNCTION exigir_captura_adjuntos();
CREATE TRIGGER captura_adjuntos_proyecto BEFORE DELETE ON proyectos FOR EACH ROW EXECUTE FUNCTION exigir_captura_adjuntos();
CREATE TRIGGER captura_adjuntos_usuario BEFORE DELETE ON usuarios FOR EACH ROW EXECUTE FUNCTION exigir_captura_adjuntos();
CREATE TRIGGER captura_adjuntos_espacio BEFORE DELETE ON espacios_de_trabajo FOR EACH ROW EXECUTE FUNCTION exigir_captura_adjuntos();
CREATE TRIGGER captura_adjuntos_metadata BEFORE DELETE ON adjuntos FOR EACH ROW EXECUTE FUNCTION exigir_captura_adjuntos();
-- Purely private integrity: each unique storage identity is immutable, and
-- generation/fence may only advance. Evidence cannot revive a tombstone.
CREATE FUNCTION proteger_intento_adjunto() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.clave<>OLD.clave OR NEW.id<>OLD.id OR NEW."espacioId"<>OLD."espacioId"
   OR NEW."tareaId"<>OLD."tareaId" OR NEW."actorId"<>OLD."actorId"
   OR NEW.generacion<OLD.generacion OR NEW.fence<OLD.fence
   OR (OLD.estado='ELIMINACION_PENDIENTE' AND NEW.estado<>OLD.estado)
   OR (OLD."liberadoEn" IS NOT NULL AND NEW IS DISTINCT FROM OLD)
 THEN RAISE EXCEPTION 'ADJUNTO_INVARIANTE' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER identidad_intento_adjunto BEFORE UPDATE ON reservas_adjuntos FOR EACH ROW EXECUTE FUNCTION proteger_intento_adjunto();
-- A marker is replaceable; debt/keys are not. No purge can recycle an object key.
CREATE FUNCTION impedir_borrado_reserva_adjunto() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'ADJUNTO_RESERVA_DURABLE' USING ERRCODE='23514'; END $$;
CREATE TRIGGER reserva_adjunto_durable BEFORE DELETE ON reservas_adjuntos FOR EACH ROW EXECUTE FUNCTION impedir_borrado_reserva_adjunto();
