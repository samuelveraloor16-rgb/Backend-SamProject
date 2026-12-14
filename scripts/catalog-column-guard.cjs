'use strict';
// Guard focal RF12: identities come from pg_catalog, never by removing schema prefixes.
const assert = require('node:assert/strict');
const quote = s => '"' + s.replaceAll('"', '""') + '"';
const types = Object.freeze({
  text: { schema: 'pg_catalog', name: 'text', typmod: -1 },
  'timestamp(3) without time zone': { schema: 'pg_catalog', name: 'timestamp', typmod: 3 },
  '"EstadoTarea"': { schema: 'public', name: 'EstadoTarea', typmod: -1 },
  '"PrioridadTarea"': { schema: 'public', name: 'PrioridadTarea', typmod: -1 },
});
const defaults = Object.freeze({
  "'PENDIENTE'::\"EstadoTarea\"": "'PENDIENTE'::public.\"EstadoTarea\"",
  "'MEDIA'::\"PrioridadTarea\"": "'MEDIA'::public.\"PrioridadTarea\"",
  CURRENT_TIMESTAMP: 'CURRENT_TIMESTAMP',
});
function expectedShape(columns, resolved) {
  return columns.map(e => {
    const spec = types[e.type];
    assert.ok(spec, 'UNREVIEWED_EXPECTED_TYPE');
    const fq = quote(spec.schema) + '.' + quote(spec.name);
    const r = resolved.find(t => t.fully_qualified === fq);
    assert.ok(r && /^[1-9][0-9]*$/.test(r.type_oid) && /^[1-9][0-9]*$/.test(r.type_schema_oid), 'TYPE_RESOLUTION_MISSING');
    assert.equal(r.type_schema, spec.schema, 'RESOLVED_SCHEMA_MISMATCH');
    assert.equal(r.type_name, spec.name, 'RESOLVED_TYPE_MISMATCH');
    const value = e.default_value === null ? null : defaults[e.default_value];
    assert.notEqual(value, undefined, 'UNREVIEWED_EXPECTED_DEFAULT');
    return { name: e.name, type_oid: r.type_oid, type_schema_oid: r.type_schema_oid,
      type_schema: spec.schema, type_name: spec.name, typmod: spec.typmod,
      not_null: e.not_null, default_value: value,
      default_type_oids: value !== null && spec.schema === 'public' ? [r.type_oid] : [] };
  });
}
function observedShape(columns) {
  return columns.map(c => ({ name: c.name, type_oid: c.type_oid, type_schema_oid: c.type_schema_oid,
    type_schema: c.type_schema, type_name: c.type_name, typmod: c.typmod,
    not_null: c.not_null, default_value: c.default_value, default_type_oids: c.default_type_oids }));
}
function assertColumns(expected, observed, resolved) {
  assert.deepEqual(observedShape(observed), expectedShape(expected, resolved), 'SEMANTIC_COLUMN_DRIFT');
  return { columns: expected.length, compared: ['order', 'name', 'type_oid', 'type_schema_oid',
    'type_schema', 'type_name', 'typmod', 'not_null', 'default_value', 'default_type_oids'] };
}
async function collectColumns(db, relation) {
  // Canonical deparsing is local to a caller-owned transaction. Does not evaluate defaults.
  await db.query('SELECT pg_catalog.set_config($1,$2,true)', ['search_path', 'pg_catalog']);
  return (await db.query(`SELECT a.attname name, a.atttypid::text type_oid,
    n.oid::text type_schema_oid, n.nspname type_schema, t.typname type_name, a.atttypmod typmod,
    a.attnotnull not_null, pg_catalog.pg_get_expr(d.adbin,d.adrelid) default_value,
    ARRAY(SELECT x.refobjid::text FROM pg_catalog.pg_depend x
      WHERE x.classid='pg_catalog.pg_attrdef'::pg_catalog.regclass AND x.objid=d.oid
      AND x.refclassid='pg_catalog.pg_type'::pg_catalog.regclass ORDER BY x.refobjid) default_type_oids
    FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_type t ON t.oid=a.atttypid
    JOIN pg_catalog.pg_namespace n ON n.oid=t.typnamespace
    LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
    WHERE a.attrelid=$1::pg_catalog.regclass AND a.attnum>0 AND NOT a.attisdropped
    ORDER BY a.attnum`, [relation])).rows;
}
async function resolveTypes(db, expected) {
  const names = [...new Set(expected.map(e => {
    const t = types[e.type]; assert.ok(t, 'UNREVIEWED_EXPECTED_TYPE');
    return quote(t.schema) + '.' + quote(t.name);
  }))];
  const out = [];
  for (const fullyQualified of names) {
    const rows = (await db.query(`SELECT t.oid::text type_oid,n.oid::text type_schema_oid,
      n.nspname type_schema,t.typname type_name FROM pg_catalog.pg_type t
      JOIN pg_catalog.pg_namespace n ON n.oid=t.typnamespace
      WHERE t.oid=pg_catalog.to_regtype($1)::oid`, [fullyQualified])).rows;
    assert.equal(rows.length, 1, 'TYPE_RESOLUTION_MISSING');
    out.push({ fully_qualified: fullyQualified, ...rows[0] });
  }
  return out;
}
async function verifyColumns(db, relation, expected) {
  const columns = await collectColumns(db, relation);
  const resolved = await resolveTypes(db, expected);
  return { ...assertColumns(expected, columns, resolved), typedColumns: observedShape(columns) };
}
module.exports = { expectedShape, observedShape, assertColumns, collectColumns, resolveTypes, verifyColumns };
