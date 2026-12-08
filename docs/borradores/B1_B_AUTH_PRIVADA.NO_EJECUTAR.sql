-- PREPARACIÓN B1-b, NO EJECUTAR. Sin conexión/aplicación/provisión autorizada.
-- Solo destino NUEVO sintético futuro, sin filas: base G2_4 v2 + PG_LOCAL v1
-- ANTES de este delta. NO conversión de arrays ni migración de sesiones existentes.
-- Los nombres auth_lab_owner/app/verifier son candidatos LITERALES a aprobar;
-- no se crean roles ni se presume su existencia/custodia/seguridad.
BEGIN;
SET LOCAL TIME ZONE 'UTC';
-- Precondición ejecutable futura, no solo comentario: jamás descartar el array
-- de un destino con historia AUTH, ni inicializar su contabilidad por aproximación.
DO $$
DECLARE t text; ocupada boolean;
BEGIN
  FOREACH t IN ARRAY ARRAY['operadores_globales','concesiones_globales','factores_totp_globales',
    'sesiones_operacion_global','contextos_temporales_globales','limites_globales',
    'eventos_auditoria_operacion_global','gate_ensayo_pg_local','intentos_ensayo_pg_local'] LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I)', t) INTO ocupada;
    IF ocupada THEN RAISE EXCEPTION 'AUTH_B1_DESTINO_NO_VACIO'; END IF;
  END LOOP;
END;
$$;
ALTER TABLE "factores_totp_globales" DROP COLUMN "pasosConsumidos";
ALTER TABLE "factores_totp_globales" ADD COLUMN "ultimoPasoAceptado" INTEGER;
ALTER TABLE "factores_totp_globales" ADD CONSTRAINT "factor_marca_no_negativa"
  CHECK ("ultimoPasoAceptado" IS NULL OR "ultimoPasoAceptado" >= 0);
ALTER TABLE "sesiones_operacion_global" ADD COLUMN "versionVinculoCsrf" INTEGER NOT NULL;
ALTER TABLE "sesiones_operacion_global" ADD CONSTRAINT "sesion_vinculo_positivo" CHECK ("versionVinculoCsrf" > 0);
ALTER TABLE "contextos_temporales_globales"
  ADD COLUMN "versionVinculoCsrf" INTEGER NOT NULL,
  ADD COLUMN "csrfSobreCifrado" TEXT,
  ADD COLUMN "csrfFormatoVersion" TEXT,
  ADD COLUMN "csrfClaveReferencia" TEXT,
  ADD COLUMN "csrfClaveVersion" TEXT,
  ADD COLUMN "plazaIp" INTEGER,
  ADD COLUMN "unidadActiva" BOOLEAN NOT NULL;
CREATE UNIQUE INDEX "contextos_temporales_globales_contextoReferencia_key"
  ON "contextos_temporales_globales"("contextoReferencia");
ALTER TABLE "contextos_temporales_globales" ADD CONSTRAINT "contexto_vinculo_sg2" CHECK (
  "versionVinculoCsrf" > 0 AND "intentos" BETWEEN 0 AND 5 AND
  (("csrfSobreCifrado" IS NULL AND "csrfFormatoVersion" IS NULL AND "csrfClaveReferencia" IS NULL AND "csrfClaveVersion" IS NULL) OR
   ("csrfSobreCifrado" IS NOT NULL AND "csrfFormatoVersion" IS NOT NULL AND "csrfFormatoVersion" = 'sg2-a256gcm-csrf' AND "csrfClaveReferencia" IS NOT NULL AND "csrfClaveVersion" IS NOT NULL)) AND
  (NOT "unidadActiva" OR ("clase" = 'PREAUTH' AND "plazaIp" IS NOT NULL)) AND
  ("clase" <> 'DESAFIO_MFA' OR ("contextoReferencia" IS NOT NULL AND "plazaIp" IS NOT NULL)));

