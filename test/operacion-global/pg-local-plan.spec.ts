import fs from 'node:fs';
import path from 'node:path';
// CJS SOLO parser/hash: ningun import de Prisma/pg/runner.
const parser = require('../../scripts/global-pg-local-plan.cjs') as {
  inspect(fragment: string, sql: string): unknown;
  main(args: string[]): Record<string, unknown>;
};
const root = path.resolve(__dirname, '../..');
const fragment = fs.readFileSync(path.join(root, 'prisma/ensayo-pg-local.prisma'), 'utf8');
const sql = fs.readFileSync(path.join(root, 'docs/borradores/PG_LOCAL_BARRERA_v1.NO_EJECUTAR.sql'), 'utf8');

describe('Inventario offline PG local, delta exacto respecto de baseline7 v2', () => {
  it('cliente generado es copia AISLADA base+fragmento; schema fuente conserva baseline7', () => {
    const base = fs.readFileSync(path.join(root, 'prisma/schema.prisma'), 'utf8');
    const generatedRoot = path.join(root, '.artifacts/operacion-global-pg-local-prisma');
    const expected = base.replace('generator client {\n  provider = "prisma-client-js"\n}',
      'generator client {\n  provider = "prisma-client-js"\n  output = "./client"\n}') + '\n' + fragment;
    expect(fs.readFileSync(path.join(generatedRoot, 'schema.prisma'), 'utf8')).toBe(expected);
    const canonical = (s: string) => [...s.replace(/\/\/[^\n]*/g, '').matchAll(/\b(model|enum|datasource)\s+(\w+)\s*\{([^}]+)\}/g)]
      .map(m => ({ kind: m[1], name: m[2], lines: m[3]!.split('\n').map(l => l.replace(/\s+/g, '')).filter(Boolean) }))
      .map(m => ({ ...m, lines: m.kind === 'enum' ? m.lines : m.lines.sort() })).sort((a, b) => a.name!.localeCompare(b.name!));
    expect(canonical(fs.readFileSync(path.join(generatedRoot, 'client/schema.prisma'), 'utf8'))).toEqual(canonical(expected));
    expect(base).not.toContain('model GateEnsayoPgLocal');
  });
  it('modelos/columnas/enums/PK/unique/FK/indices/CHECK se comparan sin conectar', () => {
    expect(() => parser.inspect(fragment, sql)).not.toThrow();
    expect(parser.main(['plan'])).toMatchObject({ modelosGlobales: 9, modelosNuevos: 2, columnasNuevas: 19, indicesNuevos: 7, fksNuevas: 2, checksNuevos: 7, runImplementado: false });
  });
  it.each([
    ['columna', '"gateId" INTEGER NOT NULL', '"gateId" TEXT NOT NULL'],
    ['null', '"secuencia" INTEGER NOT NULL', '"secuencia" INTEGER'],
    ['enum', "'PREPARADA', 'CONFIRMADA'", "'PREPARADA', 'INVENTADA'"],
    ['check', '"id" = 1 AND', '"id" = 2 AND'],
    ['FK', 'ON DELETE RESTRICT', 'ON DELETE CASCADE'],
    ['index', 'CREATE UNIQUE INDEX "gate_ensayo_pg_local_epoch_key"', 'CREATE INDEX "gate_ensayo_pg_local_epoch_key"'],
    ['frontera', 'BEGIN;', ''],
  ])('mutacion %s es STOP, no ignorar clausulas desconocidas', (_nombre, antes, despues) => {
    expect(sql).toContain(antes!); expect(() => parser.inspect(fragment, sql.replace(antes!, despues!))).toThrow();
  });
  it('default inerte; run/exercise/config NTFS/SQL no implementados se rechazan', () => {
    expect(parser.main([])).toMatchObject({ status: 'NO_OP', runImplementado: false });
    for (const fase of ['run', 'exercise', 'apply', 'prepare', '--config']) expect(() => parser.main([fase])).toThrow();
  });
});
