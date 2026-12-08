/** TEST ONLY. Exact allowlist reviewed against the installed Prisma compiler.
 * No normalization, comment removal, generic SELECT grammar or learned patterns.
 * Unknown SQL/params NEVER pass. Not an application authorization mechanism. */
import { createHash } from 'node:crypto';

export const SNAPSHOT_SQL = "SELECT current_setting('transaction_isolation') AS aislamiento, current_setting('transaction_read_only') AS solo_lectura, current_database() AS database, (SELECT oid::int FROM pg_catalog.pg_database WHERE datname=current_database()) AS oid";
type Role = 'cut' | 'anchor' | 'user' | 'space' | 'type' | 'limit' | 'offset';
type Shape = { name: string; sql: string; roles: Role[]; tables: string[]; page: boolean };
const shapes: Shape[] = [];
const add = (name: string, sql: string, roles: Role[], tables: string[] = [], page = false) => shapes.push({ name, sql, roles, tables, page });
add('stock.users', 'SELECT COUNT(*) AS "_count$_all" FROM (SELECT "public"."usuarios"."id" FROM "public"."usuarios" WHERE "public"."usuarios"."creadoEn" <= $1 OFFSET $2) AS "sub"', ['cut', 'offset'], ['usuarios']);
add('stock.spaces', 'SELECT COUNT(*) AS "_count$_all", "public"."espacios_de_trabajo"."esPersonal" FROM "public"."espacios_de_trabajo" WHERE "public"."espacios_de_trabajo"."creadoEn" <= $1 GROUP BY "public"."espacios_de_trabajo"."esPersonal" OFFSET $2', ['cut', 'offset'], ['espacios_de_trabajo']);
add('stock.projects', 'SELECT COUNT(*) AS "_count$_all", "public"."proyectos"."archivado", "public"."proyectos"."esBandejaDeEntrada" FROM "public"."proyectos" WHERE ("public"."proyectos"."eliminadoEn" IS NULL AND "public"."proyectos"."creadoEn" <= $1) GROUP BY "public"."proyectos"."archivado", "public"."proyectos"."esBandejaDeEntrada" OFFSET $2', ['cut', 'offset'], ['proyectos']);
for (const [category, table, relation, column] of [
  ['users', 'usuarios', 'usuarioId', 'email'], ['spaces', 'espacios_de_trabajo', 'espacioId', 'esPersonal'],
] as const) {
  const t = `"public"."${table}"`;
  const prefix = `SELECT ${t}."id", ${t}."creadoEn", ${t}."${column}", COALESCE("aggr_selection_0_Membresia"."_aggr_count_membresias", 0) AS "_aggr_count_membresias" FROM ${t} LEFT JOIN (SELECT "public"."membresias"."${relation}", COUNT(*) AS "_aggr_count_membresias" FROM "public"."membresias" WHERE 1=1 GROUP BY "public"."membresias"."${relation}") AS "aggr_selection_0_Membresia" ON (${t}."id" = "aggr_selection_0_Membresia"."${relation}") WHERE `;
  const suffix = (limit: number) => ` ORDER BY ${t}."creadoEn" ASC, ${t}."id" ASC LIMIT $${limit} OFFSET $${limit + 1}`;
  const idRole: Role = category === 'users' ? 'user' : 'space';
  add(`${category}.base`, prefix + `${t}."creadoEn" <= $1` + suffix(2), ['cut', 'limit', 'offset'], [table, 'membresias'], true);
  add(`${category}.keyset`, prefix + `(${t}."creadoEn" <= $1 AND (${t}."creadoEn" > $2 OR (${t}."creadoEn" = $3 AND ${t}."id" > $4)))` + suffix(5), ['cut', 'anchor', 'anchor', idRole, 'limit', 'offset'], [table, 'membresias'], true);
  add(`${category}.exact`, prefix + `(${t}."id" = $1 AND ${t}."creadoEn" <= $2)` + suffix(3), [idRole, 'cut', 'limit', 'offset'], [table, 'membresias'], true);
  if (category === 'spaces') {
    add('spaces.type', prefix + `(${t}."creadoEn" <= $1 AND ${t}."esPersonal" = $2)` + suffix(3), ['cut', 'type', 'limit', 'offset'], [table, 'membresias'], true);
    add('spaces.exactType', prefix + `(${t}."id" = $1 AND ${t}."creadoEn" <= $2 AND ${t}."esPersonal" = $3)` + suffix(4), ['space', 'cut', 'type', 'limit', 'offset'], [table, 'membresias'], true);
  }
}
for (const size of [1, 2]) add(`projects.page${size}`,
  `SELECT COUNT(*) AS "_count$_all", "public"."proyectos"."espacioId", "public"."proyectos"."esBandejaDeEntrada" FROM "public"."proyectos" WHERE ("public"."proyectos"."espacioId" IN (${Array.from({ length: size }, (_, i) => `$${i + 1}`).join(',')}) AND "public"."proyectos"."eliminadoEn" IS NULL) GROUP BY "public"."proyectos"."espacioId", "public"."proyectos"."esBandejaDeEntrada" OFFSET $${size + 1}`,
  [...Array<Role>(size).fill('space'), 'offset'], ['proyectos']);
