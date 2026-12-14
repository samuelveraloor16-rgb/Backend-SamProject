'use strict';
const { expectedShape, assertColumns, resolveTypes, collectColumns } = require('./catalog-column-guard.cjs');
// Synthetic catalog only. No application data, DB connection, CLI or subprocess.
const expected = [
  { name: 'estado', type: '"EstadoTarea"', not_null: true, default_value: "'PENDIENTE'::\"EstadoTarea\"" },
  { name: 'fecha', type: 'timestamp(3) without time zone', not_null: false, default_value: null },
];
const resolved = [
  { fully_qualified: '"public"."EstadoTarea"', type_oid: '90001', type_schema_oid: '2200', type_schema: 'public', type_name: 'EstadoTarea' },
  { fully_qualified: '"pg_catalog"."timestamp"', type_oid: '1114', type_schema_oid: '11', type_schema: 'pg_catalog', type_name: 'timestamp' },
];
const fixture = () => expectedShape(expected, resolved);
it('accepts identical OID/full-qualified identity despite display-only regtype spelling', () => {
  const a = fixture(); a[0].type = 'public."EstadoTarea"';
  expect(assertColumns(expected, a, resolved).columns).toBe(2);
  a[0].type = '"EstadoTarea"';
  expect(assertColumns(expected, a, resolved).columns).toBe(2);
  expect(a[0].default_type_oids).toEqual(['90001']);
});
it.each([
  ['same name, different type OID', a => { a[0].type_oid = '90002'; }],
  ['same name, different schema OID', a => { a[0].type_schema_oid = '99000'; }],
  ['homonym in another namespace', a => { a[0].type_schema = 'otro'; }],
  ['another actual type', a => { a[0].type_name = 'OtraTarea'; }],
  ['different default', a => { a[0].default_value = "'HECHA'::public.\"EstadoTarea\""; }],
  ['default casts to a shadow type', a => { a[0].default_type_oids = ['90002']; }],
  ['precision drift', a => { a[1].typmod = 6; }],
  ['nullability drift', a => { a[0].not_null = false; }],
  ['column rename', a => { a[0].name = 'otro'; }],
  ['column reorder', a => { a.reverse(); }],
  ['missing column', a => { a.pop(); }],
  ['additional column', a => { a.push({ ...a[0], name: 'extra' }); }],
])('rejects real drift: %s', (_label, mutate) => {
  const a = fixture(); mutate(a);
  expect(() => assertColumns(expected, a, resolved)).toThrow('SEMANTIC_COLUMN_DRIFT');
});
it('rejects unresolved or unreviewed expected metadata rather than guessing', () => {
  expect(() => expectedShape(expected, [])).toThrow('TYPE_RESOLUTION_MISSING');
  expect(() => expectedShape([{ ...expected[0], type: 'otro."EstadoTarea"' }], resolved)).toThrow('UNREVIEWED_EXPECTED_TYPE');
  expect(() => expectedShape([{ ...expected[0], default_value: "'X'::text" }], resolved)).toThrow('UNREVIEWED_EXPECTED_DEFAULT');
  expect(() => expectedShape(expected, [{ ...resolved[0], type_schema: 'otro' }, resolved[1]])).toThrow('RESOLVED_SCHEMA_MISMATCH');
});
it('resolves only parameterized full-qualified names, without evaluating expressions', async () => {
  const db = { query: jest.fn(async (_sql, args) => ({ rows: [resolved.find(r => r.fully_qualified === args[0])] })) };
  expect(await resolveTypes(db, expected)).toEqual(resolved);
  expect(db.query.mock.calls.map(c => c[1][0])).toEqual(resolved.map(r => r.fully_qualified));
  expect(db.query.mock.calls.every(c => c[0].includes('to_regtype($1)'))).toBe(true);
});
it('collects canonical defaults and identities from catalog only inside the transaction', async () => {
  const db = { query: jest.fn().mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: fixture() }) };
  expect(await collectColumns(db, 'public.tareas')).toEqual(fixture());
  expect(db.query.mock.calls[0][1]).toEqual(['search_path', 'pg_catalog']);
  expect(db.query.mock.calls[1][1]).toEqual(['public.tareas']);
  expect(db.query.mock.calls[1][0]).toContain('FROM pg_catalog.pg_attribute');
});
