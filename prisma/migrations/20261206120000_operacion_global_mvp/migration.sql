-- 20261206120000_operacion_global_mvp
-- Migración ADITIVA del bloque 1 (acceso administrativo global MVP).
-- Solo crea tablas nuevas. No altera tablas de negocio ni el cliente Prisma del sandbox.
-- Sin FK a tablas de negocio. Sin ledger de Prisma global.

CREATE TABLE operadores_global_mvp (
  id                   TEXT        NOT NULL,
  identificador        TEXT        NOT NULL,
  password_hash        TEXT        NOT NULL,
  activo               BOOLEAN     NOT NULL DEFAULT TRUE,
  credencial_version   INTEGER     NOT NULL DEFAULT 1,
  autorizacion_version INTEGER     NOT NULL DEFAULT 1,
  creado_en            TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  actualizado_en       TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  revocado_en          TIMESTAMPTZ(3),
  CONSTRAINT operadores_global_mvp_pkey PRIMARY KEY (id),
  CONSTRAINT operadores_global_mvp_identificador_key UNIQUE (identificador),
  CONSTRAINT operadores_global_mvp_identificador_check
    CHECK (char_length(identificador) BETWEEN 1 AND 128 AND octet_length(identificador) <= 256),
  CONSTRAINT operadores_global_mvp_password_hash_check
    CHECK (password_hash ~ '^\$2[aby]\$12\$'),
  CONSTRAINT operadores_global_mvp_credencial_version_check CHECK (credencial_version >= 1),
  CONSTRAINT operadores_global_mvp_autorizacion_version_check CHECK (autorizacion_version >= 1)
);

