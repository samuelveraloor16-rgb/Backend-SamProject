-- Fuente preparada para QA aislada. No aplicar en una base operativa sin autorización.
CREATE TABLE "cuotas_asistente_reservas" (
  "id" UUID PRIMARY KEY,
  "usuarioId" TEXT NOT NULL REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "diaUTC" DATE NOT NULL CHECK (isfinite("diaUTC")),
  "estado" TEXT NOT NULL CHECK ("estado" IN ('RESERVADA', 'CONFIRMADA', 'LIBERADA')),
  "creadaEn" TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  "venceEn" TIMESTAMPTZ NOT NULL,
  CHECK (isfinite("creadaEn") AND isfinite("venceEn") AND "venceEn" > "creadaEn")
);
CREATE INDEX "cuota_reservas_expiracion" ON "cuotas_asistente_reservas" ("usuarioId", "diaUTC", "estado", "venceEn");