-- DominioUsoAeadGlobal pertenece al candidato PG_LOCAL precedente.
CREATE TABLE "raices_aead_globales" (
  "posicion" INTEGER NOT NULL,
  "claveReferencia" TEXT NOT NULL,
  "claveVersion" TEXT NOT NULL,
  "retiradaEn" TIMESTAMPTZ(3),
  CONSTRAINT "raices_aead_globales_pkey" PRIMARY KEY ("posicion"),
  CONSTRAINT "raiz_ocho_posiciones" CHECK ("posicion" BETWEEN 1 AND 8),
  CONSTRAINT "raiz_referencias_servidor" CHECK ("claveReferencia" ~ '^[A-Za-z0-9_-]{1,128}$' AND "claveVersion" ~ '^[A-Za-z0-9_-]{1,128}$')
);
CREATE UNIQUE INDEX "raices_aead_globales_claveReferencia_claveVersion_key" ON "raices_aead_globales"("claveReferencia", "claveVersion");
CREATE TABLE "usos_aead_globales" (
  "raizPosicion" INTEGER NOT NULL,
  "dominio" "DominioUsoAeadGlobal" NOT NULL,
  "usados" INTEGER NOT NULL,
  "version" INTEGER NOT NULL,
  CONSTRAINT "usos_aead_globales_pkey" PRIMARY KEY ("raizPosicion", "dominio"),
  CONSTRAINT "uso_cota" CHECK ("usados" BETWEEN 0 AND 65536 AND "version" > 0),
  CONSTRAINT "usos_aead_globales_raizPosicion_fkey" FOREIGN KEY ("raizPosicion") REFERENCES "raices_aead_globales"("posicion") ON DELETE RESTRICT ON UPDATE RESTRICT
);
-- Columnas de reserva AEAD ya declaradas por PG_LOCAL; aqui solo restricciones.
ALTER TABLE "intentos_ensayo_pg_local" ADD CONSTRAINT "intento_reserva_aead" CHECK (
  ("aeadRaizPosicion" IS NULL AND "aeadDominio" IS NULL AND "aeadCantidad" IS NULL AND "aeadDesde" IS NULL AND "aeadHasta" IS NULL) OR
  ("aeadRaizPosicion" IS NOT NULL AND "aeadRaizPosicion" BETWEEN 1 AND 8 AND "aeadDominio" IS NOT NULL AND
   "aeadCantidad" IS NOT NULL AND "aeadCantidad" BETWEEN 1 AND 65536 AND "aeadDesde" IS NOT NULL AND "aeadDesde" >= 0 AND
   "aeadHasta" IS NOT NULL AND "aeadHasta" = "aeadDesde" + "aeadCantidad" AND "aeadHasta" <= 65536));

CREATE TABLE "admision_auth_global" (
  "id" INTEGER NOT NULL,
  "version" INTEGER NOT NULL,
  "observadoEn" TIMESTAMPTZ(3) NOT NULL,
  "solicitudesEn" TIMESTAMPTZ(3)[],
  "emisionesEn" TIMESTAMPTZ(3)[],
  CONSTRAINT "admision_auth_global_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "admision_singleton" CHECK ("id" = 1 AND "version" > 0),
  CONSTRAINT "admision_arrays_acotados" CHECK ("solicitudesEn" IS NOT NULL AND "emisionesEn" IS NOT NULL AND cardinality("solicitudesEn") <= 120 AND cardinality("emisionesEn") <= 60)
);
CREATE TABLE "plazas_ip_auth_global" (
  "posicion" INTEGER NOT NULL,
  "version" INTEGER NOT NULL,
  "aliasResumenes" TEXT[],
  "observadoEn" TIMESTAMPTZ(3) NOT NULL,
  "solicitudesEn" TIMESTAMPTZ(3)[],
  "emisionesEn" TIMESTAMPTZ(3)[],
  "retenidaHasta" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "plazas_ip_auth_global_pkey" PRIMARY KEY ("posicion"),
  CONSTRAINT "plaza_pool_300" CHECK ("posicion" BETWEEN 1 AND 300 AND "version" > 0),
  CONSTRAINT "plaza_arrays_acotados" CHECK ("aliasResumenes" IS NOT NULL AND cardinality("aliasResumenes") BETWEEN 1 AND 8 AND
    "solicitudesEn" IS NOT NULL AND cardinality("solicitudesEn") <= 30 AND "emisionesEn" IS NOT NULL AND cardinality("emisionesEn") <= 10)
);

