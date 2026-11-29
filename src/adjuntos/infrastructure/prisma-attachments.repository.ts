import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { UploadIntent, UploadIntentRepository, VersionVerified } from '../application/upload-intent';
import type { AttachmentTransactions, Claim, IdempotencyRepository, ScopedKey } from '../application/ports';
import { LIMITS, promote, received, reserve, validFilename, type Attempt, type ObjectIdentity, type ReplayScope, type Scan } from '../domain/attachment';
import { appendAttachmentHistorial } from '../../infraestructura/repositorios/prisma-historial-append';
import { attachmentMetadata, captureTaskReservations, dbNow, lockLedger, reservation, tombstone, type ReservationRow, type Tx } from './transaction-helpers';

type Marker = { actorId: string; operacion: string; claveHmac: string; recursoId: string;
  contenidoHmac: string; namespaceVersion: string; reservaId: string | null; confirmadoEn: Date | null; expiraEn: Date };
type Context = { espacioId: string; proyectoId: string; tareaId: string; archivado: boolean; rol: string };
const missing = () => new NotFoundException('Recurso no encontrado');
export function toAttempt(r: ReservationRow): Attempt {
  return { state: r.estado, generation: r.generacion, fence: r.fence, leaseUntil: r.leaseHasta?.getTime() ?? 0,
    bytes: r.bytesContabilizados, slot: r.slotOcupado, ioEnded: r.ioTerminadoEn !== null, released: r.liberadoEn !== null,
    ...(r.version && r.digest ? { object: { key: r.clave, version: r.version, digest: r.digest } } : {}) };
}
/** Internal only. Not injectable/registered/exported from an AppModule. */
export class PrismaAttachmentRepository implements AttachmentTransactions, IdempotencyRepository, UploadIntentRepository {
  constructor(private readonly db: Pick<PrismaClient, '$transaction'>) {}

