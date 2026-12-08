import { Prisma } from '@prisma/client';
import type { Client } from 'pg';
import { PrismaPresupuestoLocal } from './prisma-presupuesto-local';
import { reservaCuotaSql17C, type BaseCuota17C, type TransaccionCuota17C } from './prisma-cuota-asistente-17c';
import { CuotaAgotada17C } from '../../dominio/puertos/cuota-asistente-17c.port';
// Importa SOLO preflight con destino fijo, nunca arranca/para PG ni expone credenciales.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { conectar } = require('../../../scripts/asistente-local-sandbox.cjs') as { conectar(): Promise<{ client: Client; identity: unknown }> };
const suite = process.env.RUN_ASISTENTE_SANDBOX_TESTS === '1' ? describe : describe.skip;
suite('PostgreSQL REAL identidad 55432/OID24577/sysid7714437010241724400', () => {
  const limites = { consultasDia: 3, tokensUsuarioDia: 18, tokensGlobalDia: 24, inputPorLlamada: 1, outputPorLlamada: 1 };
  const clients: Client[] = []; let owner: Client; let ids: string[];
  const db: BaseCuota17C = { $transaction: async fn => {
    const { client } = await conectar(); clients.push(client);
    try {
      await client.query('BEGIN');
      const tx: TransaccionCuota17C = {
        $executeRaw: async (sql: Prisma.Sql) => (await client.query(sql.text, sql.values)).rowCount ?? 0,
        $queryRaw: async <T>(sql: Prisma.Sql) => (await client.query(sql.text, sql.values)).rows as T,
      };
      try { const r = await fn(tx); await client.query('COMMIT'); return r; }
      catch (e) { await client.query('ROLLBACK'); throw e; }
    } finally { await client.end(); }
  } };
  beforeAll(async () => {
    owner = (await conectar()).client;
    // Lock de harness, NO locks ni cambios de cuentas. Exigir tablas vacías antes de tocar cuotas.
    await owner.query('SELECT pg_advisory_lock(17171731)');
    const counts = await owner.query(`SELECT (SELECT count(*) FROM cuotas_asistente_diarias)::int c,
      (SELECT count(*) FROM asistente_tokens_dia_local)::int t,(SELECT count(*) FROM asistente_reservas_local)::int r`);
    expect(counts.rows[0]).toEqual({ c: 0, t: 0, r: 0 });
    ids = (await owner.query('SELECT id FROM usuarios ORDER BY id LIMIT 2')).rows.map((r: { id: string }) => r.id);
    if (ids.length < 2) throw new Error('BLOQUEADO: dos cuentas existentes necesarias; no se crean cuentas');
  }, 15000);
  afterAll(async () => {
    if (owner) {
      // Únicamente artefactos del harness en tablas vacías al inicio. Nada de negocio/cuentas.
      if (ids?.length === 2) {
        await owner.query('BEGIN');
        await owner.query('DELETE FROM asistente_reservas_local WHERE "usuarioId"=ANY($1::text[])', [ids]);
        await owner.query(`DELETE FROM asistente_tokens_dia_local WHERE (ambito='USUARIO' AND clave=ANY($1::text[])) OR (ambito='GLOBAL' AND clave='*')`, [ids]);
        await owner.query('DELETE FROM cuotas_asistente_diarias WHERE "usuarioId"=ANY($1::text[])', [ids]);
        await owner.query('COMMIT');
      }
      await owner.query('SELECT pg_advisory_unlock(17171731)'); await owner.end();
    }
  });
  test('race 12 reservas: user3/global4, reinicio lógico, finalización y saldo propio UTC', async () => {
    const cuotas = Array.from({ length: 12 }, () => new PrismaPresupuestoLocal(db, limites));
    const r = await Promise.allSettled(cuotas.map(c => c.reservar(ids[0]!)));
    expect(r.filter(x => x.status === 'fulfilled')).toHaveLength(3);
    for (const x of r) if (x.status === 'rejected') expect(x.reason).toBeInstanceOf(CuotaAgotada17C);
    const fresh = new PrismaPresupuestoLocal(db, limites);
    await expect(fresh.reservar(ids[0]!)).rejects.toBeInstanceOf(CuotaAgotada17C);
    const otra = new PrismaPresupuestoLocal(db, limites); await otra.reservar(ids[1]!);
    await expect(new PrismaPresupuestoLocal(db, limites).reservar(ids[1]!)).rejects.toBeInstanceOf(CuotaAgotada17C);
    const a = await otra.consumo(ids[0]!); const b = await otra.consumo(ids[1]!);
    expect(a.consultas.consumidas).toBe(3); expect(b.consultas.consumidas).toBe(1);
    expect(b.consultas.saldoEfectivo).toBe(0); expect(b.tokens.incertidumbre).toBe(true);
    const dia = await owner.query(`SELECT (clock_timestamp() AT TIME ZONE 'UTC')::date::text dia`);
    expect(b.diaUTC).toBe(dia.rows[0].dia); expect(b.refillEn.endsWith('T00:00:00.000Z')).toBe(true);
    await otra.finalizar({ estado: 'CANCELADA' }); await otra.finalizar({ estado: 'CANCELADA' });
    const nueva = new PrismaPresupuestoLocal(db, limites); await nueva.reservar(ids[1]!);
    await nueva.finalizar({ estado: 'FINALIZADA', input: 1, output: 1 });
    await nueva.finalizar({ estado: 'CANCELADA' });
    const despues = await nueva.consumo(ids[1]!);
    expect(despues.tokens.cargadosOReservados).toBe(2); expect(despues.consultas.consumidas).toBe(2);
    expect(despues.tokens.incertidumbre).toBe(false);
    // Otras reservas sin finalizar conservan cargo máximo tras reconstrucción del servicio.
    expect((await nueva.consumo(ids[0]!)).tokens.cargadosOReservados).toBe(18);
    expect(JSON.stringify(despues)).not.toContain(ids[0]!);
  }, 30000);
  test('día anterior no reduce saldo UTC nuevo; INCIERTA no libera y no hay refund repetido', async () => {
    await owner.query('BEGIN');
    for (const table of ['cuotas_asistente_diarias', 'asistente_tokens_dia_local', 'asistente_reservas_local']) {
      await owner.query(`UPDATE "${table}" SET "diaUTC"="diaUTC"-1`);
    }
    await owner.query('COMMIT');
    const servicio = new PrismaPresupuestoLocal(db, limites);
    expect((await servicio.consumo(ids[0]!)).consultas).toEqual({ limite: 3, consumidas: 0, saldoEfectivo: 3 });
    await servicio.reservar(ids[0]!); await servicio.finalizar({ estado: 'INCIERTA' });
    await servicio.finalizar({ estado: 'CANCELADA' });
    const actual = await new PrismaPresupuestoLocal(db, limites).consumo(ids[0]!);
    expect(actual.tokens.cargadosOReservados).toBe(6); expect(actual.tokens.incertidumbre).toBe(true);
    expect(actual.consultas.consumidas).toBe(1);
  });
  test('instante único conserva UTC y separa ambos lados de medianoche en cuota17C SQL real', async () => {
    for (const instante of [new Date('2000-01-01T23:59:59.999Z'), new Date('2000-01-02T00:00:00.000Z')]) {
      await db.$transaction(async tx => {
        const rows = await tx.$queryRaw<Array<{ admitida: boolean; retryAfterSegundos: number }>>(reservaCuotaSql17C(ids[0]!, 3, instante));
        expect(rows[0]?.admitida).toBe(true);
        expect(rows[0]?.retryAfterSegundos).toBe(instante.getUTCHours() === 23 ? 1 : 86400);
      }, { maxWait: 1000, timeout: 3000, isolationLevel: 'ReadCommitted' });
    }
    const rows = await owner.query(`SELECT "diaUTC"::text dia,consumidas FROM cuotas_asistente_diarias
      WHERE "usuarioId"=$1 AND "diaUTC" IN ('2000-01-01','2000-01-02') ORDER BY "diaUTC"`, [ids[0]]);
    expect(rows.rows).toEqual([{ dia: '2000-01-01', consumidas: 1 }, { dia: '2000-01-02', consumidas: 1 }]);
  });
  test('race entre DOS usuarios comparte cap global; intento de egreso impide cancel/refund', async () => {
    const servicios = Array.from({ length: 12 }, () => new PrismaPresupuestoLocal(db, limites));
    const r = await Promise.allSettled(servicios.map((s, i) => s.reservar(ids[i % 2]!)));
    expect(r.filter(x => x.status === 'fulfilled')).toHaveLength(3); // una reserva incierta ya ocupa6.
    const i = r.findIndex(x => x.status === 'fulfilled'); const admitida = servicios[i]!;
    admitida.marcarEnvio(); await expect(admitida.finalizar({ estado: 'CANCELADA' })).rejects.toThrow();
    await admitida.finalizar({ estado: 'INCIERTA' });
    const a = await admitida.consumo(ids[0]!); const b = await admitida.consumo(ids[1]!);
    expect(a.consultas.consumidas + b.consultas.consumidas).toBe(4);
    expect(a.consultas.consumidas).toBeLessThanOrEqual(3); expect(b.consultas.consumidas).toBeLessThanOrEqual(3);
    expect(a.tokens.cargadosOReservados + b.tokens.cargadosOReservados).toBe(24);
    expect(a.consultas.saldoEfectivo).toBe(0); expect(b.consultas.saldoEfectivo).toBe(0);
  }, 30000);
});