-- Defensa suplementaria del borrador, NO evidencia runtime ni autoridad contra owner.
-- Sin reset/mapeo MAX(array); versiones antiguas permanecen como tombstones.
CREATE FUNCTION "auth_b1_marca_monotona"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."operadorReferencia" IS DISTINCT FROM OLD."operadorReferencia" OR NEW."version" IS DISTINCT FROM OLD."version" OR
     (OLD."ultimoPasoAceptado" IS NOT NULL AND (NEW."ultimoPasoAceptado" IS NULL OR NEW."ultimoPasoAceptado" < OLD."ultimoPasoAceptado")) OR
     (OLD."revocadoEn" IS NOT NULL AND NEW."revocadoEn" IS DISTINCT FROM OLD."revocadoEn") THEN
    RAISE EXCEPTION 'AUTH_B1_INVARIANTE';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "auth_b1_marca_monotona" BEFORE UPDATE ON "factores_totp_globales"
  FOR EACH ROW EXECUTE FUNCTION "auth_b1_marca_monotona"();
CREATE FUNCTION "auth_b1_uso_monotono"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."raizPosicion" IS DISTINCT FROM OLD."raizPosicion" OR NEW."dominio" IS DISTINCT FROM OLD."dominio" OR
     NEW."usados" < OLD."usados" OR NEW."version" <= OLD."version" THEN RAISE EXCEPTION 'AUTH_B1_INVARIANTE'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "auth_b1_uso_monotono" BEFORE UPDATE ON "usos_aead_globales"
  FOR EACH ROW EXECUTE FUNCTION "auth_b1_uso_monotono"();

-- Privilegios candidatos LITERALES. No CREATE ROLE, SET ROLE ni secretos.
-- No permisos directos de purga/truncate/reset/takeover/reseed. El mantenimiento
-- posterior solo cruza el repositorio con autoridad independiente verificada.
REVOKE ALL ON "raices_aead_globales", "usos_aead_globales", "admision_auth_global", "plazas_ip_auth_global" FROM PUBLIC;
REVOKE ALL ON "eventos_auditoria_operacion_global", "factores_totp_globales", "intentos_ensayo_pg_local", "gate_ensayo_pg_local" FROM "auth_lab_app";
GRANT SELECT ON "raices_aead_globales" TO "auth_lab_app";
GRANT SELECT, UPDATE ON "usos_aead_globales", "admision_auth_global" TO "auth_lab_app";
GRANT SELECT, INSERT, UPDATE ON "plazas_ip_auth_global", "gate_ensayo_pg_local", "intentos_ensayo_pg_local" TO "auth_lab_app";
GRANT SELECT, UPDATE ON "factores_totp_globales" TO "auth_lab_app";
GRANT SELECT, INSERT ON "eventos_auditoria_operacion_global" TO "auth_lab_app";
GRANT SELECT ON "raices_aead_globales", "usos_aead_globales", "admision_auth_global", "plazas_ip_auth_global",
  "eventos_auditoria_operacion_global", "factores_totp_globales", "intentos_ensayo_pg_local", "gate_ensayo_pg_local" TO "auth_lab_verifier";
REVOKE ALL ON FUNCTION "auth_b1_marca_monotona"(), "auth_b1_uso_monotono"() FROM PUBLIC;
-- Continuación autorizada A-E, MISMO delta privado. NO APLICADO.
ALTER TYPE "OperacionAuditoriaGlobal" ADD VALUE 'MANTENIMIENTO_CLI';
ALTER TABLE "admision_auth_global" ADD COLUMN "operadores" TEXT[];
ALTER TABLE "admision_auth_global" ADD CONSTRAINT "admision_operadores_finitos" CHECK (
  "operadores" IS NOT NULL AND cardinality("operadores") <= 32 AND array_position("operadores", NULL) IS NULL);
ALTER TABLE "admision_auth_global" ADD CONSTRAINT "admision_sin_nulos" CHECK (
  array_position("solicitudesEn", NULL) IS NULL AND array_position("emisionesEn", NULL) IS NULL);
ALTER TABLE "plazas_ip_auth_global" ADD CONSTRAINT "plaza_sin_nulos" CHECK (
  array_position("aliasResumenes", NULL) IS NULL AND array_position("solicitudesEn", NULL) IS NULL AND array_position("emisionesEn", NULL) IS NULL);
ALTER TABLE "limites_globales" ADD CONSTRAINT "limite_fallos_acotado" CHECK (
  "ocurrenciasEn" IS NOT NULL AND cardinality("ocurrenciasEn") <= 5 AND array_position("ocurrenciasEn", NULL) IS NULL);
