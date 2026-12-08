'use strict';
// ÚNICA derivación privada. No copia de reglas/casos ni escritura del schema base.
// Ambos generadores existentes consumen esta transformación estricta.
const fs = require('node:fs');
const path = require('node:path');
function sustituirUna(entrada, previo, nuevo) {
  if (entrada.split(previo).length !== 2) throw Error('STOP_AUTH_SCHEMA_DRIFT');
  return entrada.replace(previo, nuevo);
}
function prepararSchemaAuth(base) {
  let s = sustituirUna(base, '  pasosConsumidos        Int[]', '  ultimoPasoAceptado     Int?');
  s = sustituirUna(s, '  mfaVerificada               Boolean', '  versionVinculoCsrf           Int\n  mfaVerificada               Boolean');
  s = sustituirUna(s, '  clase                       ClaseContextoTemporalGlobal',
    '  clase                       ClaseContextoTemporalGlobal\n  versionVinculoCsrf           Int\n  csrfSobreCifrado             String?\n  csrfFormatoVersion          String?\n  csrfClaveReferencia         String?\n  csrfClaveVersion            String?');
  // Un hijo por padre incluso después de consumirlo; no resucitar login.
  s = sustituirUna(s, '  contextoReferencia          String?', '  contextoReferencia          String?                     @unique');
  s = sustituirUna(s, '  clase                       ClaseContextoTemporalGlobal\n',
    '  clase                       ClaseContextoTemporalGlobal\n  plazaIp                     Int?\n  unidadActiva                Boolean\n  reservaSolicitud            String?\n');
  s = sustituirUna(s, '/// Pasos consumidos no fija maximo monotono ni politica de colisiones propuesta.',
    '/// AUTH B1-b privado: watermark único por versión, tombstones no eliminables.');
  s = sustituirUna(s, '  sujetoResumen        String\n', '  observadoEn          DateTime @db.Timestamptz(3)\n  sujetoResumen        String\n');
  s = sustituirUna(s, '  RECUPERACION_CLI\n  LECTURA\n', '  RECUPERACION_CLI\n  LECTURA\n  MANTENIMIENTO_CLI\n');
  return s;
}
function schemaPrivado(root, pgLocal = false) {
  let s = prepararSchemaAuth(fs.readFileSync(path.join(root, 'prisma/schema.prisma'), 'utf8'));
  s = sustituirUna(s, 'generator client {\n  provider = "prisma-client-js"\n}',
    'generator client {\n  provider = "prisma-client-js"\n  output = "./client"\n}');
  s += '\n' + fs.readFileSync(path.join(root, 'prisma/auth-global-privado.prisma'), 'utf8');
  if (pgLocal) s += '\n' + fs.readFileSync(path.join(root, 'prisma/ensayo-pg-local.prisma'), 'utf8');
  return s;
}
module.exports = { prepararSchemaAuth, schemaPrivado };
