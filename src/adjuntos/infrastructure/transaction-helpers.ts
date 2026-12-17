import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { State } from '../domain/attachment';
import { appendAttachmentHistorial } from '../../infraestructura/repositorios/prisma-historial-append';

export type Tx = Prisma.TransactionClient;
export type ReservationRow = {
  id: string; espacioId: string; proyectoId: string; tareaId: string; actorId: string;
  clave: string; version: string | null; digest: string | null; estado: State;
  bytesContabilizados: bigint; bytesReales: bigint | null; slotOcupado: boolean;
  generacion: bigint; fence: bigint; leaseHasta: Date | null;
  ioTerminadoEn: Date | null; liberadoEn: Date | null; proximaEjecucionEn?: Date;
};
export async function dbNow(tx: Tx): Promise<Date> {
  const [row] = await tx.$queryRaw<{ now: Date }[]>`SELECT date_trunc('milliseconds', clock_timestamp()) AS now`;
  if (!row) throw new Error('ADJUNTO_CLOCK');
  return row.now;
}
/** Always first. Independent of workspace FK, including after its removal. */
export async function lockLedger(tx: Tx, workspace: string): Promise<void> {
  await tx.$executeRaw`INSERT INTO ledger_adjuntos_espacio ("espacioId") VALUES (${workspace}) ON CONFLICT DO NOTHING`;
  const rows = await tx.$queryRaw<{ espacioId: string }[]>`SELECT "espacioId" FROM ledger_adjuntos_espacio WHERE "espacioId"=${workspace} FOR UPDATE`;
  if (!rows.length) throw new Error('ADJUNTO_LEDGER');
}
export async function reservation(tx: Tx, id: string): Promise<ReservationRow | undefined> {
  const [row] = await tx.$queryRaw<ReservationRow[]>`SELECT * FROM reservas_adjuntos WHERE id=${id} FOR UPDATE`;
  return row;
}
/** Reserva ya bloqueada: relación explícita, luego metadata, antes de cualquier cascada. */
export async function attachmentMetadata(tx: Tx, row: ReservationRow): Promise<{ id: string } | undefined> {
  const [metadata] = await tx.$queryRaw<{ id: string; tareaId: string }[]>`SELECT id,"tareaId" FROM adjuntos
    WHERE "reservaId"=${row.id} FOR UPDATE`;
  if (metadata && metadata.tareaId !== row.tareaId) throw new Error('ADJUNTO_METADATA');
  return metadata;
}
/** Caller owns ledger and all affected project/task locks BEFORE entering. No I/O. */
export async function tombstone(tx: Tx, row: ReservationRow, actor: string | null): Promise<void> {
  if (row.liberadoEn) return;
  if (row.estado !== 'ELIMINACION_PENDIENTE') {
    const metadata = await attachmentMetadata(tx, row);
    const count = await tx.$executeRaw`UPDATE reservas_adjuntos SET estado='ELIMINACION_PENDIENTE',
      generacion=generacion+1, fence=fence+1, "leaseHasta"=NULL,"proyectoId"=${row.proyectoId}
      WHERE id=${row.id} AND generacion=${row.generacion} AND fence=${row.fence}
        AND generacion < 9223372036854775807 AND fence < 9223372036854775807 AND "liberadoEn" IS NULL`;
    if (count !== 1) throw new Error('ADJUNTO_CAS');
    if (metadata) await appendAttachmentHistorial(tx, { ...row, id: metadata.id }, actor, 'ADJUNTO_ELIMINACION_SOLICITADA');
  }
  // Key/version copied BEFORE the visible row can cascade. Includes attempts with no metadata.
  await tx.$executeRaw`INSERT INTO ordenes_eliminar_adjuntos
    (id,"reservaId","espacioId","proyectoId","tareaId",clave,version,generacion)
    SELECT ${randomUUID()},id,"espacioId","proyectoId","tareaId",clave,version,generacion
    FROM reservas_adjuntos WHERE id=${row.id}
    ON CONFLICT ("reservaId") DO NOTHING`;
}
export async function captureTaskReservations(tx: Tx, workspace: string, taskIds: readonly string[]): Promise<void> {
  if (!taskIds.length) return;
  const rows = await tx.$queryRaw<ReservationRow[]>(Prisma.sql`SELECT r.*,t."proyectoId" AS "proyectoId" FROM reservas_adjuntos r
    JOIN tareas t ON t.id=r."tareaId" JOIN proyectos p ON p.id=t."proyectoId"
    WHERE r."espacioId"=${workspace} AND p."espacioId"=${workspace} AND r."tareaId" IN (${Prisma.join([...taskIds].sort())})
      AND r."liberadoEn" IS NULL ORDER BY r.id FOR UPDATE OF r`);
  for (const row of rows) await tombstone(tx, row, null);
}
