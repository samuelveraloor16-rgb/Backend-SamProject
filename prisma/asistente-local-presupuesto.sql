-- Aplicación focal explícita; NO migrate deploy. Transacción/identidad verificadas por harness.
CREATE TABLE IF NOT EXISTS "asistente_tokens_dia_local" (
  "ambito" text NOT NULL CHECK ("ambito" IN ('USUARIO','GLOBAL')),
  "clave" text NOT NULL,
  "diaUTC" date NOT NULL,
  "tokens" bigint NOT NULL CHECK ("tokens" >= 0),
  PRIMARY KEY ("ambito", "clave", "diaUTC")
);
CREATE TABLE IF NOT EXISTS "asistente_reservas_local" (
  "id" uuid PRIMARY KEY,
  "usuarioId" text NOT NULL,
  "diaUTC" date NOT NULL,
  "tokens" bigint NOT NULL CHECK ("tokens" > 0),
  "estado" text NOT NULL CHECK ("estado" IN ('RESERVADA','FINALIZADA','INCIERTA','CANCELADA')),
  "inputReal" bigint,
  "outputReal" bigint,
  "creadaEn" timestamptz NOT NULL DEFAULT clock_timestamp()
);
-- Deliberadamente sin FK/cuentas nuevas. Identidad siempre revalidada por guards/admisión17C.
