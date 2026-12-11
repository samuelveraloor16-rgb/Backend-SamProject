import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException, UnsupportedMediaTypeException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import type { AttachmentApi } from '../application/public-api';
import { PrismaService } from '../../infraestructura/prisma/prisma.service';
import { CursorHistorialCodec } from '../../infraestructura/historial/cursor';

type Tx = Prisma.TransactionClient;
type Context = { espacioId: string; proyectoId: string; archivado: boolean; rol: string };
type Metadata = { id: string; tareaId: string; nombreArchivo: string; mimeType: string; tamanoBytes: number; subidoPorId: string; estado: 'ANALIZANDO' | 'LISTO'; creadoEn: Date };
const unavailable = () => new ServiceUnavailableException('Servicio temporalmente no disponible; reintente');
const missing = () => new NotFoundException('Recurso no encontrado');
const empty = (body: unknown) => body === undefined || (!!body && typeof body === 'object' && !Array.isArray(body) && !Object.keys(body).length);
function noQueryOrBody(query: Record<string, unknown>, body: unknown): void {
  if (Object.keys(query).length || !empty(body)) throw new BadRequestException('Solicitud inválida');
}
function key(value: unknown): void {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) throw new BadRequestException('Idempotency-Key inválida');
}
// Explicit join and allowlist, never ORM serialization or legacy URL fallback.
const visible = Prisma.sql`a."reservaId" IS NOT NULL AND a.url IS NULL
 AND r."tareaId"=a."tareaId" AND r."actorId"=a."subidoPorId" AND r."espacioId"=p."espacioId"
 AND r.estado IN ('ANALIZANDO','LISTO') AND r."liberadoEn" IS NULL AND r."ioTerminadoEn" IS NOT NULL
 AND r.version IS NOT NULL AND r.digest ~ '^[a-f0-9]{64}$' AND r."bytesReales"=a."tamanoBytes"
 AND a."tamanoBytes" BETWEEN 1 AND 5242880 AND a."mimeType" IN ('application/pdf','image/jpeg','image/png')
 AND (r.estado<>'LISTO' OR (length(r."evidenciaMotor")>0 AND length(r."evidenciaPolitica")>0))`;

/** Public read boundary plus fail-closed operational gate. Intentionally cannot
 * accept bytes, create reservations, promote LISTO or enqueue fictional work.
 * Activation needs independently reviewed ingest/scanner/storage/workers2D.
 * Existing schema only: safe to deploy code without altering operational DB. */
