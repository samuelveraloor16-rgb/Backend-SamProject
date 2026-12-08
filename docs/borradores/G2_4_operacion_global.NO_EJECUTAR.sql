-- BORRADOR v2 / 2026-12-04 / NO APLICADO. No es migracion oficial.
-- Siete modelos actuales; checksum externo en PREPARACION_E2E_GLOBAL_PRIVADA.md.
-- CreateEnum
CREATE TYPE "CapacidadOperacionGlobal" AS ENUM ('plataforma:resumen:leer', 'plataforma:usuarios:leer-mascarado', 'plataforma:espacios:leer-estructura', 'plataforma:proyectos:leer-estructura', 'plataforma:salud:leer');

-- CreateEnum
CREATE TYPE "ClaseContextoTemporalGlobal" AS ENUM ('PREAUTH', 'DESAFIO_MFA', 'ENROLAMIENTO_CLI');

-- CreateEnum
CREATE TYPE "ClaseLimiteGlobal" AS ENUM ('IDENTIFICADOR', 'ORIGEN_RED', 'LECTURAS_OPERADOR', 'BOOTSTRAP_CONTEXTO', 'BOOTSTRAP_ORIGEN');

-- CreateEnum
CREATE TYPE "OperacionAuditoriaGlobal" AS ENUM ('PREAUTH', 'SESION', 'INICIO', 'MFA', 'LOGOUT', 'PROVISION', 'REVOCACION', 'RECUPERACION_CLI', 'LECTURA');

-- CreateEnum
CREATE TYPE "CategoriaAuditoriaGlobal" AS ENUM ('AUTENTICACION', 'OPERADOR', 'USUARIO', 'ESPACIO', 'PROYECTO', 'PLATAFORMA', 'SISTEMA');

-- CreateEnum
CREATE TYPE "ResultadoAuditoriaGlobal" AS ENUM ('ACEPTADO', 'RECHAZADO', 'NO_VERIFICABLE');

-- CreateTable
CREATE TABLE "operadores_globales" (
    "referencia" TEXT NOT NULL,
    "identificadorInterno" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "credencialVersion" INTEGER NOT NULL,
    "creadoEn" TIMESTAMPTZ(3) NOT NULL,
    "revocadoEn" TIMESTAMPTZ(3),

    CONSTRAINT "operadores_globales_pkey" PRIMARY KEY ("referencia")
);

-- CreateTable
CREATE TABLE "concesiones_globales" (
    "concesionReferencia" TEXT NOT NULL,
    "operadorReferencia" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "capacidades" "CapacidadOperacionGlobal"[],
    "concedidaEn" TIMESTAMPTZ(3) NOT NULL,
    "revisadaEn" TIMESTAMPTZ(3) NOT NULL,
    "revocadaEn" TIMESTAMPTZ(3),

    CONSTRAINT "concesiones_globales_pkey" PRIMARY KEY ("concesionReferencia")
);

-- CreateTable
CREATE TABLE "factores_totp_globales" (
    "operadorReferencia" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "secretoSobreCifrado" TEXT,
    "secretoFormatoVersion" TEXT,
    "secretoClaveReferencia" TEXT,
    "secretoClaveVersion" TEXT,
    "creadoEn" TIMESTAMPTZ(3) NOT NULL,
    "confirmadoEn" TIMESTAMPTZ(3),
    "revocadoEn" TIMESTAMPTZ(3),
    "pasosConsumidos" INTEGER[],

    CONSTRAINT "factores_totp_globales_pkey" PRIMARY KEY ("operadorReferencia","version")
);

-- CreateTable
CREATE TABLE "sesiones_operacion_global" (
    "referenciaInterna" TEXT NOT NULL,
    "identificadorResumen" TEXT,
    "identificadorEsquemaVersion" TEXT,
    "csrfResumen" TEXT,
    "csrfEsquemaVersion" TEXT,
    "csrfSobreCifrado" TEXT,
    "csrfFormatoVersion" TEXT,
    "csrfClaveReferencia" TEXT,
    "csrfClaveVersion" TEXT,
    "audiencia" TEXT NOT NULL,
    "operadorReferencia" TEXT NOT NULL,
    "concesionReferencia" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "mfaVerificada" BOOLEAN NOT NULL,
    "credencialVersion" INTEGER NOT NULL,
    "factorVersion" INTEGER NOT NULL,
    "concesionVersion" INTEGER NOT NULL,
    "creadaEn" TIMESTAMPTZ(3) NOT NULL,
    "ultimaActividadValidaEn" TIMESTAMPTZ(3) NOT NULL,
    "expiraAbsolutaEn" TIMESTAMPTZ(3) NOT NULL,
    "revocadaEn" TIMESTAMPTZ(3),
    "invalidadaEn" TIMESTAMPTZ(3),

    CONSTRAINT "sesiones_operacion_global_pkey" PRIMARY KEY ("referenciaInterna")
);

