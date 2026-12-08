CREATE TABLE "consentimiento_groq" (
  "usuarioId" text PRIMARY KEY REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "version" text NOT NULL CHECK (length("version") BETWEEN 1 AND 100)
);
