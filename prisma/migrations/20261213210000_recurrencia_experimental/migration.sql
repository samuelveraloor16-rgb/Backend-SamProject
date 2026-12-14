-- Experimental, aditiva. Revisar y aplicar exclusivamente en QA; producción pendiente.
ALTER TABLE "tareas"
 ADD COLUMN "recurrenciaFrecuencia" TEXT NOT NULL DEFAULT 'NO_REPETIR',
 ADD COLUMN "recurrenciaZonaHoraria" TEXT,
 ADD COLUMN "recurrenciaDiaAncla" INTEGER,
 ADD COLUMN "recurrenciaHoraAncla" TEXT,
 ADD COLUMN "recurrenciaOrigenId" TEXT,
 ADD COLUMN "proximaTareaId" TEXT;
CREATE UNIQUE INDEX "tareas_recurrenciaOrigenId_key" ON "tareas"("recurrenciaOrigenId");
CREATE UNIQUE INDEX "tareas_proximaTareaId_key" ON "tareas"("proximaTareaId");
ALTER TABLE "tareas" ADD CONSTRAINT "tareas_recurrencia_regla_check" CHECK (
 ("recurrenciaFrecuencia" = 'NO_REPETIR' AND "recurrenciaZonaHoraria" IS NULL AND "recurrenciaDiaAncla" IS NULL AND "recurrenciaHoraAncla" IS NULL)
 OR ("recurrenciaFrecuencia" IN ('DIARIA','SEMANAL','MENSUAL') AND "tareaPadreId" IS NULL AND "fechaLimite" IS NOT NULL
 AND "recurrenciaZonaHoraria" IS NOT NULL AND "recurrenciaDiaAncla" IS NOT NULL AND "recurrenciaHoraAncla" IS NOT NULL AND "recurrenciaDiaAncla" BETWEEN 1 AND 31
 AND "recurrenciaHoraAncla" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]\.[0-9]{3}$')
);