-- CreateTable
CREATE TABLE "contextos_temporales_globales" (
    "referenciaInterna" TEXT NOT NULL,
    "clase" "ClaseContextoTemporalGlobal" NOT NULL,
    "identificadorResumen" TEXT,
    "identificadorEsquemaVersion" TEXT,
    "csrfResumen" TEXT,
    "csrfEsquemaVersion" TEXT,
    "creadoEn" TIMESTAMPTZ(3) NOT NULL,
    "expiraEn" TIMESTAMPTZ(3) NOT NULL,
    "consumidoEn" TIMESTAMPTZ(3),
    "intentos" INTEGER NOT NULL,
    "contextoReferencia" TEXT,
    "navegadorResumen" TEXT,
    "navegadorEsquemaVersion" TEXT,
    "operadorReferencia" TEXT,
    "credencialVersion" INTEGER,
    "factorVersion" INTEGER,
    "concesionReferencia" TEXT,
    "concesionVersion" INTEGER,

    CONSTRAINT "contextos_temporales_globales_pkey" PRIMARY KEY ("referenciaInterna")
);

-- CreateTable
CREATE TABLE "limites_globales" (
    "sujetoResumen" TEXT NOT NULL,
    "sujetoEsquemaVersion" TEXT NOT NULL,
    "clase" "ClaseLimiteGlobal" NOT NULL,
    "ocurrenciasEn" TIMESTAMPTZ(3)[],
    "version" INTEGER NOT NULL,

    CONSTRAINT "limites_globales_pkey" PRIMARY KEY ("sujetoEsquemaVersion","sujetoResumen","clase")
);

-- CreateTable
CREATE TABLE "eventos_auditoria_operacion_global" (
    "id" TEXT NOT NULL,
    "operadorReferencia" TEXT,
    "preauthReferenciaNoReversible" TEXT,
    "operacion" "OperacionAuditoriaGlobal" NOT NULL,
    "capacidad" "CapacidadOperacionGlobal",
    "ocurridoEn" TIMESTAMPTZ(3) NOT NULL,
    "ambitoCategoria" "CategoriaAuditoriaGlobal" NOT NULL,
    "ambitoReferenciaOpaca" TEXT,
    "resultado" "ResultadoAuditoriaGlobal" NOT NULL,
    "codigo" INTEGER NOT NULL,
    "requestId" TEXT NOT NULL,
    "actoCliReferencia" TEXT,
    "actoCliAutorizacionReferencia" TEXT,
    "actoCliEjecutorReferencia" TEXT,

    CONSTRAINT "eventos_auditoria_operacion_global_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "operadores_globales_identificadorInterno_key" ON "operadores_globales"("identificadorInterno");

-- CreateIndex
CREATE INDEX "concesiones_globales_revocadaEn_idx" ON "concesiones_globales"("revocadaEn");

-- CreateIndex
CREATE UNIQUE INDEX "concesiones_globales_operadorReferencia_version_key" ON "concesiones_globales"("operadorReferencia", "version");

-- CreateIndex
CREATE INDEX "sesiones_operacion_global_operadorReferencia_idx" ON "sesiones_operacion_global"("operadorReferencia");

-- CreateIndex
CREATE INDEX "sesiones_operacion_global_concesionReferencia_idx" ON "sesiones_operacion_global"("concesionReferencia");

-- CreateIndex
CREATE INDEX "sesiones_operacion_global_expiraAbsolutaEn_idx" ON "sesiones_operacion_global"("expiraAbsolutaEn");

-- CreateIndex
CREATE INDEX "sesiones_operacion_global_revocadaEn_idx" ON "sesiones_operacion_global"("revocadaEn");

-- CreateIndex
CREATE UNIQUE INDEX "sesiones_operacion_global_identificadorEsquemaVersion_ident_key" ON "sesiones_operacion_global"("identificadorEsquemaVersion", "identificadorResumen");

-- CreateIndex
CREATE INDEX "contextos_temporales_globales_expiraEn_idx" ON "contextos_temporales_globales"("expiraEn");

-- CreateIndex
CREATE INDEX "contextos_temporales_globales_operadorReferencia_idx" ON "contextos_temporales_globales"("operadorReferencia");

-- CreateIndex
CREATE INDEX "contextos_temporales_globales_contextoReferencia_idx" ON "contextos_temporales_globales"("contextoReferencia");

-- CreateIndex
CREATE UNIQUE INDEX "contextos_temporales_globales_identificadorEsquemaVersion_i_key" ON "contextos_temporales_globales"("identificadorEsquemaVersion", "identificadorResumen");

-- CreateIndex
CREATE INDEX "eventos_auditoria_operacion_global_ocurridoEn_idx" ON "eventos_auditoria_operacion_global"("ocurridoEn");

-- AddForeignKey
ALTER TABLE "concesiones_globales" ADD CONSTRAINT "concesiones_globales_operadorReferencia_fkey" FOREIGN KEY ("operadorReferencia") REFERENCES "operadores_globales"("referencia") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "factores_totp_globales" ADD CONSTRAINT "factores_totp_globales_operadorReferencia_fkey" FOREIGN KEY ("operadorReferencia") REFERENCES "operadores_globales"("referencia") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "sesiones_operacion_global" ADD CONSTRAINT "sesiones_operacion_global_operadorReferencia_fkey" FOREIGN KEY ("operadorReferencia") REFERENCES "operadores_globales"("referencia") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "sesiones_operacion_global" ADD CONSTRAINT "sesiones_operacion_global_concesionReferencia_fkey" FOREIGN KEY ("concesionReferencia") REFERENCES "concesiones_globales"("concesionReferencia") ON DELETE RESTRICT ON UPDATE RESTRICT;
