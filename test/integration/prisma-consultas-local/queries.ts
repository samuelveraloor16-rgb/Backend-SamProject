/** SOLO runner local de repositorio. No provider Nest, auth, HTTP o exports a src. */
import { randomBytes } from 'node:crypto';
import type { PrismaClient, Prisma } from '../../../.artifacts/operacion-global-prisma/client';
import { PrismaConsultasOperacionGlobal } from '../../../src/infraestructura/operacion-global/prisma-consultas-operacion-global';
import { ProteccionConsultasGlobal } from '../../../src/infraestructura/operacion-global/proteccion-consultas-global';
import { RelojBdGlobal } from '../../../src/infraestructura/operacion-global/reloj-bd-global';
import type { CorteDirectorioGlobal, EspacioDirectorioGlobal, UsuarioDirectorioGlobal, PaginaInternaGlobal } from '../../../src/dominio/operacion-global/consultas-globales';
import { queryObserver } from './sql-policy';
export { queryObserver } from './sql-policy';

// EXPECTED independiente, declarado ANTES de toda lectura; solo dataset IDs/conteos.
export const EXPECTED = Object.freeze({
  stock: { usuariosRegistrados: 4, espaciosExistentes: 4, espaciosPersonales: 2, espaciosEquipo: 2,
    proyectosActivos: 2, proyectosArchivados: 2, bandejasExistentes: 3, bandejasActivas: 2, bandejasArchivadas: 1 },
  users: [
    { mockDatasetId: 'fixture_u01', emailMascarado: '***@***', totalEspacios: 2 },
    { mockDatasetId: 'fixture_u02', emailMascarado: '***@***', totalEspacios: 2 },
    { mockDatasetId: 'fixture_u03', emailMascarado: '***@***', totalEspacios: 2 },
    { mockDatasetId: 'fixture_u04', emailMascarado: '***@***', totalEspacios: 0 },
  ],
  spaces: [
    { mockDatasetId: 'fixture_s01', esPersonal: true, totalMiembros: 1, totalProyectosOrdinarios: 1, totalBandejas: 1 },
    { mockDatasetId: 'fixture_s02', esPersonal: true, totalMiembros: 1, totalProyectosOrdinarios: 1, totalBandejas: 1 },
    { mockDatasetId: 'fixture_s03', esPersonal: false, totalMiembros: 3, totalProyectosOrdinarios: 2, totalBandejas: 1 },
    { mockDatasetId: 'fixture_s04', esPersonal: false, totalMiembros: 1, totalProyectosOrdinarios: 0, totalBandejas: 0 },
  ],
  fixtureCounts: { usuarios: 4, espacios: 4, membresias: 6, proyectos: 9 },
});
function check(v: unknown, field: string): asserts v {
  if (!v) throw Object.assign(new Error('QUERY_FIXTURE_COMPARISON_FAILED'), { safe: { field, expected: 'fixture assertion PASS', observed: 'FAIL' } });
}
const canonical = (v: unknown): unknown => Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object'
  ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, canonical(x)])) : v;
const equal = (a: unknown, b: unknown, field: string) => check(JSON.stringify(canonical(a)) === JSON.stringify(canonical(b)), field);

