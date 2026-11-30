-- Preparada OFFLINE. No aplicada. No altera métricas ni tablas del módulo15.
CREATE TABLE "cuotas_asistente_diarias" (
    "usuarioId" TEXT NOT NULL,
    "diaUTC" DATE NOT NULL,
    "consumidas" INTEGER NOT NULL,
    CONSTRAINT "cuotas_asistente_diarias_pkey" PRIMARY KEY ("usuarioId", "diaUTC"),
    CONSTRAINT "cuota_asistente_consumidas_check" CHECK ("consumidas" BETWEEN 1 AND 20),
    CONSTRAINT "cuota_asistente_dia_finito_check" CHECK (isfinite("diaUTC")),
    CONSTRAINT "cuotas_asistente_diarias_usuarioId_fkey" FOREIGN KEY ("usuarioId")
        REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX "cuota_asistente_retencion" ON "cuotas_asistente_diarias"("diaUTC");
