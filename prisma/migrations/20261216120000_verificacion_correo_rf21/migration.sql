-- RF21: evidencia explícita y tokens de verificación separados de RF03.
-- Migración exclusivamente expansiva: sin backfill ni inferencia de cuentas existentes.
CREATE TABLE "evidencias_correo" (
  "usuarioId" TEXT NOT NULL,
  "email" VARCHAR(320) NOT NULL,
  "verificadoEn" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "evidencias_correo_pkey" PRIMARY KEY ("usuarioId"),
  CONSTRAINT "evidencias_correo_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "tokens_verificacion_correo" (
  "usuarioId" TEXT NOT NULL,
  "tokenHash" VARCHAR(64) NOT NULL,
  "email" VARCHAR(320) NOT NULL,
  "expiraEn" TIMESTAMPTZ(3) NOT NULL,
  "creadoEn" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "tokens_verificacion_correo_pkey" PRIMARY KEY ("usuarioId"),
  CONSTRAINT "tokens_verificacion_correo_tokenHash_key" UNIQUE ("tokenHash"),
  CONSTRAINT "tokens_verificacion_correo_hash_check" CHECK ("tokenHash" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "tokens_verificacion_correo_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "tokens_verificacion_correo_expiraEn_idx" ON "tokens_verificacion_correo"("expiraEn");
