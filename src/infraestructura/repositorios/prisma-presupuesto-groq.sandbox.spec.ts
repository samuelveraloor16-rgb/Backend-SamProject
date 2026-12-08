import { Prisma } from '@prisma/client';
import type { Client } from 'pg';
import { PrismaPresupuestoLocal } from './prisma-presupuesto-local';
import type { BaseCuota17C, TransaccionCuota17C } from './prisma-cuota-asistente-17c';
import { CuotaAgotada17C, CuotaIndisponible17C } from '../../dominio/puertos/cuota-asistente-17c.port';
import type { LimitesCuentaGroq } from '../ia/config-groq';
// Solo harness de destino fijo ya existente. No .env, arranque/DDL/cuentas/credenciales API.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { conectar, verificarDestino } = require('../../../scripts/asistente-local-sandbox.cjs') as {
  conectar(): Promise<{ client: Client }>; verificarDestino(c: Client): Promise<unknown>;
};
const suite = process.env.RUN_ASISTENTE_SANDBOX_TESTS === '1' ? describe : describe.skip;
suite('Presupuesto Groq PostgreSQL sandbox REAL sin transporte ni activación', () => {
  let owner: Client; let ids: string[]; let habilitada = false;
  const base = { consultasDia: 10, tokensUsuarioDia: 20000, tokensGlobalDia: 150000, inputPorLlamada: 1000, outputPorLlamada: 500 };
  const rates: LimitesCuentaGroq = { rpm: 1000, rpd: 10000, tpm: 1000000, tpd: 10000000, maxConcurrency: 20 };
  const db: BaseCuota17C = { $transaction: async fn => {
    const { client } = await conectar();
    try {
      await client.query('BEGIN'); await verificarDestino(client);
      const tx: TransaccionCuota17C = { $executeRaw: async (s: Prisma.Sql) => (await client.query(s.text, s.values)).rowCount ?? 0,
        $queryRaw: async <T>(s: Prisma.Sql) => (await client.query(s.text, s.values)).rows as T };
      try { const r = await fn(tx); await client.query('COMMIT'); return r; }
      catch (e) { await client.query('ROLLBACK'); throw e; }
    } finally { await client.end(); }
  } };
  const crear = (cuentaGroq = rates, limites = base) => new PrismaPresupuestoLocal(db, limites, { cuentaGroq, maxRoundtrips: 3, deadlineMs: 15000 });
  async function limpiar() {
    if (!habilitada) return;
    await owner.query('BEGIN');
    try {
      await owner.query('DELETE FROM asistente_reservas_local WHERE "usuarioId"=ANY($1::text[])', [ids]);
      await owner.query(`DELETE FROM asistente_tokens_dia_local WHERE (ambito='USUARIO' AND clave=ANY($1::text[])) OR (ambito='GLOBAL' AND clave='*')`, [ids]);
      await owner.query('DELETE FROM cuotas_asistente_diarias WHERE "usuarioId"=ANY($1::text[])', [ids]);
      await owner.query('COMMIT');
    } catch (e) { await owner.query('ROLLBACK'); throw e; }
  }
  beforeAll(async () => {
    owner = (await conectar()).client; await owner.query('SELECT pg_advisory_lock(17171731)');
    const c = await owner.query(`SELECT (SELECT count(*) FROM cuotas_asistente_diarias)::int c,
      (SELECT count(*) FROM asistente_tokens_dia_local)::int t,(SELECT count(*) FROM asistente_reservas_local)::int r`);
    expect(c.rows[0]).toEqual({ c: 0, t: 0, r: 0 });
    ids = (await owner.query('SELECT id FROM usuarios ORDER BY id LIMIT 2')).rows.map((r: { id: string }) => r.id);
    if (ids.length !== 2) throw new Error('Sandbox requiere dos identidades existentes, no se crean'); habilitada = true;
  }, 15000);
  afterEach(limpiar);
  afterAll(async () => { if (owner) { await limpiar(); await owner.query('SELECT pg_advisory_unlock(17171731)'); await owner.end(); } });
  test('race multinstancia: 12 consultas/2 actores, solo DOS por RPM6, conserva cargo tras reconstruir', async () => {
    const l = { ...rates, rpm: 6, maxConcurrency: 2 };
    const servicios = Array.from({ length: 12 }, () => crear(l));
    const r = await Promise.allSettled(servicios.map((s, i) => s.reservar(ids[i % 2]!)));
    expect(r.filter(x => x.status === 'fulfilled')).toHaveLength(2);
    for (const x of r) if (x.status === 'rejected') expect(x.reason).toBeInstanceOf(CuotaIndisponible17C);
    await expect(crear(l).reservar(ids[0]!)).rejects.toBeInstanceOf(CuotaIndisponible17C);
    const a = await crear().consumo(ids[0]!); const b = await crear().consumo(ids[1]!);
    expect(a.consultas.consumidas + b.consultas.consumidas).toBe(2);
    expect(a.tokens.cargadosOReservados + b.tokens.cargadosOReservados).toBe(9000);
  }, 30000);
  test.each(['rpm', 'rpd', 'tpm', 'tpd', 'itpm', 'otpm'] as const)('cap de cuenta %s distinto de cuota usuario, atomicidad sin cobro parcial', async k => {
    const l = { ...rates, [k]: k === 'rpm' || k === 'rpd' ? 2 : 4499 };
    await expect(crear(l).reservar(ids[0]!)).rejects.toBeInstanceOf(CuotaIndisponible17C);
    const c = await crear().consumo(ids[0]!); expect(c.consultas.consumidas).toBe(0); expect(c.tokens.cargadosOReservados).toBe(0);
  });
  test('INCIERTA conserva máximo/nullusage y cooldown finito, no bloqueo global indefinido', async () => {
    const uno = crear({ ...rates, maxConcurrency: 1 }); await uno.reservar(ids[0]!);
    await expect(crear({ ...rates, maxConcurrency: 1 }).reservar(ids[1]!)).rejects.toBeInstanceOf(CuotaIndisponible17C);
    await uno.enviarConReserva(async vigente => { vigente(); }); await uno.finalizar({ estado: 'INCIERTA' });
    await expect(crear().reservar(ids[1]!)).rejects.toBeInstanceOf(CuotaIndisponible17C);
    await owner.query(`UPDATE asistente_reservas_local SET "creadaEn"=clock_timestamp()-interval '2 days' WHERE "usuarioId"=$1`, [ids[0]]);
    await expect(crear().reservar(ids[1]!)).resolves.toBeUndefined();
    expect((await crear().consumo(ids[0]!)).tokens.totalReal).toBeNull();
    expect((await crear().consumo(ids[0]!)).tokens.cargadosOReservados).toBe(4500);
    const r = await owner.query(`SELECT estado,"inputReal","outputReal",tokens FROM asistente_reservas_local WHERE "usuarioId"=$1`, [ids[0]]);
    expect(r.rows[0]).toMatchObject({ estado: 'INCIERTA', inputReal: null, outputReal: null, tokens: '4500' });
  });
  test('lease expirado bloquea egreso, settlement tardío idempotente no devuelve máximo', async () => {
    const s = crear(); await s.reservar(ids[0]!);
    await owner.query(`UPDATE asistente_reservas_local SET "creadaEn"=clock_timestamp()-interval '16 seconds' WHERE "usuarioId"=$1`, [ids[0]]);
    const enviar = jest.fn(async () => undefined);
    await expect(s.enviarConReserva(enviar)).rejects.toBeInstanceOf(CuotaIndisponible17C);
    expect(enviar).not.toHaveBeenCalled();
    await Promise.all([s.finalizar({ estado: 'FINALIZADA', input: 1, output: 1 }), s.finalizar({ estado: 'INCIERTA' })]);
    const c = await crear().consumo(ids[0]!);
    expect(c.tokens).toMatchObject({ cargadosOReservados: 4500, totalReal: null, realesConfirmados: 0 });
  });
  test('cooldown borde24h15s y recuperación RESERVADA abandonada conservan cargo máximo', async () => {
    const s = crear(); await s.reservar(ids[0]!);
    await owner.query(`UPDATE asistente_reservas_local SET "creadaEn"=clock_timestamp()-interval '24 hours 10 seconds' WHERE "usuarioId"=$1`, [ids[0]]);
    await expect(crear().reservar(ids[1]!)).rejects.toBeInstanceOf(CuotaIndisponible17C);
    await owner.query(`UPDATE asistente_reservas_local SET "creadaEn"=clock_timestamp()-interval '24 hours 20 seconds' WHERE "usuarioId"=$1`, [ids[0]]);
    await crear().reservar(ids[1]!);
    const r = await owner.query(`SELECT estado,"inputReal","outputReal" FROM asistente_reservas_local WHERE "usuarioId"=$1`, [ids[0]]);
    expect(r.rows).toEqual([{ estado: 'INCIERTA', inputReal: null, outputReal: null }]);
    expect((await crear().consumo(ids[0]!)).tokens.cargadosOReservados).toBe(4500);
  });
  test('race cierre/egreso bajo lock nunca envía después de cierre; máximo3', async () => {
    const s = crear(); await s.reservar(ids[0]!);
    const enviar = jest.fn(async vigente => { vigente(); return 'doble'; });
    await Promise.all([s.finalizar({ estado: 'INCIERTA' }), s.enviarConReserva(enviar).catch(() => undefined)]);
    await expect(s.enviarConReserva(enviar)).rejects.toBeInstanceOf(CuotaIndisponible17C);
    expect(enviar.mock.calls.length).toBeLessThanOrEqual(1);
    const otro = crear(); await owner.query(`UPDATE asistente_reservas_local SET "creadaEn"=clock_timestamp()-interval '2 days'`);
    await otro.reservar(ids[1]!);
    await Promise.all([1, 2, 3].map(() => otro.enviarConReserva(async vigente => { vigente(); })));
    await expect(otro.enviarConReserva(enviar)).rejects.toBeInstanceOf(CuotaIndisponible17C);
  });
  test('cruce UTC conserva cargo día original y rate cooldown independiente del día', async () => {
    const s = crear(); await s.reservar(ids[0]!);
    await owner.query(`UPDATE asistente_reservas_local SET "diaUTC"="diaUTC"-1 WHERE "usuarioId"=$1`, [ids[0]]);
    await owner.query(`UPDATE asistente_tokens_dia_local SET "diaUTC"="diaUTC"-1`);
    await s.finalizar({ estado: 'INCIERTA' });
    await expect(crear().reservar(ids[1]!)).rejects.toBeInstanceOf(CuotaIndisponible17C);
    await owner.query(`UPDATE asistente_reservas_local SET "creadaEn"=clock_timestamp()-interval '2 days' WHERE "usuarioId"=$1`, [ids[0]]);
    await crear().reservar(ids[1]!);
    const r = await owner.query(`SELECT tokens FROM asistente_tokens_dia_local WHERE ambito='USUARIO' AND clave=$1`, [ids[0]]);
    expect(r.rows).toEqual([{ tokens: '4500' }]);
  });
  test('carrera CANCELADA/egreso no devuelve tokens después de iniciar envío', async () => {
    const s = crear(); await s.reservar(ids[0]!);
    let enviada = false;
    await Promise.allSettled([
      s.enviarConReserva(async vigente => { vigente(); enviada = true; }),
      s.finalizar({ estado: 'CANCELADA' }),
    ]);
    const r = await owner.query(`SELECT estado FROM asistente_reservas_local WHERE "usuarioId"=$1`, [ids[0]]);
    const c = await crear().consumo(ids[0]!);
    if (enviada) { expect(r.rows[0].estado).not.toBe('CANCELADA'); expect(c.tokens.cargadosOReservados).toBe(4500); }
    else { expect(r.rows[0].estado).toBe('CANCELADA'); expect(c.tokens.cargadosOReservados).toBe(0); }
  });
  test('proceso demorado no recupera lease monotónico aunque fila DB parezca reciente', async () => {
    const s = new PrismaPresupuestoLocal(db, base, { cuentaGroq: rates, maxRoundtrips: 3, deadlineMs: 1 });
    await s.reservar(ids[0]!);
    await new Promise<void>(resolve => setTimeout(resolve, 5));
    const enviar = jest.fn(async () => undefined);
    await expect(s.enviarConReserva(enviar)).rejects.toBeInstanceOf(CuotaIndisponible17C);
    expect(enviar).not.toHaveBeenCalled();
    await s.finalizar({ estado: 'FINALIZADA', input: 1, output: 1 });
    expect((await crear().consumo(ids[0]!)).tokens.cargadosOReservados).toBe(4500);
  });
  test('10 consultas UTC, consumo propio coherente, consultas nunca reembolsadas', async () => {
    const l = { ...base, inputPorLlamada: 1, outputPorLlamada: 1 };
    for (let i = 0; i < 10; i++) { const s = crear(rates, l); await s.reservar(ids[0]!); await s.finalizar({ estado: 'FINALIZADA', input: 1, output: 1 }); }
    await expect(crear(rates, l).reservar(ids[0]!)).rejects.toBeInstanceOf(CuotaAgotada17C);
    const c = await crear(rates, l).consumo(ids[0]!); expect(c.consultas).toEqual({ limite: 10, consumidas: 10, saldoEfectivo: 0 });
    expect(c.tokens.realesConfirmados).toBe(20); expect(c.tokens.totalReal).toBe(20);
    expect((await crear(rates, l).consumo(ids[1]!)).consultas.consumidas).toBe(0);
    expect(c.porInvocacion).toMatchObject({ maxProviderRoundtrips: 3, deadlineMs: 15000 });
  }, 30000);
  test('20k usuario con reserva4500 permite4 y no5; consumo real solo usage confirmado', async () => {
    for (let i = 0; i < 4; i++) await crear().reservar(ids[0]!);
    await expect(crear().reservar(ids[0]!)).rejects.toBeInstanceOf(CuotaAgotada17C);
    const c = await crear().consumo(ids[0]!); expect(c.tokens.cargadosOReservados).toBe(18000);
    expect(c.tokens.totalReal).toBeNull(); expect(c.consultas.saldoEfectivo).toBe(0);
  });
  test.each([145500, 145501])('cap global150k borde %i usa commit atómico', async cargado => {
    await owner.query(`INSERT INTO asistente_tokens_dia_local(ambito,clave,"diaUTC",tokens) VALUES('GLOBAL','*',(clock_timestamp() AT TIME ZONE 'UTC')::date,$1)`, [cargado]);
    if (cargado === 145500) { await crear().reservar(ids[0]!); expect((await crear().consumo(ids[0]!)).consultas.consumidas).toBe(1); }
    else { await expect(crear().reservar(ids[0]!)).rejects.toBeInstanceOf(CuotaAgotada17C); expect((await crear().consumo(ids[0]!)).consultas.consumidas).toBe(0); }
    expect((await crear().consumo(ids[1]!)).consultas.saldoEfectivo).toBe(0);
  });
});