for (const [name, sql] of [['transaction.begin', 'BEGIN'], ['transaction.commit', 'COMMIT'], ['transaction.rollback', 'ROLLBACK'],
  ['transaction.repeatableRead', 'SET TRANSACTION ISOLATION LEVEL REPEATABLE READ'], ['snapshot.settings', SNAPSHOT_SQL],
  ['clock.real', 'SELECT pg_catalog.clock_timestamp() AS ahora']]) add(name!, sql!, []);

export const reviewedShapes = () => shapes.map(s => ({ ...s, roles: [...s.roles], tables: [...s.tables] }));
const hash = (q: string) => createHash('sha256').update(q).digest('hex');
function utc(v: unknown): number | null {
  if (v && typeof v === 'object') {
    try {
      const n = Date.prototype.getTime.call(v); // Date real, incluso otro realm; no coercion/custom method.
      return Number.isFinite(n) && n >= Date.parse('2020-01-01T00:00:00Z') ? n : null;
    } catch { return null; }
  }
  if (typeof v !== 'string') return null;
  let iso = v;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{3})?$/.test(v)) iso = v.replace(' ', 'T') + (v.includes('.') ? 'Z' : '.000Z');
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(iso)) return null;
  const n = Date.parse(iso);
  return Number.isFinite(n) && new Date(n).toISOString() === iso && n >= Date.parse('2020-01-01T00:00:00Z') ? n : null;
}
function bind(role: Role, v: unknown) {
  if (role === 'limit') return v === '3' || v === 3;
  if (role === 'offset') return v === '0' || v === 0;
  if (role === 'cut') return utc(v) !== null;
  if (role === 'anchor') return utc(v) === Date.parse('2020-01-01T00:00:00Z') || utc(v) === Date.parse('2020-01-02T00:00:00Z');
  if (role === 'type') return typeof v === 'boolean';
  return typeof v === 'string' && (v === 'fixture_missing' || (role === 'user' ? /^fixture_u0[1-4]$/ : /^fixture_s0[1-4]$/).test(v));
}
export function inspectSql(sql: string, args: unknown) {
  const shape = shapes.find(s => s.sql === sql); // Exact full sentence, not regex ^SELECT.
  let rule = shape ? 'PASS' : 'SQL_EXACT_SHAPE';
  if (shape && (!Array.isArray(args) || args.length !== shape.roles.length)) rule = 'BIND_ARITY';
  if (shape && rule === 'PASS' && Array.isArray(args)) {
    if (!shape.roles.every((r, i) => bind(r, args[i]))) rule = 'BIND_TYPE_OR_VALUE';
    if (shape.name.endsWith('.keyset') && (utc(args[1]) !== utc(args[2]) || utc(args[1])! > utc(args[0])!)) rule = 'KEYSET_ANCHOR';
    if (shape.name.startsWith('projects.page') && new Set(args.slice(0, -1)).size !== args.length - 1) rule = 'PAGE_SCOPE_DUPLICATE';
  }
  return { pass: rule === 'PASS', rule, expected: 'exact reviewed SQL + typed fixture-only binds, take3/offset0/keyset',
    observed: rule === 'PASS' ? 'match' : 'rejected', category: shape?.name ?? 'unknown', sqlSha256: hash(sql),
    tables: shape?.tables ?? [], page: shape?.page ?? false,
    parameterMetadata: Array.isArray(args) ? args.map((v: unknown, i: number) => {
      const role = shape?.roles[i]; const valid = role && bind(role, v);
      return { index: i + 1, role: role ?? 'unknown', jsType: typeof v,
        ...(valid ? { safeValue: role === 'cut' || role === 'anchor' ? 'UTC_TIMESTAMP' : v } : { safeValue: 'REDACTED' }) };
    }) : [] };
}
export type Inspection = ReturnType<typeof inspectSql>;
export function queryObserver() {
  const counts: Record<string, number> = {};
  const statements: Inspection[] = [];
  const legacyRejections: object[] = [];
  let boundedPages = 0;
  return {
    observe(event: { query: string; params: string }) {
      let args: unknown; try { args = JSON.parse(event.params); } catch { args = null; }
      const result = inspectSql(event.query, args);
      statements.push(result); counts[result.category] = (counts[result.category] ?? 0) + 1;
      if (result.pass && result.page) boundedPages++;
      // Reproduce JUST the old defective rule, on newly observed SAFE shapes.
      if (result.pass && result.category.startsWith('users.')) {
        const limitIndex = shapes.find(s => s.sql === event.query)!.roles.indexOf('limit');
        const actual = (args as unknown[])[limitIndex];
        if (actual !== 3) legacyRejections.push({ eventIndex: statements.length, category: result.category,
          sqlSha256: result.sqlSha256, rule: 'legacy.strictNumberLimit', expected: { type: 'number', value: 3 },
          observed: { type: typeof actual, safeValue: actual }, orderMatched: true, cause: 'Prisma bigint bind is canonical string, not number' });
      }
    },
    result: () => ({ counts: { ...counts }, statements: [...statements], boundedPages,
      rejected: statements.filter(s => !s.pass), legacyRejections: [...legacyRejections],
      legacySpacesSkipped: statements.filter(s => s.pass && s.category.startsWith('spaces.')).length,
      semantics: 'Prisma events are AFTER execution, not a firewall; independent driver guard + DB read-only required' }),
  };
}
