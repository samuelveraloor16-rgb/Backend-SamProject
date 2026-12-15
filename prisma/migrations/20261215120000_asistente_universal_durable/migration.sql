-- Fuente; aplicar solo en un destino explícitamente autorizado. No borra el ledger previo.
CREATE TABLE preferencias_zona_usuario (
  "usuarioId" text PRIMARY KEY REFERENCES usuarios(id) ON DELETE RESTRICT,
  zona text NOT NULL CHECK(length(zona) BETWEEN 1 AND 100)
);
CREATE TABLE asistente_ventanas (
  id uuid PRIMARY KEY,
  "usuarioId" text NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  inicio timestamptz NOT NULL, fin timestamptz NOT NULL,
  zona text NOT NULL, consumidas integer NOT NULL DEFAULT 0 CHECK(consumidas BETWEEN 0 AND 10),
  heredadas integer NOT NULL DEFAULT 0 CHECK(heredadas BETWEEN 0 AND 10),
  CHECK(isfinite(inicio) AND isfinite(fin) AND fin>inicio),
  UNIQUE("usuarioId",inicio)
);
CREATE INDEX asistente_ventanas_usuario ON asistente_ventanas("usuarioId",fin DESC);
CREATE TABLE asistente_conversaciones (
  "usuarioId" text NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  id uuid NOT NULL, revision integer NOT NULL DEFAULT 0,
  alcance jsonb NOT NULL, "actualizadaEn" timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY("usuarioId",id)
);
CREATE TABLE asistente_peticiones (
  "usuarioId" text NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  clave uuid NOT NULL, huella text NOT NULL CHECK(huella ~ '^[a-f0-9]{64}$'),
  ventana uuid NOT NULL REFERENCES asistente_ventanas(id), generacion uuid NOT NULL,
  estado text NOT NULL CHECK(estado IN ('RESERVADA','LIBERADA','CONFIRMADA')),
  "venceEn" timestamptz NOT NULL, contexto jsonb NOT NULL, resultado jsonb,
  CHECK((estado='CONFIRMADA')=(resultado IS NOT NULL)),
  PRIMARY KEY("usuarioId",clave)
);
CREATE INDEX asistente_peticiones_expiracion ON asistente_peticiones(ventana,estado,"venceEn");
