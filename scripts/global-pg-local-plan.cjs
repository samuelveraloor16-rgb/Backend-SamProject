'use strict';
/* global require, __dirname, module, console, process */
// SOLO inventario/hash offline. No existe run/exercise/SQL/apply/prepare en esta CLI.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const hash = s => crypto.createHash('sha256').update(s).digest('hex');
const quoted = s => [...s.matchAll(/"([^"]+)"/g)].map(m => m[1]);
const canonical = s => s.replace(/\s+/g, '');
const CHECKS = {
  gate_pg_unica: '"id" = 1 AND "secuencia" >= 0',
  gate_pg_owner: '"propietario" ~ \'^[0-9a-f-]{36}$\' AND "epoch" ~ \'^[0-9a-f-]{36}$\'',
  intento_pg_scope: '"gateId" = 1 AND "secuencia" > 0',
  intento_pg_id: '"id" ~ \'^[0-9a-f-]{36}$\' AND "epoch" ~ \'^[0-9a-f-]{36}$\' AND "correlacion" ~ \'^[0-9a-f-]{36}$\'',
  intento_pg_refs: `("actorReferencia" IS NULL OR "actorReferencia" ~ '^[A-Za-z0-9_-]{1,128}$') AND
    ("ambitoReferencia" IS NULL OR "ambitoReferencia" ~ '^[A-Za-z0-9_-]{1,128}$') AND
    ("resultadoReferencia" IS NULL OR "resultadoReferencia" ~ '^[A-Za-z0-9_-]{1,128}$') AND
    ("auditoriaReferencia" IS NULL OR "auditoriaReferencia" ~ '^[A-Za-z0-9_-]{1,128}$')`,
  intento_pg_estado: `("estado" = 'PREPARADA' AND "confirmadaEn" IS NULL AND "selladaEn" IS NULL AND "auditoriaReferencia" IS NULL AND "actorReferencia" IS NULL AND "resultadoReferencia" IS NULL AND "ambitoReferencia" IS NULL) OR
    ("estado" = 'CONFIRMADA' AND "confirmadaEn" IS NOT NULL AND "selladaEn" IS NULL AND "auditoriaReferencia" IS NOT NULL AND "actorReferencia" IS NOT NULL) OR
    ("estado" = 'SELLADA' AND "confirmadaEn" IS NOT NULL AND "selladaEn" IS NOT NULL AND "auditoriaReferencia" IS NOT NULL AND "actorReferencia" IS NOT NULL) OR
    ("estado" IN ('INCIERTA', 'FALLIDA_CONOCIDA'))`,
  intento_pg_tiempos: '("confirmadaEn" IS NULL OR "confirmadaEn" >= "preparadaEn") AND ("selladaEn" IS NULL OR "selladaEn" >= "confirmadaEn")',
};
// Split top-level del DDL acotado, no ejecutar/evaluar SQL. Respeta comas/parentesis
// de literales y TIMESTAMPTZ/PK; sintaxis no reconocida es STOP, no ignorada.
function parts(body) {
  const out = []; let start = 0, depth = 0, quote = '';
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (quote) { if (c === quote) { if (body[i + 1] === quote) i++; else quote = ''; } continue; }
    if (c === "'" || c === '"') quote = c;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ',' && depth === 0) { out.push(body.slice(start, i).trim()); start = i + 1; }
    if (depth < 0) throw Error('DDL no soportado');
  }
  if (quote || depth) throw Error('DDL incompleto');
  return [...out, body.slice(start).trim()].filter(Boolean);
}
function inspect(fragment, sql, baseEnums = {}) {
  const expected = { enums: {}, tables: {}, indexes: [], fks: [], checks: CHECKS };
  const models = [...fragment.matchAll(/model (\w+) \{([\s\S]*?)\n\}/g)].map(m => ({ name: m[1], body: m[2], table: m[2].match(/@@map\("([^"]+)"\)/)?.[1] }));
  if (models.length !== 2 || models.some(m => !m.table)) throw Error('Modelos inesperados');
  for (const m of fragment.matchAll(/enum (\w+) \{([\s\S]*?)\n\}/g)) expected.enums[m[1]] = m[2].trim().split(/\s+/);
  for (const { body, table } of models) {
    const t = { columns: {}, pk: [], pkName: `${table}_pkey` }; expected.tables[table] = t;
    const index = (fields, unique) => expected.indexes.push({ name: [table, ...fields, unique ? 'key' : 'idx'].join('_'), table, fields, unique });
    for (const line of body.split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('//'))) {
      const f = line.match(/^(\w+)\s+(\w+)(\?|\[\])?(.*)$/);
      if (!f) {
        const a = line.match(/^@@(unique|index)\(\[([^\]]+)\]\)$/);
        if (a) index(a[2].split(',').map(s => s.trim()), a[1] === 'unique');
        else if (!/^@@map\("[^"]+"\)$/.test(line)) throw Error('Atributo no reconocido');
        continue;
      }
      const [, field, type, mod, attrs] = f;
      // baseEnums resuelve tipos, no exige redeclarar todos los enums historicos.
      if (baseEnums[type]) expected.enums[type] = baseEnums[type];
      const relation = models.find(m => m.name === type);
      if (relation) {
        if (attrs.includes('fields:')) {
          const r = attrs.match(/fields: \[([^\]]+)\], references: \[([^\]]+)\], onDelete: Restrict, onUpdate: Restrict/);
          if (!r) throw Error('Relacion no reconocida');
          const fields = r[1].split(',').map(s => s.trim());
          expected.fks.push({ name: [table, ...fields, 'fkey'].join('_'), table, fields, foreignTable: relation.table, foreignFields: r[2].split(',').map(s => s.trim()) });
        }
        continue;
      }
      const sqlType = { Int: 'INTEGER', String: 'TEXT', Boolean: 'BOOLEAN', DateTime: 'TIMESTAMPTZ(3)' }[type] || (expected.enums[type] ? `"${type}"` : null);
      const defaults = [...attrs.matchAll(/@default\((true|false)\)/g)];
      const remaining = attrs.replace(/@id\b|@unique\b|@db\.Timestamptz\(3\)|@default\((true|false)\)/g, '').trim();
      if (!sqlType || mod === '[]' || remaining || defaults.length > 1 || defaults.length && type !== 'Boolean' || type === 'DateTime' && !attrs.includes('@db.Timestamptz(3)') || type !== 'DateTime' && attrs.includes('@db.')) throw Error('Columna no reconocida');
      t.columns[field] = { type: sqlType, notNull: mod !== '?', default: defaults[0]?.[1] ?? null };
      if (attrs.includes('@id')) t.pk = [field];
      if (attrs.includes('@unique')) index([field], true);
    }
  }
  const actual = { enums: {}, tables: {}, indexes: [], fks: [], checks: {} };
  let rest = sql.replace(/--[^\n]*/g, '').trim();
  if (!rest.startsWith('BEGIN;') || !rest.endsWith('COMMIT;')) throw Error('Frontera DDL inesperada');
  rest = rest.slice(6, -7);
  rest = rest.replace(/CREATE TYPE "([^"]+)" AS ENUM \(([^;]+)\);/g, (_, name, items) => {
    if (actual.enums[name]) throw Error('Enum duplicado');
    actual.enums[name] = [...items.matchAll(/'([^']+)'/g)].map(m => m[1]); return '';
  });
  rest = rest.replace(/CREATE TABLE "([^"]+)" \(([\s\S]*?)\n\);/g, (_, table, body) => {
    if (actual.tables[table]) throw Error('Tabla duplicada');
    const t = { columns: {}, pk: [], pkName: '' }; actual.tables[table] = t;
    for (const p of parts(body)) {
      const pk = p.match(/^CONSTRAINT "([^"]+)" PRIMARY KEY \(([^)]+)\)$/);
      const check = p.match(/^CONSTRAINT "([^"]+)" CHECK \(([\s\S]+)\)$/);
      const col = p.match(/^"([^"]+)" (INTEGER|TEXT|BOOLEAN|TIMESTAMPTZ\(3\)|"EstadoIntentoPgLocal"|"DominioUsoAeadGlobal")( NOT NULL)?(?: DEFAULT (true|false))?$/);
      if (pk) { if (t.pkName) throw Error('PK duplicada'); t.pkName = pk[1]; t.pk = quoted(pk[2]); }
      else if (check) { if (actual.checks[check[1]]) throw Error('CHECK duplicado'); actual.checks[check[1]] = check[2]; }
      else if (col) { if (t.columns[col[1]] || col[4] && col[2] !== 'BOOLEAN') throw Error('Columna duplicada/default incompatible'); t.columns[col[1]] = { type: col[2], notNull: !!col[3], default: col[4] ?? null }; }
      else throw Error('DDL no reconocido');
    }
    return '';
  });
  rest = rest.replace(/CREATE (UNIQUE )?INDEX "([^"]+)" ON "([^"]+)"\(([^;]+)\);/g, (_, u, name, table, fields) => { actual.indexes.push({ name, table, fields: quoted(fields), unique: !!u }); return ''; });
  rest = rest.replace(/ALTER TABLE "([^"]+)" ADD CONSTRAINT "([^"]+)" FOREIGN KEY \(([^)]+)\) REFERENCES "([^"]+)"\(([^)]+)\) ON DELETE RESTRICT ON UPDATE RESTRICT;/g,
    (_, table, name, fields, foreignTable, foreignFields) => { actual.fks.push({ name, table, fields: quoted(fields), foreignTable, foreignFields: quoted(foreignFields) }); return ''; });
  if (rest.trim()) throw Error('SQL restante no reconocido');
  for (const o of [expected, actual]) {
    for (const k of ['indexes', 'fks']) o[k].sort((a, b) => a.name.localeCompare(b.name));
    o.checks = Object.fromEntries(Object.entries(o.checks).map(([k, v]) => [k, canonical(v)]));
  }
  const sort = v => Array.isArray(v) ? v.map(sort) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sort(v[k])])) : v;
  if (JSON.stringify(sort(actual)) !== JSON.stringify(sort(expected))) throw Error('Schema fragmento/delta incompatibles');
  return actual;
}
function plan() {
  const a = require('./global-private-e2e.cjs').artifacts(); // Solo parser/hash del prefijo11/base7, NO runner.
  if (a.sha256 !== '656018b3209c5d68b12f4f4fb58cf8fa4ab269e5fb2d31c040dd02df531097eb') throw Error('Baseline global v2 distinta');
  const fragment = fs.readFileSync(path.join(root, 'prisma/ensayo-pg-local.prisma'), 'utf8');
  const sql = fs.readFileSync(path.join(root, 'docs/borradores/PG_LOCAL_BARRERA_v1.NO_EJECUTAR.sql'), 'utf8');
  const baseEnums = { ...a.inventory.enums, DominioUsoAeadGlobal: ['PREAUTH', 'DESAFIO_MFA', 'SESION', 'TOTP'] };
  const inventory = inspect(fragment, sql, baseEnums);
  return { status: 'PROPUESTA_OFFLINE_NO_APLICADA', protocolo: 'PG_UNICO_STORE_LOCAL_SINTETICO_V1', baselineGlobalV2: a.sha256,
    prefix: a.prefix, deltaSha256: hash(sql), fragmentSha256: hash(fragment), modelosGlobales: 9, modelosNuevos: Object.keys(inventory.tables).length,
    columnasNuevas: Object.values(inventory.tables).reduce((n, t) => n + Object.keys(t.columns).length, 0), indicesNuevos: inventory.indexes.length,
    fksNuevas: inventory.fks.length, checksNuevos: Object.keys(inventory.checks).length, runImplementado: false };
}
function main(args) {
  if (!args.length) return { status: 'NO_OP', fases: ['plan'], runImplementado: false };
  if (args.length === 1 && args[0] === 'plan') return plan();
  throw Error('Fase no implementada; sin SQL ni ejecucion');
}
if (require.main === module) {
  try { console.log(JSON.stringify(main(process.argv.slice(2)))); }
  catch { console.error(JSON.stringify({ status: 'STOP_PG_LOCAL_PLAN' })); process.exitCode = 1; }
}
module.exports = { inspect, main, plan, checkExpressions: () => ({ ...CHECKS }) };
