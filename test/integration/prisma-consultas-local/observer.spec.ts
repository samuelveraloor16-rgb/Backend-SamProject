import { EXPECTED } from './queries';
import { inspectSql, queryObserver, reviewedShapes } from './sql-policy';
const { capture } = require('./compiler-capture.cjs') as { capture: () => Promise<{ label: string; sql: string; args: unknown[]; argTypes: { scalarType: string }[] }[]> };
let rows: Awaited<ReturnType<typeof capture>>;
beforeAll(async () => { rows = await capture(); }); // Compilador real, driver DOBLE offline, cero sockets.
const shape = (label: string) => rows.find(r => r.label === label)!;
describe('Observador exacto + SQL compilado offline, sin PG', () => {
  it('13 formas compiladas concordantes; mismas quotes/aliases/joins/placeholders', () => {
    expect(rows).toHaveLength(13);
    for (const row of rows) expect(inspectSql(row.sql, row.args)).toMatchObject({ pass: true, category: row.label });
  });
  it.each(['users.page1', 'users.page2', 'users.afterEnd', 'users.referenceExact', 'users.missing', 'users.cut.page1', 'users.cut.page2'])('explica rechazo legitimo antiguo %s por bigint string, no orden ni transaccion', label => {
    const form = label.includes('reference') || label === 'users.missing' ? 'exact' : ['users.page1', 'users.cut.page1'].includes(label) ? 'base' : 'keyset';
    const row = shape(`users.${form}`); const o = queryObserver(); o.observe({ query: row.sql, params: JSON.stringify(row.args) });
    expect(row.argTypes.at(-2)?.scalarType).toBe('bigint');
    expect(o.result()).toMatchObject({ boundedPages: 1, rejected: [], legacyRejections: [{ rule: 'legacy.strictNumberLimit',
      expected: { type: 'number', value: 3 }, observed: { type: 'string', safeValue: '3' }, orderMatched: true }] });
  });
  it('GROUP BY anidado no oculta las paginas de espacios', () => {
    const row = shape('spaces.base'); expect(row.sql).toContain('GROUP BY "public"."membresias"');
    const o = queryObserver(); o.observe({ query: row.sql, params: JSON.stringify(row.args) });
    expect(o.result()).toMatchObject({ boundedPages: 1, rejected: [], legacySpacesSkipped: 1 });
  });
  it.each(['--anything', '/* anything */', ';COMMIT', ';DROP TABLE usuarios', ' ', '\n', '\t'])('no stripping/normalizacion ni multi-statement: %j', suffix => {
    const row = shape('users.base'); expect(inspectSql(row.sql + suffix, row.args).pass).toBe(false);
  });
  it.each([
    ['"email"', '"passwordHash"'], ['"email"', '"nombre"'], ['"public"', '"private"'],
    ['"usuarios"', '"operadores_globales"'], [' ASC', ' DESC'], [' <= ', ' >= '],
    ['LIMIT $2', 'LIMIT 3'], ['LIMIT $2', 'LIMIT $2::bigint'], ['WHERE 1=1', 'WHERE pg_notify(\'a\',\'b\') IS NULL'],
    ['LEFT JOIN', 'CROSS JOIN'], ['SELECT ', 'SELECT pg_sleep(10), '],
  ])('rechaza cambio de columna/scope/operador/funcion/clausula (%s)', (from, to) => {
    const row = shape('users.base'); expect(inspectSql(row.sql.replace(from, to), row.args).pass).toBe(false);
  });
  it.each([1000, '1000', '03', '3; DROP TABLE x', '3.0', '3x', 0, null, true])('limite variable inesperado %j', value => {
    const row = shape('users.base'); const args = [...row.args]; args[1] = value; expect(inspectSql(row.sql, args).pass).toBe(false);
  });
  it('acepta representaciones canonicas explicitas, no coercion libre', () => {
    const row = shape('users.base'); expect(inspectSql(row.sql, [row.args[0], 3, 0]).pass).toBe(true);
    expect(inspectSql(row.sql, ['2026-12-05 04:37:06', '3', '0']).pass).toBe(true);
    expect(inspectSql(row.sql, ['2026-02-30T00:00:00.000Z', '3', '0']).pass).toBe(false);
    expect(inspectSql(row.sql, [row.args[0], '3', '1']).pass).toBe(false);
    expect(inspectSql(row.sql, [...row.args, 'extra']).pass).toBe(false);
    expect(inspectSql(row.sql, row.args.slice(0, -1)).pass).toBe(false);
  });
  it('binds de ID son SOLO dataset conocido y booleanos son primitivos', () => {
    const row = shape('spaces.exactType');
    expect(inspectSql(row.sql, ['real_or_unknown_id', ...row.args.slice(1)]).pass).toBe(false);
    expect(inspectSql(row.sql, [row.args[0], row.args[1], 'false', ...row.args.slice(3)]).pass).toBe(false);
    const invalid = queryObserver(); invalid.observe({ query: row.sql, params: JSON.stringify(['secret@example.invalid', ...row.args.slice(1)]) });
    expect(JSON.stringify(invalid.result())).not.toContain('secret@example.invalid');
  });
  it('keyset fechas ligadas, corte anterior al ancla rechazado y agregacion scope sin duplicados', () => {
    const r = shape('users.keyset'); const a = [...r.args]; a[2] = '2020-01-02T00:00:00.000Z';
    expect(inspectSql(r.sql, a).pass).toBe(false);
    const p = shape('projects.page2'); expect(inspectSql(p.sql, ['fixture_s01', 'fixture_s01', '0']).pass).toBe(false);
  });
  it.each(['BEGIN', 'COMMIT', 'ROLLBACK', 'SET TRANSACTION ISOLATION LEVEL REPEATABLE READ'])('frontera readonly exacta %s permitida, extensiones no', sql => {
    expect(inspectSql(sql, []).pass).toBe(true); expect(inspectSql(sql + '; DROP TABLE x', []).pass).toBe(false);
    expect(inspectSql(sql, [1]).pass).toBe(false);
  });
  it.each(['SET TRANSACTION READ WRITE', 'SET default_transaction_read_only=off', 'PREPARE q AS SELECT 1', 'EXECUTE q',
    'SELECT pg_notify(\'x\',\'y\')', 'SELECT * INTO x FROM usuarios', 'WITH x AS (DELETE FROM usuarios RETURNING *) SELECT * FROM x'])('rechaza otras sentencias/funciones: %s', sql => {
    expect(inspectSql(sql, []).pass).toBe(false);
  });
  it('no permite SELECT generico; incluso SELECT1 no es forma aprobada', () => {
    expect(inspectSql('SELECT 1', []).pass).toBe(false);
    expect(reviewedShapes().every(s => !s.sql.includes(';') && !s.sql.includes('--') && !s.sql.includes('/*'))).toBe(true);
  });
  it('fixture EXPECTED se mantiene original', () => {
    expect(EXPECTED.fixtureCounts).toEqual({ usuarios: 4, espacios: 4, membresias: 6, proyectos: 9 });
  });
});