@Injectable()
export class AttachmentPublicApi implements AttachmentApi {
  constructor(private readonly db: PrismaService, private readonly config: ConfigService) {}
  private async transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    try { return await this.db.$transaction(work); }
    catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError) throw unavailable();
      throw e;
    }
  }
  private async context(tx: Tx, task: string, actor: string): Promise<Context> {
    // Shared global writer fence used by existing mutation/move/cascade writers.
    // Read-only transaction doesn't initialize quota ledgers or write markers.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(151613)`;
    const rows = await tx.$queryRaw<Context[]>`SELECT p."espacioId",p.id AS "proyectoId",p.archivado,m.rol
      FROM tareas t JOIN proyectos p ON p.id=t."proyectoId" JOIN membresias m ON m."espacioId"=p."espacioId"
      JOIN usuarios u ON u.id=m."usuarioId"
      WHERE t.id=${task} AND p."eliminadoEn" IS NULL AND m."usuarioId"=${actor} FOR SHARE OF m`;
    if (!rows[0]) throw missing();
    return rows[0];
  }
  private async attachment(tx: Tx, id: string, actor: string): Promise<{ row: Metadata; context: Context }> {
    const hint = await tx.adjunto.findUnique({ where: { id }, select: { tareaId: true } });
    if (!hint) throw missing();
    const context = await this.context(tx, hint.tareaId, actor);
    const rows = await tx.$queryRaw<Metadata[]>(Prisma.sql`SELECT a.id,a."tareaId",a."nombreArchivo",a."mimeType",a."tamanoBytes",a."subidoPorId",r.estado,a."creadoEn"
      FROM adjuntos a JOIN reservas_adjuntos r ON r.id=a."reservaId" JOIN tareas t ON t.id=a."tareaId" JOIN proyectos p ON p.id=t."proyectoId"
      WHERE a.id=${id} AND a."tareaId"=${hint.tareaId} AND p.id=${context.proyectoId} AND p."espacioId"=${context.espacioId} AND p."eliminadoEn" IS NULL AND ${visible}`);
    if (!rows[0]) throw missing();
    return { row: rows[0], context };
  }
  async list(task: string, actor: string, query: Record<string, unknown>, body: unknown): Promise<unknown> {
    return this.transaction(async tx => {
      const context = await this.context(tx, task, actor);
      if (!empty(body) || Object.keys(query).some(k => !['limite', 'cursor'].includes(k))) throw new BadRequestException('Consulta inválida');
      const raw = query.limite ?? '20';
      if (typeof raw !== 'string' || !/^[1-9][0-9]*$/.test(raw) || Number(raw) > 100) throw new BadRequestException('Límite inválido');
      if (query.cursor !== undefined && (typeof query.cursor !== 'string' || !query.cursor || query.cursor.length > 2048)) throw new BadRequestException('Cursor inválido');
      const limit = Number(raw);
      const secret = this.config.get<string>('ADJUNTOS_CURSOR_SECRET');
      if (!secret || Buffer.byteLength(secret) < 32) throw unavailable();
      const codec = new CursorHistorialCodec(secret);
      const scope = JSON.stringify(['adjuntos-v1', task, context.espacioId, actor, limit]);
      const [clock] = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AT TIME ZONE 'UTC' AS now`;
      if (!clock) throw unavailable();
      const cursor = query.cursor ? codec.decode(query.cursor as string, scope) : null;
      const cut = cursor?.corte ?? clock.now.toISOString();
      if (new Date(cut) > clock.now) throw new BadRequestException('Cursor inválido');
      // Partial index over live reservations, not an unbounded scan of failed
      // historical attempts. More than ten means accounting is inconsistent;
      // don't silently truncate a corrupt quota and publish plausible metadata.
      const candidates = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM reservas_adjuntos
        WHERE "tareaId"=${task} AND "espacioId"=${context.espacioId}
        AND estado IN ('ANALIZANDO','LISTO') AND "liberadoEn" IS NULL LIMIT 11`;
      if (candidates.length > 10) throw unavailable();
      if (!candidates.length) return { datos: [], meta: { limite: limit, siguienteCursor: null } };
      const after = cursor ? Prisma.sql`AND (a."creadoEn",a.id)<((${cursor.fecha}::timestamptz AT TIME ZONE 'UTC'),${cursor.id})` : Prisma.empty;
      const rows = await tx.$queryRaw<Metadata[]>(Prisma.sql`SELECT a.id,a."tareaId",a."nombreArchivo",a."mimeType",a."tamanoBytes",a."subidoPorId",r.estado,a."creadoEn"
        FROM adjuntos a JOIN reservas_adjuntos r ON r.id=a."reservaId" JOIN tareas t ON t.id=a."tareaId" JOIN proyectos p ON p.id=t."proyectoId"
        WHERE a."tareaId"=${task} AND p.id=${context.proyectoId} AND p."espacioId"=${context.espacioId} AND p."eliminadoEn" IS NULL
        AND r.id IN (${Prisma.join(candidates.map(r => r.id))})
        AND ${visible} AND a."creadoEn"<(${cut}::timestamptz AT TIME ZONE 'UTC') ${after}
        ORDER BY a."creadoEn" DESC,a.id DESC LIMIT ${limit + 1}`);
      const page = rows.slice(0, limit); const last = page.at(-1);
      return { datos: page.map(r => ({ id: r.id, tareaId: r.tareaId, nombreArchivo: r.nombreArchivo, mimeType: r.mimeType,
        tamanoBytes: r.tamanoBytes, subidoPorId: r.subidoPorId, estado: r.estado, creadoEn: r.creadoEn.toISOString() })),
      meta: { limite: limit, siguienteCursor: rows.length > limit && last ? codec.encode({ v: 1, scope, corte: cut, fecha: last.creadoEn.toISOString(), id: last.id }) : null } };
    });
  }
  async upload(task: string, actor: string, query: Record<string, unknown>, headers: Record<string, unknown>): Promise<never> {
    return this.transaction(async tx => {
      const context = await this.context(tx, task, actor);
      if (context.archivado) throw new BadRequestException('El proyecto está archivado');
      if (Object.keys(query).length) throw new BadRequestException('Solicitud inválida');
      key(headers['idempotency-key']);
      if (headers['content-encoding'] !== undefined && headers['content-encoding'] !== 'identity') throw new UnsupportedMediaTypeException('Tipo de archivo no permitido');
      const type = headers['content-type'];
      if (typeof type !== 'string' || !/^multipart\/form-data;\s*boundary=(?:"[^"\r\n]{1,70}"|[A-Za-z0-9'()+_,./:=?-]{1,70})$/i.test(type)) throw new BadRequestException('Multipart inválido');
      // Deliberately before stream ingestion/quota/I/O. No fake 202/marker on a
      // host whose scanner/structure/storage supervision are not accredited.
      throw unavailable();
    });
  }
  async content(id: string, actor: string, query: Record<string, unknown>, body: unknown): Promise<never> {
    return this.transaction(async tx => {
      const { row } = await this.attachment(tx, id, actor);
      noQueryOrBody(query, body);
      if (row.estado === 'ANALIZANDO') throw new ConflictException('Adjunto no disponible');
      throw unavailable(); // no public URL, token URL, redirect or uncertified bytes
    });
  }
  async remove(id: string, actor: string, query: Record<string, unknown>, body: unknown, idempotencyKey: unknown): Promise<never> {
    return this.transaction(async tx => {
      const { row, context } = await this.attachment(tx, id, actor);
      if (row.subidoPorId !== actor && context.rol !== 'ADMINISTRADOR') throw new ForbiddenException('Se requiere autor o administrador');
      if (context.archivado) throw new BadRequestException('El proyecto está archivado');
      noQueryOrBody(query, body); key(idempotencyKey);
      // Existing durable tombstone/outbox2B remains internal. Do not accept a
      // deletion while the supervised physical processor cannot be provisioned.
      throw unavailable();
    });
  }
}
