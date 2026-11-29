-- OFFLINE ONLY. Review and real PostgreSQL tests required before deployment.
CREATE TABLE intenciones_put_adjuntos (
  "reservaId" TEXT PRIMARY KEY,
  clave TEXT NOT NULL UNIQUE,
  generacion BIGINT NOT NULL CHECK (generacion >= 0),
  fence BIGINT NOT NULL CHECK (fence >= 0),
  "digestEsperado" TEXT NOT NULL CHECK ("digestEsperado" ~ '^[a-f0-9]{64}$'),
  "bytesEsperados" BIGINT NOT NULL CHECK ("bytesEsperados" BETWEEN 1 AND 5242880),
  "nombreArchivo" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL CHECK ("mimeType" IN ('application/pdf','image/png','image/jpeg')),
  "versionObservada" TEXT,
  "versionVerificadaEn" TIMESTAMPTZ(3),
  CHECK (("versionObservada" IS NULL) = ("versionVerificadaEn" IS NULL)),
  CHECK ("versionObservada" IS NULL OR (length(trim("versionObservada")) > 0 AND "versionObservada" <> 'null'))
);
-- Intentionally no FK/cascade: identity and debt survive deletion of metadata/parents.
CREATE FUNCTION proteger_intencion_put_adjunto() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'ADJUNTO_PUT_DURABLE'; END IF;
  IF ROW(NEW."reservaId",NEW.clave,NEW.generacion,NEW.fence,NEW."digestEsperado",NEW."bytesEsperados",NEW."nombreArchivo",NEW."mimeType")
    IS DISTINCT FROM ROW(OLD."reservaId",OLD.clave,OLD.generacion,OLD.fence,OLD."digestEsperado",OLD."bytesEsperados",OLD."nombreArchivo",OLD."mimeType")
    OR (OLD."versionObservada" IS NOT NULL AND NEW."versionObservada" IS DISTINCT FROM OLD."versionObservada") THEN
    RAISE EXCEPTION 'ADJUNTO_PUT_INMUTABLE';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER proteger_intencion_put_adjunto BEFORE UPDATE OR DELETE ON intenciones_put_adjuntos
  FOR EACH ROW EXECUTE FUNCTION proteger_intencion_put_adjunto();
