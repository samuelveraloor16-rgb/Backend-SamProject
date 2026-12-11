-- Expansion only. Apply ONLY to identified QA until a backup/restore plan and
-- operational approval exist. No assistant migrations, backfill or URL claims.
-- At most ten active physical slots per task. Rejected/deleted history is not
-- scanned to build a public page; no changes to retained debt or outbox.
CREATE INDEX "reservas_adjuntos_visibles_tarea_idx"
ON "reservas_adjuntos" ("tareaId", "espacioId", "id")
WHERE "estado" IN ('ANALIZANDO', 'LISTO') AND "liberadoEn" IS NULL;