ALTER TABLE "plazas_ip_auth_global" ADD COLUMN "enVuelo" INTEGER NOT NULL;
ALTER TABLE "plazas_ip_auth_global" ADD CONSTRAINT "plaza_vuelos" CHECK ("enVuelo" BETWEEN 0 AND 120);
ALTER TABLE "contextos_temporales_globales" ADD COLUMN "reservaSolicitud" TEXT;
ALTER TABLE "limites_globales" ADD COLUMN "observadoEn" TIMESTAMPTZ(3) NOT NULL;
-- cierreDiario BOOLEAN NOT NULL DEFAULT false pertenece a PG_LOCAL.
CREATE TYPE "TipoIntervaloAuthGlobal" AS ENUM ('COBERTURA', 'AGREGADO', 'ROLLOVER');
CREATE TABLE "intervalos_auditoria_auth_global" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "instanciaReferencia" TEXT NOT NULL,
  "politicaReferencia" TEXT NOT NULL,
  "tipo" "TipoIntervaloAuthGlobal" NOT NULL,
  "inicioEn" TIMESTAMPTZ(3) NOT NULL,
  "finEn" TIMESTAMPTZ(3),
  "intencionReferencia" TEXT NOT NULL,
  "transporteOrigen" VARCHAR(20) NOT NULL,
  "entrada" VARCHAR(20) NOT NULL,
  "contextoCsrf" VARCHAR(20) NOT NULL,
  "cuota" VARCHAR(20) NOT NULL,
  "capacidadAdmision" VARCHAR(20) NOT NULL,
  "dependenciaNoVerificable" VARCHAR(20) NOT NULL,
  CONSTRAINT "intervalo_fin" CHECK (("tipo" = 'ROLLOVER' AND ("finEn" IS NULL OR "finEn" >= "inicioEn")) OR
    ("tipo" = 'COBERTURA' AND "finEn" IS NOT NULL AND "finEn" = "inicioEn" + interval '60 seconds') OR
    ("tipo" = 'AGREGADO' AND "finEn" IS NOT NULL AND "finEn" >= "inicioEn" AND "finEn" <= "inicioEn" + interval '60 seconds')),
  CONSTRAINT "intervalo_uint64" CHECK (
    "transporteOrigen" ~ '^(0|[1-9][0-9]{0,19})$' AND "transporteOrigen"::numeric <= 18446744073709551615 AND
    "entrada" ~ '^(0|[1-9][0-9]{0,19})$' AND "entrada"::numeric <= 18446744073709551615 AND
    "contextoCsrf" ~ '^(0|[1-9][0-9]{0,19})$' AND "contextoCsrf"::numeric <= 18446744073709551615 AND
    "cuota" ~ '^(0|[1-9][0-9]{0,19})$' AND "cuota"::numeric <= 18446744073709551615 AND
    "capacidadAdmision" ~ '^(0|[1-9][0-9]{0,19})$' AND "capacidadAdmision"::numeric <= 18446744073709551615 AND
    "dependenciaNoVerificable" ~ '^(0|[1-9][0-9]{0,19})$' AND "dependenciaNoVerificable"::numeric <= 18446744073709551615)
);
CREATE UNIQUE INDEX "intervalo_instancia_tipo_inicio_key"
  ON "intervalos_auditoria_auth_global"("instanciaReferencia", "tipo", "inicioEn");
ALTER TABLE "intervalos_auditoria_auth_global" ADD CONSTRAINT "intervalo_intencion_fkey"
  FOREIGN KEY ("intencionReferencia") REFERENCES "intentos_ensayo_pg_local"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE FUNCTION "auth_b1_intervalo_inmutable"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.tipo<>'ROLLOVER' OR OLD."finEn" IS NOT NULL OR
    (to_jsonb(NEW)-'finEn') IS DISTINCT FROM (to_jsonb(OLD)-'finEn') OR NEW."finEn" IS NULL THEN
    RAISE EXCEPTION 'AUTH_B1_INTERVALO_INMUTABLE'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "auth_b1_intervalo_inmutable" BEFORE UPDATE ON "intervalos_auditoria_auth_global"
  FOR EACH ROW EXECUTE FUNCTION "auth_b1_intervalo_inmutable"();
