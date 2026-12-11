import { PrismaPresupuestoLocal } from './prisma-presupuesto-local';
import type { BaseCuota17C } from './prisma-cuota-asistente-17c';

describe('Consumo híbrido: snapshot de cuota local separado de admisión remota, SQL DOBLE', () => {
  const limites = { consultasDia: 10, tokensUsuarioDia: 20000, tokensGlobalDia: 150000, inputPorLlamada: 2150, outputPorLlamada: 500 };
  const cuenta = { rpm: 30, rpd: 1000, tpm: 8000, tpd: 200000, maxConcurrency: 1 };
  function escenario(cambio: { consultas?: number; usuario?: bigint; global?: bigint; egreso?: boolean;
    activas?: number; inciertas?: number; minuto?: number; dia?: number; tokensMinuto?: bigint; tokensDia?: bigint;
    cuarentenas?: number; retryAfter?: number; restriccionesSinPlazo?: number } = {}) {
    const ejecutar = jest.fn(async () => 0);
    const leer = jest.fn(async (sql: { sql: string }) => {
      if (sql.sql.includes('SELECT t AS instante')) return [{ instante: new Date('2026-12-01T12:00:00Z'), dia: '2026-12-01', refill: '2026-12-02T00:00:00.000Z', retry: 43200 }];
      if (sql.sql.includes('AS consultas')) return [{ consultas: cambio.consultas ?? 2, usuario: cambio.usuario ?? 0n,
        global: cambio.global ?? 0n, confirmados: 0n, inciertas: 0 }];
      if (sql.sql.includes('cuarentenaSegundos')) return [{ segundos: 300 }];
      if (sql.sql.includes('tokensMinuto')) return [{ minuto: 0, dia: 0, tokensMinuto: 0n, tokensDia: 0n, activas: 0, inciertas: 0,
        cuarentenas: 0, retryAfter: 0, restriccionesSinPlazo: 0, ...cambio }];
      throw new Error('SQL no esperado');
    });
    const db = { $transaction: async (fn: (tx: unknown) => unknown) => fn({ $executeRaw: ejecutar, $queryRaw: leer }) } as BaseCuota17C;
    const s = new PrismaPresupuestoLocal(db, limites, { cuentaGroq: cuenta, maxRoundtrips: 3, deadlineMs: 15000,
      porLlamada: true, egresoDisponible: () => cambio.egreso ?? true });
    return { s, ejecutar, leer };
  }
  test.each([
    [{ consultas: 10 }, 'CONSULTAS_DIARIAS'], [{ usuario: 19000n }, 'TOKENS_USUARIO'],
    [{ global: 149000n }, 'TOKENS_GLOBAL'], [{ activas: 1 }, 'CONCURRENCIA'], [{ inciertas: 1, cuarentenas: 1 }, 'CUARENTENA'],
    [{ inciertas: 1, retryAfter: 1 }, 'RETRY_AFTER_REMOTO'], [{ inciertas: 1, restriccionesSinPlazo: 1 }, 'RESTRICCION_REMOTA_SIN_PLAZO'],
    [{ minuto: 10 }, 'RPM'], [{ dia: 333 }, 'RPD'], [{ tokensMinuto: 6000n }, 'TPM'],
    [{ tokensDia: 199000n }, 'TPD'], [{ egreso: false }, 'EGRESO_DESACTIVADO'],
    [{ activas: NaN }, 'ESTADO_ADMISION_NO_VERIFICABLE'],
  ] as const)('causa %s → %s sin inferir salud proveedor', async (cambio, codigo) => {
    const c = escenario(cambio); const r = await c.s.consumo('usuario-fixture');
    expect(r.disponibilidad!.remota).toEqual({ admisible: false, motivos: [codigo] });
    expect(r.invocacionDisponible).toBe(false);
    expect(r.disponibilidad!.local).toEqual({ saldoConsultas: codigo === 'CONSULTAS_DIARIAS' ? 0 : 8,
      admisiblePorCuota: codigo !== 'CONSULTAS_DIARIAS' });
    expect(JSON.stringify(c.ejecutar.mock.calls)).not.toMatch(/INSERT|UPDATE|DELETE/);
    expect(JSON.stringify(r.disponibilidad)).not.toMatch(/usuario-fixture|19000|149000/);
  });
  test('saldoEfectivo0 remoto no deshabilita locales con cuota disponible', async () => {
    const c = escenario({ usuario: 20000n }); const r = await c.s.consumo('usuario-fixture');
    expect(r.consultas.saldoEfectivo).toBe(0); expect(r.disponibilidad!.local).toEqual({ saldoConsultas: 8, admisiblePorCuota: true });
    expect(r.disponibilidad!.alcance).toBe('ADMISION_NO_AUTORIZACION');
  });
  test('admisible remoto coincide con snapshot original sin efectos ni salud afirmada', async () => {
    const r = await escenario().s.consumo('usuario-fixture');
    expect(r.disponibilidad!.remota).toEqual({ admisible: true, motivos: [] }); expect(r.invocacionDisponible).toBe(true);
    expect(r.version).toBe('groq-por-llamada-v2'); expect(r.consultas).toEqual({ limite: 10, consumidas: 2, saldoEfectivo: 7 });
  });
  test('puede informar varios bloqueos vigentes sin elegir causa del POST pasado', async () => {
    const r = await escenario({ consultas: 10, usuario: 20000n, activas: 1, inciertas: 1, cuarentenas: 1 }).s.consumo('usuario-fixture');
    expect(r.disponibilidad!.remota.motivos).toEqual(['CONSULTAS_DIARIAS', 'TOKENS_USUARIO', 'CUARENTENA', 'CONCURRENCIA']);
  });
});
