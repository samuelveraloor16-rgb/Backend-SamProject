-- PROPUESTA ENSAYO LOCAL SINTETICO, NO APLICADA. No migracion oficial.
-- DELTA exclusivamente DESPUES de baseline11 + G2_4_operacion_global v2.
-- Dos modelos nuevos: siete globales previos + dos = NUEVE en esta composicion.
-- No IF NOT EXISTS/retry, DROP, seed, privilegios o configuracion del servidor.
BEGIN;
CREATE TYPE "DominioUsoAeadGlobal" AS ENUM ('PREAUTH', 'DESAFIO_MFA', 'SESION', 'TOTP');
CREATE TYPE "EstadoIntentoPgLocal" AS ENUM ('PREPARADA', 'CONFIRMADA', 'SELLADA', 'INCIERTA', 'FALLIDA_CONOCIDA');
CREATE TABLE "gate_ensayo_pg_local" (
  "id" INTEGER NOT NULL,
  "propietario" TEXT NOT NULL,
  "epoch" TEXT NOT NULL,
  "secuencia" INTEGER NOT NULL,
  "activaReferencia" TEXT,
  "creadoEn" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "gate_ensayo_pg_local_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "gate_pg_unica" CHECK ("id" = 1 AND "secuencia" >= 0),
  CONSTRAINT "gate_pg_owner" CHECK ("propietario" ~ '^[0-9a-f-]{36}$' AND "epoch" ~ '^[0-9a-f-]{36}$')
);
CREATE TABLE "intentos_ensayo_pg_local" (
  "id" TEXT NOT NULL,
  "gateId" INTEGER NOT NULL,
  "epoch" TEXT NOT NULL,
  "secuencia" INTEGER NOT NULL,
  "estado" "EstadoIntentoPgLocal" NOT NULL,
  "cierreDiario" BOOLEAN NOT NULL DEFAULT false,
  "correlacion" TEXT NOT NULL,
  "actorReferencia" TEXT,
  "ambitoReferencia" TEXT,
  "resultadoReferencia" TEXT,
  "auditoriaReferencia" TEXT,
  "preparadaEn" TIMESTAMPTZ(3) NOT NULL,
  "confirmadaEn" TIMESTAMPTZ(3),
  "selladaEn" TIMESTAMPTZ(3),
  "aeadRaizPosicion" INTEGER,
  "aeadDominio" "DominioUsoAeadGlobal",
  "aeadCantidad" INTEGER,
  "aeadDesde" INTEGER,
  "aeadHasta" INTEGER,
  CONSTRAINT "intentos_ensayo_pg_local_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "intento_pg_scope" CHECK ("gateId" = 1 AND "secuencia" > 0),
  CONSTRAINT "intento_pg_id" CHECK ("id" ~ '^[0-9a-f-]{36}$' AND "epoch" ~ '^[0-9a-f-]{36}$' AND "correlacion" ~ '^[0-9a-f-]{36}$'),
  CONSTRAINT "intento_pg_refs" CHECK (
    ("actorReferencia" IS NULL OR "actorReferencia" ~ '^[A-Za-z0-9_-]{1,128}$') AND
    ("ambitoReferencia" IS NULL OR "ambitoReferencia" ~ '^[A-Za-z0-9_-]{1,128}$') AND
    ("resultadoReferencia" IS NULL OR "resultadoReferencia" ~ '^[A-Za-z0-9_-]{1,128}$') AND
    ("auditoriaReferencia" IS NULL OR "auditoriaReferencia" ~ '^[A-Za-z0-9_-]{1,128}$')),
  CONSTRAINT "intento_pg_estado" CHECK (
    ("estado" = 'PREPARADA' AND "confirmadaEn" IS NULL AND "selladaEn" IS NULL AND "auditoriaReferencia" IS NULL AND "actorReferencia" IS NULL AND "resultadoReferencia" IS NULL AND "ambitoReferencia" IS NULL) OR
    ("estado" = 'CONFIRMADA' AND "confirmadaEn" IS NOT NULL AND "selladaEn" IS NULL AND "auditoriaReferencia" IS NOT NULL AND "actorReferencia" IS NOT NULL) OR
    ("estado" = 'SELLADA' AND "confirmadaEn" IS NOT NULL AND "selladaEn" IS NOT NULL AND "auditoriaReferencia" IS NOT NULL AND "actorReferencia" IS NOT NULL) OR
    ("estado" IN ('INCIERTA', 'FALLIDA_CONOCIDA'))),
  CONSTRAINT "intento_pg_tiempos" CHECK (("confirmadaEn" IS NULL OR "confirmadaEn" >= "preparadaEn") AND ("selladaEn" IS NULL OR "selladaEn" >= "confirmadaEn"))
);
CREATE UNIQUE INDEX "gate_ensayo_pg_local_propietario_key" ON "gate_ensayo_pg_local"("propietario");
CREATE UNIQUE INDEX "gate_ensayo_pg_local_epoch_key" ON "gate_ensayo_pg_local"("epoch");
CREATE UNIQUE INDEX "gate_ensayo_pg_local_activaReferencia_key" ON "gate_ensayo_pg_local"("activaReferencia");
CREATE UNIQUE INDEX "intentos_ensayo_pg_local_correlacion_key" ON "intentos_ensayo_pg_local"("correlacion");
CREATE UNIQUE INDEX "intentos_ensayo_pg_local_auditoriaReferencia_key" ON "intentos_ensayo_pg_local"("auditoriaReferencia");
CREATE UNIQUE INDEX "intentos_ensayo_pg_local_epoch_secuencia_key" ON "intentos_ensayo_pg_local"("epoch", "secuencia");
CREATE INDEX "intentos_ensayo_pg_local_estado_idx" ON "intentos_ensayo_pg_local"("estado");
ALTER TABLE "intentos_ensayo_pg_local" ADD CONSTRAINT "intentos_ensayo_pg_local_gateId_fkey" FOREIGN KEY ("gateId") REFERENCES "gate_ensayo_pg_local"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "gate_ensayo_pg_local" ADD CONSTRAINT "gate_ensayo_pg_local_activaReferencia_fkey" FOREIGN KEY ("activaReferencia") REFERENCES "intentos_ensayo_pg_local"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
-- audit/result son referencias logicas: sin FK destructiva ni dependencia de
-- retencion. El adaptador obtiene audit id del INSERT real en T2 y verifica en T3.
-- CHECK/PK/FK no bastan para imponer transiciones/append-only contra owner malicioso.
COMMIT;
