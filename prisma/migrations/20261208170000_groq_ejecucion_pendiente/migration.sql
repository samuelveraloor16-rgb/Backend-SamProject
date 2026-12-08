-- Conservador para historia: no atribuye eventos a reservas anteriores.
ALTER TABLE "asistente_reservas_local"
  ADD COLUMN "ejecucionPendiente" boolean NOT NULL DEFAULT true,
  ADD COLUMN "noAdmitirAntes" timestamptz;
