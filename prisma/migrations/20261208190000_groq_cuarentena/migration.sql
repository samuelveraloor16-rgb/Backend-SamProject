-- Configuración compartida por todas las instancias; no modifica reservas históricas.
CREATE TABLE "asistente_politica_groq" (
  "id" integer PRIMARY KEY DEFAULT 1 CHECK ("id" = 1),
  "cuarentenaSegundos" integer NOT NULL DEFAULT 300 CHECK ("cuarentenaSegundos" BETWEEN 300 AND 86400)
);
INSERT INTO "asistente_politica_groq" ("id", "cuarentenaSegundos") VALUES (1, 300);
