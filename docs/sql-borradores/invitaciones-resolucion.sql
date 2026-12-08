-- BORRADOR REVISABLE. NO APLICADO. Fuera del historial Prisma a propósito.
-- Baseline: Invitacion del schema actual ANTES de este cambio: aceptadaEn nullable,
-- sin resultado/resueltoPorUsuarioId/resueltaEn. No incluye ningún objeto G2.
-- Aplicación directa futura solo con autorización específica y target confirmado.
BEGIN;
CREATE TYPE "ResultadoInvitacion" AS ENUM ('PENDIENTE', 'ACEPTADA', 'RECHAZADA');
ALTER TABLE "invitaciones"
  ADD COLUMN "resultado" "ResultadoInvitacion" NOT NULL DEFAULT 'PENDIENTE',
  ADD COLUMN "resueltoPorUsuarioId" TEXT,
  ADD COLUMN "resueltaEn" TIMESTAMP(3);
ALTER TABLE "invitaciones" ADD CONSTRAINT "invitaciones_resueltoPorUsuarioId_fkey"
  FOREIGN KEY ("resueltoPorUsuarioId") REFERENCES "usuarios"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
COMMIT;
