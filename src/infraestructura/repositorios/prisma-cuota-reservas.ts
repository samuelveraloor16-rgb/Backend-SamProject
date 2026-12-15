import { Prisma } from '@prisma/client';
import { CuotaAgotada17C, CuotaIndisponible17C } from '../../dominio/puertos/cuota-asistente-17c.port';
import type { EstadoReservaCuota, ReservaLocalPort } from '../../dominio/puertos/cuota-reserva-local.port';
import { lockCuota17C, reservaCuotaSql17C, type BaseCuota17C, type TransaccionCuota17C } from './prisma-cuota-asistente-17c';

interface Reserva { estado: EstadoReservaCuota; dia: string; expirada: boolean }
const opciones = { maxWait: 1000, timeout: 3000, isolationLevel: 'ReadCommitted' } as const;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const validar = (usuario: string, id: string) => {
  if (typeof usuario !== 'string' || !usuario || usuario.length > 255 || typeof id !== 'string' || !uuid.test(id))
    throw new CuotaIndisponible17C();
};
async function bloquear(tx: TransaccionCuota17C): Promise<void> {
  await tx.$executeRaw(Prisma.sql`SET LOCAL lock_timeout = '1000ms'`);
  await tx.$executeRaw(Prisma.sql`SET LOCAL statement_timeout = '2000ms'`);
  await tx.$executeRaw(Prisma.sql`SET LOCAL synchronous_commit = on`);
  await tx.$executeRaw(lockCuota17C);
  await tx.$executeRaw(Prisma.sql`LOCK TABLE "cuotas_asistente_reservas" IN SHARE ROW EXCLUSIVE MODE`);
}
async function descontar(tx: TransaccionCuota17C, usuario: string, dia: string, cantidad: number): Promise<void> {
  if (!Number.isSafeInteger(cantidad) || cantidad < 1) throw new CuotaIndisponible17C();
  const filas = await tx.$queryRaw<Array<{ consumidas: number }>>(Prisma.sql`
    SELECT "consumidas" FROM "cuotas_asistente_diarias" WHERE "usuarioId"=${usuario} AND "diaUTC"=${dia}::date FOR UPDATE`);
  const n = filas[0]?.consumidas;
  if (filas.length !== 1 || !Number.isSafeInteger(n) || n! < cantidad) throw new CuotaIndisponible17C();
  const afectadas = n === cantidad ? await tx.$executeRaw(Prisma.sql`
    DELETE FROM "cuotas_asistente_diarias" WHERE "usuarioId"=${usuario} AND "diaUTC"=${dia}::date AND "consumidas"=${cantidad}`) :
    await tx.$executeRaw(Prisma.sql`UPDATE "cuotas_asistente_diarias" SET "consumidas"="consumidas"-${cantidad}
      WHERE "usuarioId"=${usuario} AND "diaUTC"=${dia}::date AND "consumidas" > ${cantidad}`);
  if (afectadas !== 1) throw new CuotaIndisponible17C();
}
export async function liberarReservasExpiradas(tx: TransaccionCuota17C, usuario: string, dia: string): Promise<void> {
  const filas = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    UPDATE "cuotas_asistente_reservas" SET "estado"='LIBERADA'
    WHERE "usuarioId"=${usuario} AND "diaUTC"=${dia}::date AND "estado"='RESERVADA' AND "venceEn"<=clock_timestamp()
    RETURNING "id"::text AS id`);
  if (filas.length) await descontar(tx, usuario, dia, filas.length);
}
async function leer(tx: TransaccionCuota17C, usuario: string, id: string): Promise<Reserva | null> {
  const filas = await tx.$queryRaw<Reserva[]>(Prisma.sql`SELECT "estado", "diaUTC"::text AS dia,
    ("venceEn"<=clock_timestamp()) AS expirada FROM "cuotas_asistente_reservas"
    WHERE "id"=${id}::uuid AND "usuarioId"=${usuario} FOR UPDATE`);
  if (filas.length > 1) throw new CuotaIndisponible17C();
  return filas[0] ?? null;
}

/** Ledger común de consultas. Los tokens externos conservan su liquidación independiente. */
export class PrismaCuotaReservas implements ReservaLocalPort {
  readonly modoReserva = 'LOCAL_CON_LEASE' as const;
  constructor(private readonly db: BaseCuota17C, private readonly limite = 10) {}

  async reservar(usuario: string, id: string): Promise<EstadoReservaCuota> {
    validar(usuario, id);
    try {
      const resultado = await this.db.$transaction(async tx => {
        await bloquear(tx);
        const reloj = await tx.$queryRaw<Array<{ instante: Date; dia: string }>>(Prisma.sql`
          WITH reloj AS MATERIALIZED (SELECT clock_timestamp() AS instante)
          SELECT instante, (instante AT TIME ZONE 'UTC')::date::text AS dia FROM reloj`);
        if (reloj.length !== 1 || !(reloj[0]?.instante instanceof Date) || !/^\d{4}-\d{2}-\d{2}$/.test(reloj[0].dia))
          throw new CuotaIndisponible17C();
        const { instante, dia } = reloj[0];
        await liberarReservasExpiradas(tx, usuario, dia);
        const existente = await leer(tx, usuario, id);
        if (existente) {
          if (existente.estado === 'RESERVADA' && existente.expirada) {
            const n = await tx.$executeRaw(Prisma.sql`UPDATE "cuotas_asistente_reservas" SET "estado"='LIBERADA'
              WHERE "id"=${id}::uuid AND "usuarioId"=${usuario} AND "estado"='RESERVADA'`);
            if (n !== 1) throw new CuotaIndisponible17C();
            await descontar(tx, usuario, existente.dia, 1);
            return { estado: 'LIBERADA' as const };
          }
          return { estado: existente.estado };
        }
        const cuota = await tx.$queryRaw<Array<{ admitida: boolean; retryAfterSegundos: number }>>(reservaCuotaSql17C(usuario, this.limite, instante));
        if (cuota.length !== 1 || typeof cuota[0]?.admitida !== 'boolean' || !Number.isSafeInteger(cuota[0].retryAfterSegundos) ||
            cuota[0].retryAfterSegundos < 1 || cuota[0].retryAfterSegundos > 86400)
          throw new CuotaIndisponible17C();
        if (!cuota[0].admitida) return { agotada: cuota[0].retryAfterSegundos };
        const n = await tx.$executeRaw(Prisma.sql`INSERT INTO "cuotas_asistente_reservas"
          ("id","usuarioId","diaUTC","estado","creadaEn","venceEn") VALUES
          (${id}::uuid,${usuario},${dia}::date,'RESERVADA',${instante}::timestamptz,${instante}::timestamptz + interval '30 seconds')`);
        if (n !== 1) throw new CuotaIndisponible17C();
        return { estado: 'RESERVADA' as const };
      }, opciones);
      if ('agotada' in resultado && resultado.agotada !== undefined) throw new CuotaAgotada17C(resultado.agotada);
      if (!('estado' in resultado) || !resultado.estado) throw new CuotaIndisponible17C();
      return resultado.estado;
    } catch (error) { if (error instanceof CuotaAgotada17C) throw error; throw new CuotaIndisponible17C(); }
  }

  async finalizar(usuario: string, id: string, exito: boolean): Promise<EstadoReservaCuota> {
    validar(usuario, id);
    if (typeof exito !== 'boolean') throw new CuotaIndisponible17C();
    try {
      const resultado = await this.db.$transaction(async tx => {
        await bloquear(tx);
        const r = await leer(tx, usuario, id);
        if (!r) throw new CuotaIndisponible17C();
        if (r.estado === 'CONFIRMADA') return exito ? 'CONFIRMADA' as const : 'CONFLICTO' as const;
        if (r.estado === 'LIBERADA') return exito ? 'CONFLICTO' as const : 'LIBERADA' as const;
        if (r.estado !== 'RESERVADA') throw new CuotaIndisponible17C();
        if (exito && !r.expirada) {
          const confirmadas = await tx.$executeRaw(Prisma.sql`UPDATE "cuotas_asistente_reservas" SET "estado"='CONFIRMADA'
            WHERE "id"=${id}::uuid AND "usuarioId"=${usuario} AND "estado"='RESERVADA' AND "venceEn">clock_timestamp()`);
          if (confirmadas === 1) return 'CONFIRMADA' as const;
          if (confirmadas !== 0) throw new CuotaIndisponible17C();
        }
        const n = await tx.$executeRaw(Prisma.sql`UPDATE "cuotas_asistente_reservas" SET "estado"='LIBERADA'
          WHERE "id"=${id}::uuid AND "usuarioId"=${usuario} AND "estado"='RESERVADA'`);
        if (n !== 1) throw new CuotaIndisponible17C();
        await descontar(tx, usuario, r.dia, 1);
        return exito ? 'CONFLICTO' as const : 'LIBERADA' as const;
      }, opciones);
      if (resultado === 'CONFLICTO') throw new CuotaIndisponible17C();
      return resultado;
    } catch { throw new CuotaIndisponible17C(); }
  }
}
