import { Prisma } from '@prisma/client';
import {
  CuotaAgotada17C, CuotaIndisponible17C, type CuotaAsistente17CPort,
} from '../../dominio/puertos/cuota-asistente-17c.port';

/** Superficie raw compatible con Prisma vigente: no requiere generar cliente nuevo. */
export interface TransaccionCuota17C {
  $executeRaw(query: Prisma.Sql): Promise<number>;
  $queryRaw<T>(query: Prisma.Sql): Promise<T>;
}
export interface BaseCuota17C {
  $transaction<T>(fn: (tx: TransaccionCuota17C) => Promise<T>,
    options: { maxWait: number; timeout: number; isolationLevel: 'ReadCommitted' }): Promise<T>;
}

// Lock BD, NO mutex de proceso. Serializa admisión Y purga en todas las instancias.
// Adquirir ANTES de capturar reloj: evita que una espera resucite un día purgado.
export const lockCuota17C = Prisma.sql`LOCK TABLE "cuotas_asistente_diarias" IN SHARE ROW EXCLUSIVE MODE`;

export function reservaCuotaSql17C(usuarioId: string, limite = 20, instante?: Date): Prisma.Sql {
  if (!Number.isSafeInteger(limite) || limite < 1 || limite > 20) throw new CuotaIndisponible17C();
  // Techo transversal: los límites particulares más estrictos se conservan.
  // Todas las composiciones 17C y presupuesto usan esta misma sentencia.
  const efectivo = Math.min(limite, 10);
  const tope = efectivo === 10 ? Prisma.sql`10` : Prisma.sql`${efectivo}`;
  if (instante !== undefined && (!(instante instanceof Date) || !Number.isFinite(instante.getTime()))) throw new CuotaIndisponible17C();
  const reloj = instante === undefined ? Prisma.sql`clock_timestamp()` : Prisma.sql`${instante}::timestamptz`;
  return Prisma.sql`
    WITH reloj AS MATERIALIZED (SELECT ${reloj} AS instante),
    ventana AS MATERIALIZED (
      SELECT (instante AT TIME ZONE 'UTC')::date AS dia,
        GREATEST(1, CEIL(EXTRACT(EPOCH FROM (
          (((instante AT TIME ZONE 'UTC')::date + 1)::timestamp AT TIME ZONE 'UTC')
          - instante))))::integer AS "retryAfterSegundos"
      FROM reloj
    ), reserva AS (
      INSERT INTO "cuotas_asistente_diarias" ("usuarioId", "diaUTC", "consumidas")
      SELECT ${usuarioId}, dia, 1 FROM ventana
      ON CONFLICT ("usuarioId", "diaUTC") DO UPDATE
        SET "consumidas" = "cuotas_asistente_diarias"."consumidas" + 1
        WHERE "cuotas_asistente_diarias"."consumidas" < ${tope}
      RETURNING "consumidas"
    )
    SELECT EXISTS(SELECT 1 FROM reserva) AS admitida, "retryAfterSegundos" FROM ventana
  `;
}

export const purgaCuotaSql17C = Prisma.sql`
  WITH reloj AS MATERIALIZED (SELECT clock_timestamp() AS instante)
  DELETE FROM "cuotas_asistente_diarias"
  USING reloj
  WHERE "diaUTC" < (reloj.instante AT TIME ZONE 'UTC')::date - 1
`;

const opciones17C = { maxWait: 1000, timeout: 3000, isolationLevel: 'ReadCommitted' } as const;

async function bloquear17C(tx: TransaccionCuota17C): Promise<void> {
  // Presupuesto local BD acota locks y statements; timeout Prisma no cancela por sí solo todo SQL.
  await tx.$executeRaw(Prisma.sql`SET LOCAL lock_timeout = '1000ms'`);
  await tx.$executeRaw(Prisma.sql`SET LOCAL statement_timeout = '2000ms'`);
  await tx.$executeRaw(Prisma.sql`SET LOCAL synchronous_commit = on`);
  await tx.$executeRaw(lockCuota17C);
}

export class PrismaCuotaAsistente17C implements CuotaAsistente17CPort {
  constructor(private readonly db: BaseCuota17C, private readonly limite = 20,
    private readonly verificarPolitica?: (tx: TransaccionCuota17C, usuarioId: string) => Promise<void>) {}

  async reservar(usuarioId: string): Promise<void> {
    if (typeof usuarioId !== 'string' || !usuarioId.length) throw new CuotaIndisponible17C();
    let resultado: { admitida: boolean; retryAfterSegundos: number };
    try {
      // No reintentos: un error de commit puede significar que la unidad YA se consumió.
      resultado = await this.db.$transaction(async tx => {
        await bloquear17C(tx);
        await this.verificarPolitica?.(tx, usuarioId);
        const rows = await tx.$queryRaw<unknown>(reservaCuotaSql17C(usuarioId, this.limite));
        if (!Array.isArray(rows) || rows.length !== 1) throw new CuotaIndisponible17C();
        const row = rows[0] as Record<string, unknown> | null;
        if (!row || typeof row.admitida !== 'boolean' || !Number.isSafeInteger(row.retryAfterSegundos)
          || (row.retryAfterSegundos as number) < 1 || (row.retryAfterSegundos as number) > 86400) {
          throw new CuotaIndisponible17C();
        }
        return { admitida: row.admitida, retryAfterSegundos: row.retryAfterSegundos as number };
      }, opciones17C);
    } catch {
      // Incluye dependencia/constraint/lock/commit incierto. Nunca supuesto429 ni causas privadas.
      throw new CuotaIndisponible17C();
    }
    if (!resultado.admitida) throw new CuotaAgotada17C(resultado.retryAfterSegundos);
  }

  /** Ejecución explícita por mantenimiento servidor; NO scheduler ni endpoint ni AppModule. */
  async purgarDiasAnterioresAAyer(): Promise<number> {
    try {
      return await this.db.$transaction(async tx => {
        await bloquear17C(tx);
        return tx.$executeRaw(purgaCuotaSql17C);
      }, opciones17C);
    } catch { throw new CuotaIndisponible17C(); }
  }
}