CREATE TABLE capacidades_operador_mvp (
  id                      TEXT        NOT NULL,
  operador_id             TEXT        NOT NULL,
  capacidad               TEXT        NOT NULL,
  concedida_en            TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  revocada_en             TIMESTAMPTZ(3),
  autorizacion_referencia TEXT        NOT NULL,
  CONSTRAINT capacidades_operador_mvp_pkey PRIMARY KEY (id),
  CONSTRAINT capacidades_operador_mvp_operador_id_capacidad_key UNIQUE (operador_id, capacidad),
  CONSTRAINT capacidades_operador_mvp_capacidad_check CHECK (capacidad IN (
    'plataforma:resumen:leer',
    'plataforma:usuarios:leer-mascarado',
    'plataforma:espacios:leer-estructura',
    'plataforma:proyectos:leer-estructura',
    'plataforma:salud:leer'
  )),
  CONSTRAINT capacidades_operador_mvp_autorizacion_referencia_check
    CHECK (char_length(autorizacion_referencia) BETWEEN 1 AND 256),
  CONSTRAINT capacidades_operador_mvp_operador_fkey
    FOREIGN KEY (operador_id) REFERENCES operadores_global_mvp (id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE INDEX capacidades_operador_mvp_operador_id_idx ON capacidades_operador_mvp (operador_id);

CREATE TABLE factores_totp_mvp (
  id                   TEXT        NOT NULL,
  operador_id          TEXT        NOT NULL,
  version              INTEGER     NOT NULL,
  sobre_cifrado        TEXT        NOT NULL,
  clave_id             TEXT        NOT NULL,
  formato_version      TEXT        NOT NULL,
  estado               TEXT        NOT NULL,
  ultimo_paso_aceptado INTEGER,
  creado_en            TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  confirmado_en        TIMESTAMPTZ(3),
  revocado_en          TIMESTAMPTZ(3),
  CONSTRAINT factores_totp_mvp_pkey PRIMARY KEY (id),
  CONSTRAINT factores_totp_mvp_operador_id_version_key UNIQUE (operador_id, version),
  CONSTRAINT factores_totp_mvp_estado_check CHECK (estado IN ('PENDIENTE', 'ACTIVO', 'REVOCADO')),
  CONSTRAINT factores_totp_mvp_formato_version_check CHECK (formato_version = 'mvp1'),
  CONSTRAINT factores_totp_mvp_ultimo_paso_check CHECK (ultimo_paso_aceptado IS NULL OR ultimo_paso_aceptado >= 0),
  CONSTRAINT factores_totp_mvp_operador_fkey
    FOREIGN KEY (operador_id) REFERENCES operadores_global_mvp (id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE INDEX factores_totp_mvp_operador_id_idx ON factores_totp_mvp (operador_id);
CREATE UNIQUE INDEX factores_totp_mvp_operador_activo_key
  ON factores_totp_mvp (operador_id) WHERE estado = 'ACTIVO';

CREATE TABLE sesiones_operacion_mvp (
  id                   TEXT        NOT NULL,
  token_hash           TEXT        NOT NULL,
  referencia_tecnica   TEXT        NOT NULL,
  operador_id          TEXT        NOT NULL,
  factor_id            TEXT        NOT NULL,
  factor_version       INTEGER     NOT NULL,
  credencial_version   INTEGER     NOT NULL,
  autorizacion_version INTEGER     NOT NULL,
  csrf_hash            TEXT        NOT NULL,
  csrf_sobre_cifrado   TEXT        NOT NULL,
  csrf_clave_id        TEXT        NOT NULL,
  csrf_version_vinculo INTEGER     NOT NULL,
  creada_en            TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  ultima_actividad_en  TIMESTAMPTZ(3) NOT NULL,
  expira_absoluta_en   TIMESTAMPTZ(3) NOT NULL,
  revocada_en          TIMESTAMPTZ(3),
  revocacion_motivo    TEXT,
  CONSTRAINT sesiones_operacion_mvp_pkey PRIMARY KEY (id),
  CONSTRAINT sesiones_operacion_mvp_token_hash_key UNIQUE (token_hash),
  CONSTRAINT sesiones_operacion_mvp_referencia_tecnica_key UNIQUE (referencia_tecnica),
  CONSTRAINT sesiones_operacion_mvp_token_hash_check CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT sesiones_operacion_mvp_csrf_hash_check CHECK (csrf_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT sesiones_operacion_mvp_versiones_check CHECK (
    factor_version >= 1 AND credencial_version >= 1 AND autorizacion_version >= 1 AND csrf_version_vinculo >= 1
  ),
  CONSTRAINT sesiones_operacion_mvp_tiempos_check CHECK (
    ultima_actividad_en >= creada_en AND expira_absoluta_en > creada_en
  ),
  CONSTRAINT sesiones_operacion_mvp_operador_fkey
    FOREIGN KEY (operador_id) REFERENCES operadores_global_mvp (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT sesiones_operacion_mvp_factor_fkey
    FOREIGN KEY (factor_id) REFERENCES factores_totp_mvp (id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE INDEX sesiones_operacion_mvp_operador_id_idx ON sesiones_operacion_mvp (operador_id);

CREATE TABLE contextos_desafio_mvp (
  id                   TEXT        NOT NULL,
  token_hash           TEXT        NOT NULL,
  clase                TEXT        NOT NULL,
  padre_hash           TEXT,
  navegador_hash       TEXT,
  operador_id          TEXT,
  credencial_version   INTEGER,
  factor_id            TEXT,
  factor_version       INTEGER,
  autorizacion_version INTEGER,
  csrf_hash            TEXT        NOT NULL,
  csrf_sobre_cifrado   TEXT        NOT NULL,
  csrf_clave_id        TEXT        NOT NULL,
  csrf_version_vinculo INTEGER     NOT NULL,
  intentos             INTEGER     NOT NULL DEFAULT 0,
  creado_en            TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  expira_en            TIMESTAMPTZ(3) NOT NULL,
  consumido_en         TIMESTAMPTZ(3),
  CONSTRAINT contextos_desafio_mvp_pkey PRIMARY KEY (id),
  CONSTRAINT contextos_desafio_mvp_token_hash_key UNIQUE (token_hash),
  CONSTRAINT contextos_desafio_mvp_clase_check CHECK (clase IN ('PREAUTH', 'DESAFIO', 'ENROLAMIENTO_CLI')),
  CONSTRAINT contextos_desafio_mvp_token_hash_check CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT contextos_desafio_mvp_csrf_hash_check CHECK (csrf_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT contextos_desafio_mvp_intentos_check CHECK (intentos BETWEEN 0 AND 5),
  CONSTRAINT contextos_desafio_mvp_tiempos_check CHECK (expira_en > creado_en),
  CONSTRAINT contextos_desafio_mvp_operador_fkey
    FOREIGN KEY (operador_id) REFERENCES operadores_global_mvp (id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE INDEX contextos_desafio_mvp_padre_hash_idx ON contextos_desafio_mvp (padre_hash);
CREATE INDEX contextos_desafio_mvp_operador_id_idx ON contextos_desafio_mvp (operador_id);

CREATE TABLE auditoria_operacion_mvp (
  id               TEXT        NOT NULL,
  evento           TEXT        NOT NULL,
  operacion        TEXT        NOT NULL,
  capacidad        TEXT,
  categoria        TEXT        NOT NULL,
  resultado        TEXT        NOT NULL,
  actor_referencia TEXT,
  referencia_actor TEXT,
  request_id       TEXT        NOT NULL,
  creado_en        TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  CONSTRAINT auditoria_operacion_mvp_pkey PRIMARY KEY (id),
  CONSTRAINT auditoria_operacion_mvp_resultado_check CHECK (resultado IN ('PERMITIDO', 'RECHAZADO', 'FALLIDO')),
  CONSTRAINT auditoria_operacion_mvp_evento_check CHECK (char_length(evento) BETWEEN 1 AND 80),
  CONSTRAINT auditoria_operacion_mvp_request_id_check CHECK (char_length(request_id) BETWEEN 1 AND 80)
);

CREATE INDEX auditoria_operacion_mvp_creado_en_idx ON auditoria_operacion_mvp (creado_en);
CREATE INDEX auditoria_operacion_mvp_evento_idx ON auditoria_operacion_mvp (evento);

-- Append-only: la aplicación solo inserta; cualquier intento de mutación falla cerrado.
CREATE FUNCTION operacion_mvp_auditoria_inmutable() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'auditoria_operacion_mvp es append-only';
END;
$$;

CREATE TRIGGER auditoria_operacion_mvp_sin_update_delete
  BEFORE UPDATE OR DELETE ON auditoria_operacion_mvp
  FOR EACH ROW EXECUTE FUNCTION operacion_mvp_auditoria_inmutable();

CREATE TABLE limites_intentos_mvp (
  id            TEXT        NOT NULL,
  clave_tecnica TEXT        NOT NULL,
  politica      TEXT        NOT NULL,
  ocurrencias   TIMESTAMPTZ(3)[] NOT NULL DEFAULT '{}',
  no_antes      TIMESTAMPTZ(3),
  actualizado_en TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  CONSTRAINT limites_intentos_mvp_pkey PRIMARY KEY (id),
  CONSTRAINT limites_intentos_mvp_clave_tecnica_politica_key UNIQUE (clave_tecnica, politica),
  CONSTRAINT limites_intentos_mvp_politica_check
    CHECK (politica IN ('AUTH_OPERADOR', 'AUTH_IP')),
  CONSTRAINT limites_intentos_mvp_ocurrencias_check
    CHECK (coalesce(array_length(ocurrencias, 1), 0) <= 64)
);

COMMENT ON TABLE operadores_global_mvp IS 'Operador global MVP; independiente de usuarios/membresías de negocio.';
COMMENT ON TABLE auditoria_operacion_mvp IS 'Diario append-only; sin payloads, PII, IP cruda ni secretos.';
