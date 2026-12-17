import type { PrismaClient } from '@prisma/client';
import type { Claim, DeletionProcessorRepository } from '../application/ports';
import { appendAttachmentHistorial } from '../../infraestructura/repositorios/prisma-historial-append';
import { attachmentMetadata, dbNow, lockLedger, reservation, type Tx } from './transaction-helpers';

type Order = { id: string; reservaId: string; espacioId: string; proyectoId: string; tareaId: string; clave: string; version: string | null;
  generacion: bigint; fence: bigint; leaseHasta: Date | null; estado: string; proximaEjecucionEn: Date; intentos: number };
export type DeletionTarget = Readonly<{ reservaId: string; key: string; version: string | undefined; digest: string | undefined; intentos: number }>;
/** Durable repository only: no worker, storage calls, DI or timer. */
export class PrismaAttachmentDeletionRepository implements DeletionProcessorRepository {
  constructor(private readonly db: Pick<PrismaClient, '$transaction'>) {}
  /** Read durable order target for the worker. Never grants authority: every
   * mutation still CASes the locked order/lease in acknowledge/retry. */
  async describe(claim: Claim): Promise<DeletionTarget | null> {
    return this.db.$transaction(async tx => {
      const [o] = await tx.$queryRaw<Order[]>`SELECT * FROM ordenes_eliminar_adjuntos WHERE id=${claim.id}`;
      if (!o || o.estado !== 'EN_CURSO' || o.generacion !== claim.generation || o.fence !== claim.fence) return null;
      const [r] = await tx.$queryRaw<{ clave: string; version: string | null; digest: string | null }[]>`SELECT clave,version,digest FROM reservas_adjuntos WHERE id=${o.reservaId}`;
      if (!r || r.clave !== o.clave) return null;
      return { reservaId: o.reservaId, key: o.clave, version: o.version && o.version !== 'null' ? o.version : undefined,
        digest: r.digest ?? undefined, intentos: o.intentos };
    });
  }
  private async locked(tx: Tx, id: string): Promise<Order | undefined> {
    const [hint] = await tx.$queryRaw<Order[]>`SELECT * FROM ordenes_eliminar_adjuntos WHERE id=${id}`;
    if (!hint) return;
    await lockLedger(tx, hint.espacioId);
    // Parents may be gone. Only durable ledgers/reservation/outbox are needed for physical cleanup.
    const r = await reservation(tx, hint.reservaId);
    const [o] = await tx.$queryRaw<Order[]>`SELECT * FROM ordenes_eliminar_adjuntos WHERE id=${id} FOR UPDATE`;
    if (!o || !r || r.espacioId !== o.espacioId || r.tareaId !== o.tareaId || r.generacion !== o.generacion || r.liberadoEn) return;
    return o;
  }
  private current(o: Order, c: Claim, now: Date) {
    return o.estado === 'EN_CURSO' && o.generacion === c.generation && o.fence === c.fence && o.leaseHasta !== null && o.leaseHasta > now;
  }
  async claim(_now: number, leaseMs: 120000): Promise<Claim | null> {
    if (leaseMs !== 120000) throw new Error('ADJUNTO_LEASE');
    return this.db.$transaction(async tx => {
      // No outbox lock before ledger. Contenders recheck after taking ordered locks.
      const [hint] = await tx.$queryRaw<Order[]>`SELECT * FROM ordenes_eliminar_adjuntos
        WHERE estado <> 'COMPLETADA' AND "proximaEjecucionEn" <= clock_timestamp()
          AND ("leaseHasta" IS NULL OR "leaseHasta" <= clock_timestamp())
        ORDER BY "proximaEjecucionEn",id LIMIT 1`;
      if (!hint) return null;
      const o = await this.locked(tx, hint.id);
      const now = await dbNow(tx);
      if (!o || o.estado === 'COMPLETADA' || o.proximaEjecucionEn > now || (o.leaseHasta && o.leaseHasta > now)) return null;
      const leaseUntil = now.getTime()+leaseMs;
      const [updated] = await tx.$queryRaw<{ fence: bigint }[]>`UPDATE ordenes_eliminar_adjuntos
        SET fence=fence+1,estado='EN_CURSO',"leaseHasta"=${new Date(leaseUntil)}
        WHERE id=${o.id} AND fence=${o.fence} AND fence < 9223372036854775807 RETURNING fence`;
      return updated ? { id: o.id, generation: o.generacion, fence: updated.fence, leaseUntil } : null;
    });
  }
  async renew(claim: Claim, _now: number, leaseMs: 120000): Promise<Claim | null> {
    if (leaseMs !== 120000) throw new Error('ADJUNTO_LEASE');
    return this.db.$transaction(async tx => {
      const o = await this.locked(tx, claim.id);
      const now = await dbNow(tx);
      if (!o || !this.current(o, claim, now)) return null;
      const leaseUntil = now.getTime()+leaseMs;
      await tx.$executeRaw`UPDATE ordenes_eliminar_adjuntos SET "leaseHasta"=${new Date(leaseUntil)} WHERE id=${o.id} AND fence=${claim.fence} AND generacion=${claim.generation}`;
      return { ...claim, leaseUntil };
    });
  }
  /** Evidence is internal: exact-key absence AND barrier for ALL writers, not just the expired lease. */
  async acknowledge(claim: Claim, absence: { kind: 'absent-confirmed'; ioEnded: true; allWritersEnded: true }): Promise<boolean> {
    if (absence.kind !== 'absent-confirmed' || absence.ioEnded !== true || absence.allWritersEnded !== true) return false;
    return this.db.$transaction(async tx => {
      const o = await this.locked(tx, claim.id);
      const now = await dbNow(tx);
      if (!o || !this.current(o, claim, now)) return false;
      const r = await reservation(tx, o.reservaId);
      if (!r || r.liberadoEn || r.estado !== 'ELIMINACION_PENDIENTE') return false;
      const metadata = await attachmentMetadata(tx, r);
      const count = await tx.$executeRaw`UPDATE reservas_adjuntos SET "bytesContabilizados"=0,"slotOcupado"=false,
        "ioTerminadoEn"=COALESCE("ioTerminadoEn",${now}),"ausenciaConfirmadaEn"=${now},"liberadoEn"=${now}
        WHERE id=${r.id} AND generacion=${claim.generation} AND "liberadoEn" IS NULL AND estado='ELIMINACION_PENDIENTE'`;
      if (count !== 1) throw new Error('ADJUNTO_CAS');
      const bytes = await tx.$executeRaw`UPDATE ledger_adjuntos_espacio SET "bytesOcupados"="bytesOcupados"-${r.bytesContabilizados}
        WHERE "espacioId"=${o.espacioId} AND "bytesOcupados">=${r.bytesContabilizados}`;
      const slots = await tx.$executeRaw`UPDATE ledger_adjuntos_tarea SET "slotsOcupados"="slotsOcupados"-1
        WHERE "tareaId"=${o.tareaId} AND "espacioId"=${o.espacioId} AND "slotsOcupados">0`;
      if (bytes !== 1 || slots !== 1) throw new Error('ADJUNTO_LEDGER');
      await tx.$executeRaw`UPDATE ordenes_eliminar_adjuntos SET estado='COMPLETADA',"completadoEn"=${now},"leaseHasta"=NULL
        WHERE id=${o.id} AND generacion=${claim.generation} AND fence=${claim.fence}`;
      // Keep marker/reservation/opaque key forever until a separately reviewed retention policy.
      if (metadata) {
        await tx.adjunto.deleteMany({ where: { id: metadata.id } });
        await appendAttachmentHistorial(tx, { ...r, id: metadata.id }, null, 'ADJUNTO_ELIMINADO_FISICAMENTE');
      }
      return true;
    });
  }
  async retry(claim: Claim, nextAt: number): Promise<boolean> {
    return this.db.$transaction(async tx => {
      const o = await this.locked(tx, claim.id);
      const now = await dbNow(tx);
      if (!o || !this.current(o, claim, now)) return false;
      if (!Number.isSafeInteger(nextAt) || nextAt < now.getTime()+60000 || nextAt > now.getTime()+3600000) throw new Error('ADJUNTO_BACKOFF');
      await tx.$executeRaw`UPDATE ordenes_eliminar_adjuntos SET estado='PENDIENTE',"leaseHasta"=NULL,
        intentos=CASE WHEN intentos < 2147483647 THEN intentos+1 ELSE intentos END,"proximaEjecucionEn"=${new Date(nextAt)}
        WHERE id=${o.id} AND generacion=${claim.generation} AND fence=${claim.fence}`;
      return true;
    });
  }
}