  private async context(tx: Tx, task: string, actor: string, expectedWorkspace?: string): Promise<Context> {
    const hint = await tx.tarea.findUnique({ where: { id: task }, select: { proyectoId: true, proyecto: { select: { espacioId: true } } } });
    if (!hint || (expectedWorkspace && hint.proyecto.espacioId !== expectedWorkspace)) throw missing();
    // Hint is not authority. Ledger then project then task, location checked again under lock.
    await lockLedger(tx, hint.proyecto.espacioId);
    const [project] = await tx.$queryRaw<{ espacioId: string; archivado: boolean }[]>`SELECT "espacioId",archivado FROM proyectos WHERE id=${hint.proyectoId} FOR SHARE`;
    const [current] = await tx.$queryRaw<{ proyectoId: string }[]>`SELECT "proyectoId" FROM tareas WHERE id=${task} FOR UPDATE`;
    if (!project || !current) throw missing();
    if (current.proyectoId !== hint.proyectoId || project.espacioId !== hint.proyecto.espacioId) throw new ServiceUnavailableException('Servicio temporalmente no disponible; reintente');
    const users = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM usuarios WHERE id=${actor} FOR KEY SHARE`;
    const [member] = await tx.$queryRaw<{ rol: string }[]>`SELECT rol FROM membresias WHERE "espacioId"=${project.espacioId} AND "usuarioId"=${actor} FOR SHARE`;
    if (!users.length || !member) throw missing();
    return { ...project, proyectoId: hint.proyectoId, tareaId: task, rol: member.rol };
  }
  private async marker(tx: Tx, s: ReplayScope): Promise<Marker | undefined> {
    // Serializes also the missing-row case, across distinct workspaces/resources.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify([s.actor, s.operation, s.keyHmac])}, 151614))`;
    const [row] = await tx.$queryRaw<Marker[]>`SELECT * FROM idempotencias_adjuntos
      WHERE "actorId"=${s.actor} AND operacion=${s.operation} AND "claveHmac"=${s.keyHmac} FOR UPDATE`;
    return row;
  }
  private status(m: Marker | undefined, s: ReplayScope, now: Date): 'missing' | 'expired' | 'conflict' | 'pending' | 'replay' {
    if (!m) return 'missing';
    if (m.expiraEn <= now) return 'expired';
    if (m.recursoId !== s.resource || m.contenidoHmac !== s.contentHmac || m.namespaceVersion !== s.namespaceVersion) return 'conflict';
    return m.confirmadoEn ? 'replay' : 'pending';
  }
  private async authorize(tx: Tx, s: ReplayScope): Promise<{ context: Context; row?: ReservationRow }> {
    if (s.operation === 'POST_ADJUNTO') return { context: await this.context(tx, s.resource, s.actor) };
    // Reservation is a durable hint only, not evidence of access or current parent existence.
    const [hint] = await tx.$queryRaw<ReservationRow[]>`SELECT * FROM reservas_adjuntos WHERE id=${s.resource}`;
    if (!hint) throw missing();
    const context = await this.context(tx, hint.tareaId, s.actor, hint.espacioId);
    const row = await reservation(tx, hint.id);
    if (!row || row.tareaId !== context.tareaId || row.espacioId !== context.espacioId) throw missing();
    return { context, row };
  }
  private deletionPermission(s: ReplayScope, c: Context, r: ReservationRow | undefined, replay: boolean): void {
    if (!r || (!replay && (!['LISTO', 'ANALIZANDO'].includes(r.estado) || r.liberadoEn))) throw missing();
    if (r.actorId !== s.actor && c.rol !== 'ADMINISTRADOR') throw new ForbiddenException('Se requiere autor o administrador');
  }
  private async verifyReplay(tx: Tx, s: ReplayScope, m: Marker | undefined, status: string): Promise<void> {
    if (status !== 'replay' || !m?.reservaId || s.operation !== 'POST_ADJUNTO') return;
    const row = await reservation(tx, m.reservaId);
    const visible = row && await this.metadataMatches(tx, row);
    if (!row || !visible || row.tareaId !== s.resource || !['ANALIZANDO', 'LISTO'].includes(row.estado) || row.liberadoEn) throw missing();
  }
  private async metadataMatches(tx: Tx, r: ReservationRow): Promise<boolean> {
    const [visible] = await tx.$queryRaw<{ tareaId: string; subidoPorId: string; reservaId: string }[]>`SELECT "tareaId","subidoPorId","reservaId" FROM adjuntos WHERE "reservaId"=${r.id}`;
    return !!visible && visible.tareaId === r.tareaId && visible.subidoPorId === r.actorId && visible.reservaId === r.id;
  }
  async lookup(scope: ReplayScope) {
    return this.db.$transaction(async tx => {
      const auth = await this.authorize(tx, scope);
      const marker = await this.marker(tx, scope);
      const status = this.status(marker, scope, await dbNow(tx));
      if (scope.operation === 'DELETE_ADJUNTO') this.deletionPermission(scope, auth.context, auth.row, status === 'replay');
      await this.verifyReplay(tx, scope, marker, status);
      return status;
    });
  }
  async reserve(scope: ReplayScope): Promise<{ id: string; attempt: Attempt; key: ScopedKey } | { replay: 'replay' | 'conflict' | 'pending' }> {
    if (scope.operation !== 'POST_ADJUNTO') throw new Error('ADJUNTO_OPERATION');
    return this.db.$transaction(async tx => {
      const { context } = await this.authorize(tx, scope);
      const m = await this.marker(tx, scope);
      const now = await dbNow(tx);
      const status = this.status(m, scope, now);
      if (status !== 'missing' && status !== 'expired') {
        await this.verifyReplay(tx, scope, m, status);
        return { replay: status };
      }
      // Expired marker may be replaced, NEVER its reservation/object/debt. New UUID always.
      if (context.archivado) throw new BadRequestException('El proyecto está archivado');
      const [workspaceLedger] = await tx.$queryRaw<{ bytesOcupados: bigint }[]>`SELECT "bytesOcupados" FROM ledger_adjuntos_espacio WHERE "espacioId"=${context.espacioId}`;
      if (!workspaceLedger) throw new Error('ADJUNTO_LEDGER');
      const bytes = workspaceLedger.bytesOcupados;
      await tx.$executeRaw`INSERT INTO ledger_adjuntos_tarea ("tareaId","espacioId") VALUES (${context.tareaId},${context.espacioId}) ON CONFLICT DO NOTHING`;
      const [ledger] = await tx.$queryRaw<{ slotsOcupados: number; espacioId: string }[]>`SELECT "slotsOcupados","espacioId" FROM ledger_adjuntos_tarea WHERE "tareaId"=${context.tareaId} FOR UPDATE`;
      if (!ledger || ledger.espacioId !== context.espacioId) throw missing();
      try { reserve(bytes, ledger.slotsOcupados); } catch { throw new ConflictException('Límite de adjuntos alcanzado'); }
      const id = randomUUID();
      const key = `adjuntos/${randomUUID()}` as ScopedKey;
      const lease = new Date(now.getTime() + 120000);
      await tx.$executeRaw`UPDATE ledger_adjuntos_espacio SET "bytesOcupados"="bytesOcupados"+${LIMITS.file} WHERE "espacioId"=${context.espacioId}`;
      await tx.$executeRaw`UPDATE ledger_adjuntos_tarea SET "slotsOcupados"="slotsOcupados"+1 WHERE "tareaId"=${context.tareaId}`;
      await tx.$executeRaw`INSERT INTO reservas_adjuntos (id,"espacioId","proyectoId","tareaId","actorId",clave,"leaseHasta","creadoEn")
        VALUES (${id},${context.espacioId},${context.proyectoId},${context.tareaId},${scope.actor},${key},${lease},${now})`;
      await tx.$executeRaw`INSERT INTO idempotencias_adjuntos
        ("actorId",operacion,"claveHmac","recursoId","contenidoHmac","namespaceVersion","reservaId","expiraEn","creadoEn")
        VALUES (${scope.actor},${scope.operation},${scope.keyHmac},${scope.resource},${scope.contentHmac},${scope.namespaceVersion},${id},${new Date(now.getTime()+86400000)},${now})
        ON CONFLICT ("actorId",operacion,"claveHmac") DO UPDATE SET "recursoId"=EXCLUDED."recursoId",
        "contenidoHmac"=EXCLUDED."contenidoHmac","namespaceVersion"=EXCLUDED."namespaceVersion","reservaId"=EXCLUDED."reservaId",
        "confirmadoEn"=NULL,"creadoEn"=EXCLUDED."creadoEn","expiraEn"=EXCLUDED."expiraEn"`;
      return { id, key, attempt: { state: 'CUARENTENA', generation: 0n, fence: 0n, leaseUntil: lease.getTime(), bytes: LIMITS.file, slot: true, ioEnded: false, released: false } };
    });
  }
  private async withAttempt<T>(id: string, work: (tx: Tx, r: ReservationRow, c: Context) => Promise<T>): Promise<T> {
    return this.db.$transaction(async tx => {
      const [hint] = await tx.$queryRaw<ReservationRow[]>`SELECT * FROM reservas_adjuntos WHERE id=${id}`;
      if (!hint) throw missing();
      const context = await this.context(tx, hint.tareaId, hint.actorId, hint.espacioId);
      const r = await reservation(tx, id);
      if (!r || r.tareaId !== context.tareaId || r.espacioId !== context.espacioId) throw missing();
      return work(tx, r, context);
    });
  }
  /** Internal storage evidence only. Not a client DTO. All writers have settled before this call. */
  async recordReceived(claim: Claim, evidence: { object: ObjectIdentity; bytes: bigint; allWritersEnded: true },
    metadata: { filename: string; mimeType: 'application/pdf' | 'image/png' | 'image/jpeg' }): Promise<boolean> {
    if (!validFilename(metadata.filename) || !['application/pdf', 'image/png', 'image/jpeg'].includes(metadata.mimeType)) throw new BadRequestException('Archivo no aceptado');
    return this.withAttempt(claim.id, async (tx, r, c) => {
      const now = await dbNow(tx);
      if (c.archivado || !this.current(r, claim, now) || r.estado !== 'CUARENTENA' || evidence.allWritersEnded !== true || evidence.object.key !== r.clave) return false;
      // 2D cannot be confirmed through the legacy receipt path. Structural validation
      // and an accredited provider/scanner do not exist; metadata is not evidence.
      const intents = await tx.$queryRaw<{ reservaId: string }[]>`SELECT "reservaId" FROM intenciones_put_adjuntos WHERE "reservaId"=${r.id}`;
      if (intents.length) return false;
      const a = received(toAttempt(r), evidence.object, evidence.bytes);
      await tx.$executeRaw`UPDATE ledger_adjuntos_espacio SET "bytesOcupados"="bytesOcupados"-${r.bytesContabilizados}+${a.bytes} WHERE "espacioId"=${r.espacioId}`;
      const count = await tx.$executeRaw`UPDATE reservas_adjuntos SET estado='ANALIZANDO', "bytesContabilizados"=${a.bytes},"bytesReales"=${a.bytes},
        version=${evidence.object.version},digest=${evidence.object.digest},"ioTerminadoEn"=${now},"proyectoId"=${c.proyectoId}
        WHERE id=${r.id} AND generacion=${claim.generation} AND fence=${claim.fence} AND estado='CUARENTENA' AND "liberadoEn" IS NULL`;
      if (count !== 1) throw new Error('ADJUNTO_CAS');
      await tx.$executeRaw`INSERT INTO adjuntos (id,"nombreArchivo","mimeType","tamanoBytes","tareaId","subidoPorId","reservaId","creadoEn")
        VALUES (${r.id},${metadata.filename},${metadata.mimeType},${Number(a.bytes)},${r.tareaId},${r.actorId},${r.id},${now})`;
      const insertedMetadata = await attachmentMetadata(tx, r);
      if (!insertedMetadata) throw new Error('ADJUNTO_METADATA');
      await appendAttachmentHistorial(tx, { ...r, id: insertedMetadata.id, proyectoId: c.proyectoId }, r.actorId, 'ADJUNTO_ACEPTADO', { mimeType: metadata.mimeType, bytes: Number(a.bytes) });
      await tx.$executeRaw`UPDATE idempotencias_adjuntos SET "confirmadoEn"=${now},"expiraEn"=${new Date(now.getTime()+86400000)}
        WHERE "reservaId"=${r.id} AND "confirmadoEn" IS NULL`;
      return true;
    });
  }
  private current(r: ReservationRow, c: Claim, now: Date): boolean {
    return r.generacion === c.generation && r.fence === c.fence && r.leaseHasta !== null && r.leaseHasta > now && !r.liberadoEn;
  }
  async persistUploadIntent(scope: ReplayScope, intent: UploadIntent): Promise<boolean> {
    if (scope.operation !== 'POST_ADJUNTO' || intent.bytes <= 0n || intent.bytes > LIMITS.file ||
        !/^[a-f0-9]{64}$/.test(intent.digest) || !validFilename(intent.filename) ||
        !['application/pdf', 'image/png', 'image/jpeg'].includes(intent.mimeType)) return false;
    return this.withAttempt(intent.claim.id, async (tx, r, c) => {
      const now = await dbNow(tx);
      if (c.archivado || r.estado !== 'CUARENTENA' || !this.current(r, intent.claim, now) ||
          r.clave !== intent.key || r.actorId !== scope.actor || r.tareaId !== scope.resource) return false;
      const marker = await this.marker(tx, scope);
      if (this.status(marker, scope, now) !== 'pending' || marker?.reservaId !== r.id) return false;
      const [existing] = await tx.$queryRaw<{ digestEsperado: string; bytesEsperados: bigint; nombreArchivo: string; mimeType: string; generacion: bigint; fence: bigint; clave: string }[]>`SELECT * FROM intenciones_put_adjuntos WHERE "reservaId"=${r.id} FOR UPDATE`;
      if (existing) return existing.digestEsperado === intent.digest && existing.bytesEsperados === intent.bytes &&
        existing.nombreArchivo === intent.filename && existing.mimeType === intent.mimeType &&
        existing.generacion === intent.claim.generation && existing.fence === intent.claim.fence && existing.clave === intent.key;
      await tx.$executeRaw`INSERT INTO intenciones_put_adjuntos
        ("reservaId",clave,generacion,fence,"digestEsperado","bytesEsperados","nombreArchivo","mimeType")
        VALUES (${r.id},${r.clave},${r.generacion},${r.fence},${intent.digest},${intent.bytes},${intent.filename},${intent.mimeType})`;
      return true;
    });
  }
  async recordVersionVerified(e: VersionVerified): Promise<boolean> {
    // No parent authorization here: durable observation must survive cascades.
    // Confirmation remains a separate, currently unsupported operation.
    if (e.allWritersEnded !== false || e.object.key !== e.intent.key || e.object.digest !== e.intent.digest ||
        e.bytes !== e.intent.bytes || !e.object.version.trim() || e.object.version === 'null') return false;
    return this.db.$transaction(async tx => {
      const count = await tx.$executeRaw`UPDATE intenciones_put_adjuntos SET "versionObservada"=${e.object.version},"versionVerificadaEn"=clock_timestamp()
        WHERE "reservaId"=${e.intent.claim.id} AND clave=${e.intent.key} AND generacion=${e.intent.claim.generation}
          AND fence=${e.intent.claim.fence} AND "digestEsperado"=${e.object.digest} AND "bytesEsperados"=${e.bytes}
          AND ("versionObservada" IS NULL OR "versionObservada"=${e.object.version})`;
      return count === 1;
    });
  }
  /** Lease extension is authority only, never IO-completion evidence. */
  async renewUpload(claim: Claim): Promise<Claim | null> {
    return this.withAttempt(claim.id, async (tx, r, c) => {
      const now = await dbNow(tx);
      if (c.archivado || !this.current(r, claim, now) || !['CUARENTENA', 'ANALIZANDO'].includes(r.estado)) return null;
      const leaseUntil = now.getTime()+120000;
      const count = await tx.$executeRaw`UPDATE reservas_adjuntos SET "leaseHasta"=${new Date(leaseUntil)}
        WHERE id=${r.id} AND generacion=${claim.generation} AND fence=${claim.fence} AND "liberadoEn" IS NULL`;
      if (count !== 1) throw new Error('ADJUNTO_CAS');
      return { ...claim, leaseUntil };
    });
  }
  async finalize(claim: Claim, scan: Scan): Promise<boolean> {
    return this.withAttempt(claim.id, async (tx, r, c) => {
      const now = await dbNow(tx);
      if (c.archivado || !this.current(r, claim, now) || r.estado !== 'ANALIZANDO') return false;
      const intents = await tx.$queryRaw<{ reservaId: string }[]>`SELECT "reservaId" FROM intenciones_put_adjuntos WHERE "reservaId"=${r.id}`;
      if (intents.length) return false;
      const a = promote(toAttempt(r), scan, claim.generation, claim.fence, now.getTime());
      if (a.state !== 'LISTO') { await tombstone(tx, r, null); return false; }
      if (scan.kind !== 'clean') return false;
      if (!await this.metadataMatches(tx, r)) return false;
      const count = await tx.$executeRaw`UPDATE reservas_adjuntos SET estado='LISTO',"evidenciaMotor"=${scan.engine},"evidenciaPolitica"=${scan.policy},"proyectoId"=${c.proyectoId}
        WHERE id=${r.id} AND generacion=${claim.generation} AND fence=${claim.fence} AND estado='ANALIZANDO' AND "liberadoEn" IS NULL`;
      if (count !== 1) throw new Error('ADJUNTO_CAS');
      const metadata = await attachmentMetadata(tx, r);
      if (!metadata) throw new Error('ADJUNTO_METADATA');
      await appendAttachmentHistorial(tx, { ...r, id: metadata.id, proyectoId: c.proyectoId }, null, 'ADJUNTO_LISTO');
      return true;
    });
  }
  async requestDeletion(scope: ReplayScope): Promise<void> {
    if (scope.operation !== 'DELETE_ADJUNTO') throw new Error('ADJUNTO_OPERATION');
    await this.db.$transaction(async tx => {
      const { context: c, row: r } = await this.authorize(tx, scope);
      const marker = await this.marker(tx, scope);
      const now = await dbNow(tx);
      const status = this.status(marker, scope, now);
      this.deletionPermission(scope, c, r, status === 'replay');
      if (status === 'conflict') throw new ConflictException('Conflicto de solicitud');
      if (status === 'pending') throw new ConflictException('Solicitud en curso');
      if (status === 'replay') return;
      if (!r || !['LISTO', 'ANALIZANDO'].includes(r.estado) || r.liberadoEn) throw missing();
      if (!await this.metadataMatches(tx, r)) throw missing();
      if (c.archivado) throw new BadRequestException('El proyecto está archivado');
      await tombstone(tx, { ...r, proyectoId: c.proyectoId }, scope.actor);
      await tx.$executeRaw`INSERT INTO idempotencias_adjuntos
        ("actorId",operacion,"claveHmac","recursoId","contenidoHmac","namespaceVersion","reservaId","confirmadoEn","expiraEn","creadoEn")
        VALUES (${scope.actor},${scope.operation},${scope.keyHmac},${scope.resource},${scope.contentHmac},${scope.namespaceVersion},${r.id},${now},${new Date(now.getTime()+86400000)},${now})
        ON CONFLICT ("actorId",operacion,"claveHmac") DO UPDATE SET "recursoId"=EXCLUDED."recursoId","contenidoHmac"=EXCLUDED."contenidoHmac",
          "namespaceVersion"=EXCLUDED."namespaceVersion","reservaId"=EXCLUDED."reservaId","confirmadoEn"=EXCLUDED."confirmadoEn","expiraEn"=EXCLUDED."expiraEn","creadoEn"=EXCLUDED."creadoEn"`;
    });
  }
  /** Standalone internal maintenance entry; cascades MUST use same-TX helper, not this method. */
  async captureBeforeCascade(context: { workspace: string; taskIds: readonly string[] }): Promise<void> {
    await this.db.$transaction(async tx => {
      await lockLedger(tx, context.workspace);
      const tasks = [...new Set(context.taskIds)].sort();
      const hints = await tx.tarea.findMany({ where: { id: { in: tasks } }, select: { id: true, proyectoId: true } });
      for (const project of [...new Set(hints.map(t => t.proyectoId))].sort()) {
        const [p] = await tx.$queryRaw<{ espacioId: string }[]>`SELECT "espacioId" FROM proyectos WHERE id=${project} FOR SHARE`;
        if (!p || p.espacioId !== context.workspace) throw missing();
      }
      for (const task of tasks) {
        const [r] = await tx.$queryRaw<{ proyectoId: string }[]>`SELECT "proyectoId" FROM tareas WHERE id=${task} FOR UPDATE`;
        if (!r || !hints.some(h => h.id === task && h.proyectoId === r.proyectoId)) throw missing();
      }
      await captureTaskReservations(tx, context.workspace, tasks);
    });
  }
}