CREATE TABLE "presupuesto_auth_global" (
  "id" INTEGER NOT NULL PRIMARY KEY CHECK ("id" = 1),
  "version" INTEGER NOT NULL CHECK ("version" > 0),
  "filas" INTEGER NOT NULL CHECK ("filas" BETWEEN 1 AND 100000),
  "bytes" BIGINT NOT NULL CHECK ("bytes" BETWEEN 0 AND 268435456)
);
-- Forma canónica PG_JSONB_TEXT_UTF8_V1: to_jsonb(fila)::text, UTC, todos los
-- campos presentes, orden/espacios del formato jsonb textual de PG aprobado.
-- Se cuentan TAMBIÉN contador propio, slots, intenciones y contadores AEAD.
-- NO WAL/índices/disco. Estos triggers deben existir ANTES de cualquier fixture.
-- No se inicializa un ledger de una BD con datos: solo destino AUTH vacío nuevo.
INSERT INTO "presupuesto_auth_global" VALUES (1, 1, 1, 0);
DO $$
DECLARE n bigint; previo bigint;
BEGIN
  FOR i IN 1..32 LOOP
    SELECT octet_length(to_jsonb(p)::text) INTO n FROM public.presupuesto_auth_global p WHERE id=1;
    SELECT bytes INTO previo FROM public.presupuesto_auth_global WHERE id=1;
    EXIT WHEN n = previo;
    UPDATE public.presupuesto_auth_global SET bytes=n WHERE id=1;
  END LOOP;
  IF n <> previo THEN RAISE EXCEPTION 'AUTH_B1_CANONICO_NO_CONVERGE'; END IF;
END;
$$;

CREATE FUNCTION "auth_b1_contabilizar"() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public SET timezone = 'UTC' AS $$
DECLARE b public.presupuesto_auth_global%ROWTYPE; candidato public.presupuesto_auth_global%ROWTYPE;
  anterior bigint := 0; siguiente bigint := 0; base bigint; calculado bigint;
  delta integer := 0; cierre boolean := false; j jsonb;
BEGIN
  IF TG_OP <> 'INSERT' THEN anterior := octet_length(to_jsonb(OLD)::text); END IF;
  IF TG_OP <> 'DELETE' THEN siguiente := octet_length(to_jsonb(NEW)::text); j := to_jsonb(NEW); END IF;
  IF TG_OP = 'INSERT' THEN delta := 1; ELSIF TG_OP = 'DELETE' THEN delta := -1; END IF;
  IF TG_TABLE_NAME IN ('eventos_auditoria_operacion_global','intervalos_auditoria_auth_global') AND siguiente > 2048 THEN
    RAISE EXCEPTION 'AUTH_B1_REGISTRO_2048'; END IF;
  cierre := TG_OP = 'DELETE' OR TG_TABLE_NAME = 'gate_ensayo_pg_local' OR
    (TG_TABLE_NAME = 'intentos_ensayo_pg_local' AND (TG_OP = 'UPDATE' OR j->>'cierreDiario' = 'true')) OR
    (TG_TABLE_NAME = 'intervalos_auditoria_auth_global' AND (TG_OP = 'UPDATE' OR j->>'tipo' = 'AGREGADO' OR EXISTS (
      SELECT 1 FROM public.intentos_ensayo_pg_local i WHERE i.id=j->>'intencionReferencia' AND i."cierreDiario"))) OR
    (TG_TABLE_NAME = 'eventos_auditoria_operacion_global' AND j->>'operacion' = 'MANTENIMIENTO_CLI');
  SELECT * INTO b FROM public.presupuesto_auth_global WHERE id=1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'AUTH_B1_PRESUPUESTO_AUSENTE'; END IF;
  candidato := b; candidato.version := b.version + 1; candidato.filas := b.filas + delta;
  base := b.bytes + siguiente - anterior - octet_length(to_jsonb(b)::text);
  FOR i IN 1..32 LOOP
    calculado := base + octet_length(to_jsonb(candidato)::text);
    EXIT WHEN calculado = candidato.bytes;
    candidato.bytes := calculado;
  END LOOP;
  IF calculado <> candidato.bytes THEN RAISE EXCEPTION 'AUTH_B1_CANONICO_NO_CONVERGE'; END IF;
  IF candidato.filas > 100000 - CASE WHEN cierre THEN 0 ELSE 16 END OR
     candidato.bytes > 268435456 - CASE WHEN cierre THEN 0 ELSE 65536 END OR candidato.filas < 1 OR candidato.bytes < 0 THEN
    RAISE EXCEPTION 'AUTH_B1_PRESUPUESTO_SIN_MARGEN'; END IF;
  UPDATE public.presupuesto_auth_global SET version=candidato.version, filas=candidato.filas, bytes=candidato.bytes
    WHERE id=1 AND version=b.version;
  IF NOT FOUND THEN RAISE EXCEPTION 'AUTH_B1_CAS_PRESUPUESTO'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END;