export async function runQueries(prisma: PrismaClient, observer: ReturnType<typeof queryObserver>, target: { database: string; oid: number },
  persist: (comparison: { label: string; expected: unknown; observed: unknown; pass: boolean }) => void = () => {}) {
  const key = randomBytes(32);
  const protection = new ProteccionConsultasGlobal({ activa: 'fixture_ram_only', claves: [{ id: 'fixture_ram_only', material: key }] });
  key.fill(0);
  await protection.verificarDisponibilidad();
  const realClock = new RelojBdGlobal();
  let isolationChecked = 0;
  const clock = { async ahora(tx: Prisma.TransactionClient) {
    const settings = await tx.$queryRaw<{ aislamiento: string; solo_lectura: string; database: string; oid: number }[]>`SELECT current_setting('transaction_isolation') AS aislamiento, current_setting('transaction_read_only') AS solo_lectura, current_database() AS database, (SELECT oid::int FROM pg_catalog.pg_database WHERE datname=current_database()) AS oid`;
    equal(settings, [{ aislamiento: 'repeatable read', solo_lectura: 'on', database: target.database, oid: target.oid }], 'database.snapshotSettingsAndNewTarget');
    isolationChecked++;
    return realClock.ahora(tx); // Adaptador REAL, mismo TX, no reloj fixture/local.
  } };
  const adapter = new PrismaConsultasOperacionGlobal(prisma, clock, protection);
  const comparisons: { label: string; expected: unknown; observed: unknown; pass: true }[] = [];
  const record = (label: string, observed: unknown, expected: unknown) => {
    const pass = JSON.stringify(canonical(observed)) === JSON.stringify(canonical(expected));
    persist({ label, expected, observed, pass }); // Antes de assert/retorno/COMMIT.
    equal(observed, expected, label); comparisons.push({ label, expected, observed, pass: true });
  };
  const normalizeUsers = async (rows: readonly UsuarioDirectorioGlobal[]) => Promise.all(rows.map(async row => {
    equal(Object.keys(row).sort(), ['emailMascarado', 'referencia', 'totalEspacios'], 'users.exactFields');
    equal(row.emailMascarado, '***@***', 'users.maskBeforePersistence');
    check(row.referencia.startsWith('gr1.') && !row.referencia.includes('fixture_u'), 'users.opaqueReference');
    const id = await protection.idDesdeReferencia('USUARIO', row.referencia);
    check(id && EXPECTED.users.some(u => u.mockDatasetId === id), 'users.fixtureOnly');
    return { mockDatasetId: id, emailMascarado: row.emailMascarado, totalEspacios: row.totalEspacios };
  }));
  const normalizeSpaces = async (rows: readonly EspacioDirectorioGlobal[]) => Promise.all(rows.map(async row => {
    equal(Object.keys(row).sort(), ['esPersonal', 'referencia', 'totalBandejas', 'totalMiembros', 'totalProyectosOrdinarios'], 'spaces.exactFields');
    check(row.referencia.startsWith('gr1.') && !row.referencia.includes('fixture_s'), 'spaces.opaqueReference');
    const id = await protection.idDesdeReferencia('ESPACIO', row.referencia);
    check(id && EXPECTED.spaces.some(s => s.mockDatasetId === id), 'spaces.fixtureOnly');
    return { mockDatasetId: id, esPersonal: row.esPersonal, totalMiembros: row.totalMiembros,
      totalProyectosOrdinarios: row.totalProyectosOrdinarios, totalBandejas: row.totalBandejas };
  }));
  let asOf: string | undefined;
  await adapter.enInstantanea(async tx => {
    asOf = tx.ahora.toISOString();
    check(tx.ahora > new Date('2020-01-02T00:00:00.000Z'), 'database.clockAfterFixture');
    const corte = (idExacto: string | null = null): CorteDirectorioGlobal => ({ limite: 2, corte: tx.ahora, despues: null, idExacto });
    record('stock.initial', await tx.resumen(), EXPECTED.stock);
    async function page<T>(label: string, value: PaginaInternaGlobal<T>, normalize: (rows: readonly T[]) => Promise<unknown>, expected: unknown, next: string | null) {
      record(label, await normalize(value.datos), expected);
      equal(value.siguiente?.id ?? null, next, `${label}.next`);
      if (value.siguiente) equal(value.siguiente.creadoEn.toISOString(), '2020-01-01T00:00:00.000Z', `${label}.tieDate`);
      record(`${label}.hasNext`, value.siguiente !== null, next !== null);
    }
    const u1 = await tx.usuarios(corte());
    await page('users.page1', u1, normalizeUsers, EXPECTED.users.slice(0, 2), 'fixture_u02');
    const u2 = await tx.usuarios({ ...corte(), despues: u1.siguiente });
    await page('users.page2', u2, normalizeUsers, EXPECTED.users.slice(2), null);
    record('users.noDuplicates', new Set((await normalizeUsers([...u1.datos, ...u2.datos])).map(r => r.mockDatasetId)).size, 4);
    await page('users.afterEnd', await tx.usuarios({ ...corte(), despues: { id: 'fixture_u04', creadoEn: new Date('2020-01-02T00:00:00Z') } }), normalizeUsers, [], null);
    // Referencia cifrada REAL en RAM resuelta antes del filtro ID exacto; no auth.
    const userRef = await protection.referencia('USUARIO', 'fixture_u03');
    await page('users.referenceExact', await tx.usuarios(corte(await protection.idDesdeReferencia('USUARIO', userRef))), normalizeUsers, [EXPECTED.users[2]], null);
    await page('users.missing', await tx.usuarios(corte('fixture_missing')), normalizeUsers, [], null);
    const early = { ...corte(), corte: new Date('2020-01-01T00:00:00Z') };
    const ue1 = await tx.usuarios(early);
    await page('users.cut.page1', ue1, normalizeUsers, EXPECTED.users.slice(0, 2), 'fixture_u02');
    await page('users.cut.page2', await tx.usuarios({ ...early, despues: ue1.siguiente }), normalizeUsers, [EXPECTED.users[2]], null);

    const s1 = await tx.espacios(corte(), null);
    await page('spaces.page1', s1, normalizeSpaces, EXPECTED.spaces.slice(0, 2), 'fixture_s02');
    const s2 = await tx.espacios({ ...corte(), despues: s1.siguiente }, null);
    await page('spaces.page2', s2, normalizeSpaces, EXPECTED.spaces.slice(2), null);
    record('spaces.noDuplicates', new Set((await normalizeSpaces([...s1.datos, ...s2.datos])).map(r => r.mockDatasetId)).size, 4);
    await page('spaces.personal', await tx.espacios(corte(), true), normalizeSpaces, EXPECTED.spaces.slice(0, 2), null);
    await page('spaces.teamFalse', await tx.espacios(corte(), false), normalizeSpaces, EXPECTED.spaces.slice(2), null);
    const spaceRef = await protection.referencia('ESPACIO', 'fixture_s03');
    const exact = corte(await protection.idDesdeReferencia('ESPACIO', spaceRef));
    await page('spaces.referenceExactAndFalse', await tx.espacios(exact, false), normalizeSpaces, [EXPECTED.spaces[2]], null);
    await page('spaces.referenceWrongType', await tx.espacios(exact, true), normalizeSpaces, [], null);
    await page('spaces.missing', await tx.espacios(corte('fixture_missing'), null), normalizeSpaces, [], null);
    await page('spaces.afterEnd', await tx.espacios({ ...corte(), despues: { id: 'fixture_s04', creadoEn: new Date('2020-01-02T00:00:00Z') } }, null), normalizeSpaces, [], null);
    const se1 = await tx.espacios(early, null);
    await page('spaces.cut.page1', se1, normalizeSpaces, EXPECTED.spaces.slice(0, 2), 'fixture_s02');
    await page('spaces.cut.page2', await tx.espacios({ ...early, despues: se1.siguiente }, null), normalizeSpaces, [EXPECTED.spaces[2]], null);
    record('stock.sameSnapshotEnd', await tx.resumen(), EXPECTED.stock);
  });
  const sql = observer.result();
  equal(isolationChecked, 1, 'snapshot.count');
  equal(sql.rejected, [], 'sql.allowlistedStatements');
  // BEGIN/SET se observan en driver-guard, no en los eventos PrismaPg.
  equal(sql.counts['clock.real'], 1, 'sql.realClock');
  equal(sql.counts['transaction.commit'], 1, 'sql.commit');
  equal(sql.boundedPages, 17, 'sql.boundedPages'); // 7 usuarios + 10 espacios.
  equal(comparisons.length, 38, 'comparisons.complete');
  return { status: 'PASS_DIRECT_QUERY_ADAPTER_ONLY', asOf, fixtureCounts: EXPECTED.fixtureCounts,
    comparisons, sql, isolation: 'RepeatableRead', sessionReadOnly: true,
    authTested: false, httpTested: false, publicSessionBoundCursorTested: false, concurrentMutationTested: false };
}
