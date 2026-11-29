-- OFFLINE ONLY. No backfill. CHECK locales NO garantizan SUM/CAS/concurrencia.
CREATE TYPE "EstadoAdjuntoPrivado" AS ENUM ('CUARENTENA','ANALIZANDO','LISTO','RECHAZADO','ELIMINACION_PENDIENTE');
CREATE TABLE "reservas_adjuntos" (
 "id" TEXT PRIMARY KEY, "espacioId" TEXT NOT NULL, "proyectoId" TEXT NOT NULL,
 "tareaId" TEXT NOT NULL, "actorId" TEXT NOT NULL, "clave" TEXT NOT NULL UNIQUE,
 "version" TEXT, "digest" TEXT, "evidenciaMotor" TEXT, "evidenciaPolitica" TEXT,
 "estado" "EstadoAdjuntoPrivado" NOT NULL DEFAULT 'CUARENTENA',
 "bytesContabilizados" BIGINT NOT NULL DEFAULT 5242880, "bytesReales" BIGINT,
 "slotOcupado" BOOLEAN NOT NULL DEFAULT true,
 "generacion" BIGINT NOT NULL DEFAULT 0, "fence" BIGINT NOT NULL DEFAULT 0,
 "leaseHasta" TIMESTAMPTZ(3), "ioTerminadoEn" TIMESTAMPTZ(3),
 "ausenciaConfirmadaEn" TIMESTAMPTZ(3), "liberadoEn" TIMESTAMPTZ(3),
 "creadoEn" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "proximaEjecucionEn" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "reserva_numeros" CHECK (
 "bytesContabilizados" BETWEEN 0 AND 5242880 AND
 ("bytesReales" IS NULL OR "bytesReales" BETWEEN 1 AND 5242880) AND "generacion">=0 AND "fence">=0),
 CONSTRAINT "reserva_digest" CHECK ("digest" IS NULL OR "digest" ~ '^[a-f0-9]{64}$'),
 CONSTRAINT "reserva_lista_segura" CHECK ("estado" <> 'LISTO' OR
 ("version" IS NOT NULL AND length("version")>0 AND "digest" IS NOT NULL AND
 "evidenciaMotor" IS NOT NULL AND length("evidenciaMotor")>0 AND
 "evidenciaPolitica" IS NOT NULL AND length("evidenciaPolitica")>0 AND
 "bytesReales" IS NOT NULL AND "bytesContabilizados"="bytesReales" AND
 "ioTerminadoEn" IS NOT NULL AND "liberadoEn" IS NULL AND "slotOcupado")),
 CONSTRAINT "reserva_liberacion" CHECK (("liberadoEn" IS NULL AND "slotOcupado" AND "bytesContabilizados">0) OR
 ("liberadoEn" IS NOT NULL AND NOT "slotOcupado" AND "bytesContabilizados"=0 AND
 "estado"='ELIMINACION_PENDIENTE' AND "ausenciaConfirmadaEn" IS NOT NULL AND "ioTerminadoEn" IS NOT NULL)),
 CONSTRAINT "reserva_tiempos" CHECK (
 ("ioTerminadoEn" IS NULL OR "ioTerminadoEn">="creadoEn") AND
 ("ausenciaConfirmadaEn" IS NULL OR ("ioTerminadoEn" IS NOT NULL AND "ausenciaConfirmadaEn">="ioTerminadoEn")) AND
 ("liberadoEn" IS NULL OR "liberadoEn">="ausenciaConfirmadaEn"))
);
ALTER TABLE "adjuntos" ALTER COLUMN "url" DROP NOT NULL;
ALTER TABLE "adjuntos" ADD COLUMN "reservaId" TEXT UNIQUE;
ALTER TABLE "adjuntos" ADD CONSTRAINT "adjuntos_reservaId_fkey" FOREIGN KEY ("reservaId") REFERENCES "reservas_adjuntos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- NULL reserva es legacy. No convertir URLs en claves ni descargar datos antiguos.
ALTER TABLE "adjuntos" ADD CONSTRAINT "adjunto_origen" CHECK ("reservaId" IS NOT NULL OR "url" IS NOT NULL);
CREATE TABLE "ledger_adjuntos_espacio" (
 "espacioId" TEXT PRIMARY KEY, "bytesOcupados" BIGINT NOT NULL DEFAULT 0,
 CHECK ("bytesOcupados" BETWEEN 0 AND 104857600)
);
CREATE TABLE "ledger_adjuntos_tarea" (
 "tareaId" TEXT PRIMARY KEY, "espacioId" TEXT NOT NULL, "slotsOcupados" INTEGER NOT NULL DEFAULT 0,
 CHECK ("slotsOcupados" BETWEEN 0 AND 10)
);
CREATE TABLE "idempotencias_adjuntos" (
 "actorId" TEXT NOT NULL, "operacion" TEXT NOT NULL, "claveHmac" TEXT NOT NULL,
 "recursoId" TEXT NOT NULL, "contenidoHmac" TEXT NOT NULL, "namespaceVersion" TEXT NOT NULL,
 "reservaId" TEXT, "confirmadoEn" TIMESTAMPTZ(3), "expiraEn" TIMESTAMPTZ(3) NOT NULL,
 "creadoEn" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY ("actorId","operacion","claveHmac"),
 CHECK ("operacion" IN ('POST_ADJUNTO','DELETE_ADJUNTO')),
 CHECK ("claveHmac" ~ '^[a-f0-9]{64}$' AND "contenidoHmac" ~ '^[a-f0-9]{64}$'),
 CHECK ("expiraEn">"creadoEn" AND ("confirmadoEn" IS NULL OR
 ("confirmadoEn">="creadoEn" AND "expiraEn"="confirmadoEn"+INTERVAL '24 hours')))
);
CREATE TABLE "ordenes_eliminar_adjuntos" (
 "id" TEXT PRIMARY KEY, "reservaId" TEXT NOT NULL UNIQUE, "espacioId" TEXT NOT NULL,
 "proyectoId" TEXT NOT NULL, "tareaId" TEXT NOT NULL, "clave" TEXT NOT NULL UNIQUE,
 "version" TEXT, "estado" TEXT NOT NULL DEFAULT 'PENDIENTE',
 "generacion" BIGINT NOT NULL DEFAULT 0, "fence" BIGINT NOT NULL DEFAULT 0,
 "intentos" INTEGER NOT NULL DEFAULT 0, "leaseHasta" TIMESTAMPTZ(3),
 "proximaEjecucionEn" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "creadoEn" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "completadoEn" TIMESTAMPTZ(3),
 CHECK ("generacion">=0 AND "fence">=0 AND "intentos">=0),
 CHECK ("estado" IN ('PENDIENTE','EN_CURSO','COMPLETADA')),
 CHECK (("estado"='COMPLETADA')=("completadoEn" IS NOT NULL)),
 CHECK ("completadoEn" IS NULL OR "completadoEn">="creadoEn")
);
CREATE INDEX "reservas_adjuntos_estado_proximaEjecucionEn_idx" ON "reservas_adjuntos"("estado","proximaEjecucionEn");
CREATE INDEX "reservas_adjuntos_espacioId_tareaId_estado_idx" ON "reservas_adjuntos"("espacioId","tareaId","estado");
CREATE INDEX "reservas_adjuntos_estado_leaseHasta_idx" ON "reservas_adjuntos"("estado","leaseHasta");
CREATE INDEX "ledger_adjuntos_tarea_espacioId_idx" ON "ledger_adjuntos_tarea"("espacioId");
CREATE INDEX "idempotencias_adjuntos_expiraEn_idx" ON "idempotencias_adjuntos"("expiraEn");
CREATE INDEX "ordenes_eliminar_adjuntos_estado_proximaEjecucionEn_idx" ON "ordenes_eliminar_adjuntos"("estado","proximaEjecucionEn");
CREATE INDEX "ordenes_eliminar_adjuntos_espacioId_tareaId_idx" ON "ordenes_eliminar_adjuntos"("espacioId","tareaId");
-- No FK destructivas en reservas/ledger/órdenes/marcadores. No purga/worker instalado.