$$;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['operadores_globales','concesiones_globales','factores_totp_globales',
    'sesiones_operacion_global','contextos_temporales_globales','limites_globales','eventos_auditoria_operacion_global',
    'raices_aead_globales','usos_aead_globales','admision_auth_global','plazas_ip_auth_global',
    'gate_ensayo_pg_local','intentos_ensayo_pg_local','intervalos_auditoria_auth_global'] LOOP
    EXECUTE format('CREATE TRIGGER auth_b1_presupuesto BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.auth_b1_contabilizar()', t);
  END LOOP;
END;
$$;
CREATE FUNCTION "auth_b1_presupuesto_verificar"() RETURNS TABLE(verificable boolean, margen boolean)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT version > 0 AND filas BETWEEN 1 AND 100000 AND bytes BETWEEN 0 AND 268435456,
     filas <= 99984 AND bytes <= 268369920 FROM public.presupuesto_auth_global WHERE id=1;
$$;

-- Solo llamado por repositorio bajo acto independiente verificado, en su T2.
-- NO ejecución hoy. No borra gate, raíces, marcas/factores ni incertidumbre.
CREATE FUNCTION "auth_b1_purgar_autorizado"(acto text, intencion text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public SET timezone = 'UTC' AS $$
DECLARE t timestamptz := clock_timestamp(); total integer := 0; n integer;
BEGIN
  IF acto IS NULL OR intencion IS NULL OR acto !~ '^[A-Za-z0-9_-]{1,128}$' OR NOT EXISTS (
    SELECT 1 FROM public.gate_ensayo_pg_local g JOIN public.intentos_ensayo_pg_local i ON i.id=g."activaReferencia"
    WHERE g.id=1 AND i.id=intencion AND i.estado='PREPARADA') THEN RAISE EXCEPTION 'AUTH_B1_ACTO_INVALIDO'; END IF;
  -- Padre consumido no se libera mientras haya hijo vivo con TTL propio.
  UPDATE public.contextos_temporales_globales p SET "unidadActiva"=false,
    "consumidoEn"=COALESCE(p."consumidoEn",t), "identificadorResumen"=NULL,"identificadorEsquemaVersion"=NULL,
    "csrfResumen"=NULL,"csrfEsquemaVersion"=NULL,"csrfSobreCifrado"=NULL,"csrfFormatoVersion"=NULL,"csrfClaveReferencia"=NULL,"csrfClaveVersion"=NULL
    WHERE p.clase='PREAUTH' AND p."unidadActiva" AND p."expiraEn"<=t AND NOT EXISTS (
      SELECT 1 FROM public.contextos_temporales_globales h WHERE h."contextoReferencia"=p."referenciaInterna"
        AND h.clase='DESAFIO_MFA' AND h."consumidoEn" IS NULL AND h.intentos<5 AND h."expiraEn">t);
  UPDATE public.contextos_temporales_globales SET "consumidoEn"=COALESCE("consumidoEn",t),
    "csrfResumen"=NULL,"csrfEsquemaVersion"=NULL,"csrfSobreCifrado"=NULL,"csrfFormatoVersion"=NULL,"csrfClaveReferencia"=NULL,"csrfClaveVersion"=NULL,
    "identificadorResumen"=NULL,"identificadorEsquemaVersion"=NULL,"navegadorResumen"=NULL,"navegadorEsquemaVersion"=NULL
    WHERE clase='DESAFIO_MFA' AND "expiraEn"<=t;
  DELETE FROM public.plazas_ip_auth_global p WHERE p."enVuelo"=0 AND p."retenidaHasta"<=t
    AND NOT EXISTS (SELECT 1 FROM unnest(p."solicitudesEn" || p."emisionesEn") x WHERE x>t-interval '15 minutes')
    AND NOT EXISTS (SELECT 1 FROM public.limites_globales l, unnest(p."aliasResumenes") a
      WHERE l.clase='ORIGEN_RED' AND a::jsonb=jsonb_build_array(l."sujetoEsquemaVersion",l."sujetoResumen")
        AND EXISTS (SELECT 1 FROM unnest(l."ocurrenciasEn") x WHERE x>t-interval '15 minutes'))
    AND NOT EXISTS (SELECT 1 FROM public.contextos_temporales_globales c WHERE c."plazaIp"=p.posicion AND c."unidadActiva");
  GET DIAGNOSTICS n=ROW_COUNT; total:=total+n;
  -- Residuos no utilizables,7d; jamás elimina el padre de un hijo vivo.
  DELETE FROM public.contextos_temporales_globales c WHERE NOT c."unidadActiva" AND c."expiraEn"<=t-interval '7 days'
    AND NOT EXISTS (SELECT 1 FROM public.contextos_temporales_globales h WHERE h."contextoReferencia"=c."referenciaInterna" AND h."expiraEn">t);
  GET DIAGNOSTICS n=ROW_COUNT; total:=total+n;
  DELETE FROM public.sesiones_operacion_global WHERE "expiraAbsolutaEn"<=t-interval '7 days';
  GET DIAGNOSTICS n=ROW_COUNT; total:=total+n;
  DELETE FROM public.limites_globales WHERE "observadoEn"<=t-interval '7 days'
    AND NOT EXISTS (SELECT 1 FROM unnest("ocurrenciasEn") x WHERE x>t-interval '15 minutes');
  GET DIAGNOSTICS n=ROW_COUNT; total:=total+n;
  DELETE FROM public.eventos_auditoria_operacion_global WHERE "ocurridoEn"<=t-interval '90 days';
  GET DIAGNOSTICS n=ROW_COUNT; total:=total+n;
  DELETE FROM public.intervalos_auditoria_auth_global WHERE "finEn" IS NOT NULL AND "finEn"<=t-interval '90 days'
    AND NOT EXISTS (SELECT 1 FROM public.intentos_ensayo_pg_local i WHERE i.id="intencionReferencia" AND i.estado<>'SELLADA');
  GET DIAGNOSTICS n=ROW_COUNT; total:=total+n;
  DELETE FROM public.intentos_ensayo_pg_local WHERE estado='SELLADA' AND "selladaEn"<=t-interval '90 days'
    AND NOT EXISTS (SELECT 1 FROM public.intervalos_auditoria_auth_global a WHERE a."intencionReferencia"=intentos_ensayo_pg_local.id)
    AND NOT EXISTS (SELECT 1 FROM public.gate_ensayo_pg_local g WHERE g."activaReferencia"=intentos_ensayo_pg_local.id);
  GET DIAGNOSTICS n=ROW_COUNT; total:=total+n;
  RETURN total;
END;
$$;
REVOKE ALL ON "presupuesto_auth_global", "intervalos_auditoria_auth_global" FROM PUBLIC, "auth_lab_app";
GRANT SELECT,INSERT ON "intervalos_auditoria_auth_global" TO "auth_lab_app";
GRANT UPDATE ("finEn") ON "intervalos_auditoria_auth_global" TO "auth_lab_app";
GRANT SELECT ON "presupuesto_auth_global", "intervalos_auditoria_auth_global" TO "auth_lab_verifier";
REVOKE ALL ON FUNCTION "auth_b1_contabilizar"(), "auth_b1_presupuesto_verificar"(), "auth_b1_purgar_autorizado"(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "auth_b1_presupuesto_verificar"(), "auth_b1_purgar_autorizado"(text,text) TO "auth_lab_app";
-- Funciones SECURITY DEFINER con dueño privado dedicado NO LOGIN, no DB owner.
-- Ningún fallback owner/app elevado. Designación/provisión futura independiente.
ALTER FUNCTION "auth_b1_contabilizar"() OWNER TO "auth_lab_owner";
ALTER FUNCTION "auth_b1_presupuesto_verificar"() OWNER TO "auth_lab_owner";
ALTER FUNCTION "auth_b1_purgar_autorizado"(text,text) OWNER TO "auth_lab_owner";
REVOKE ALL ON FUNCTION "auth_b1_intervalo_inmutable"() FROM PUBLIC;
GRANT SELECT,UPDATE ON "presupuesto_auth_global" TO "auth_lab_owner";
GRANT SELECT,UPDATE,DELETE ON "contextos_temporales_globales", "sesiones_operacion_global", "plazas_ip_auth_global",
  "limites_globales", "eventos_auditoria_operacion_global", "intervalos_auditoria_auth_global", "intentos_ensayo_pg_local" TO "auth_lab_owner";
GRANT SELECT ON "gate_ensayo_pg_local" TO "auth_lab_owner";
COMMIT;
