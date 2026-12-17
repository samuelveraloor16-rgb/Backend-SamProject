import { BadRequestException, ConflictException, ForbiddenException, HttpException, Inject, Injectable, NotFoundException, Optional, PayloadTooLargeException, ServiceUnavailableException, UnprocessableEntityException, UnsupportedMediaTypeException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, type PrismaClient } from '@prisma/client';
import { createHash } from 'node:crypto';
import type { AttachmentApi, AttachmentDownload } from '../application/public-api';
import type { AttachmentRuntime } from './attachments-runtime';
import { ATTACHMENT_RUNTIME } from './attachments-runtime';
import { MultipartError, parseSingleFileUpload, validateUploadHeaders } from '../application/multipart';
import { UploadIntentProtocol, type UploadIntent } from '../application/upload-intent';
import { PrismaService } from '../../infraestructura/prisma/prisma.service';
import { CursorHistorialCodec } from '../../infraestructura/historial/cursor';
import type { AttachmentHmac } from './idempotency-hmac';
import { PrismaAttachmentRepository, type PublicAttachmentMetadata } from './prisma-attachments.repository';

type Tx = Prisma.TransactionClient;
type Context = { espacioId: string; proyectoId: string; archivado: boolean; rol: string };
type Metadata = { id: string; tareaId: string; nombreArchivo: string; mimeType: string; tamanoBytes: number;
  subidoPorId: string; estado: 'ANALIZANDO' | 'LISTO'; creadoEn: Date;
  reservaId?: string; clave?: string; version?: string | null; digest?: string | null; bytesReales?: bigint | number | string | null };

const unavailable = () => new ServiceUnavailableException('Servicio temporalmente no disponible; reintente');
const missing = () => new NotFoundException('Recurso no encontrado');
const empty = (body: unknown) => body === undefined || (!!body && typeof body === 'object' && !Array.isArray(body) && !Object.keys(body).length);
function noQueryOrBody(query: Record<string, unknown>, body: unknown): void {
  if (Object.keys(query).length || !empty(body)) throw new BadRequestException('Solicitud inválida');
}
function validKey(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}
function requireKey(value: unknown): string {
  if (!validKey(value)) throw new BadRequestException('Idempotency-Key inválida');
  return value;
}
const visible = Prisma.sql`a."reservaId" IS NOT NULL AND a.url IS NULL
 AND r."tareaId"=a."tareaId" AND r."actorId"=a."subidoPorId" AND r."espacioId"=p."espacioId"
 AND r.estado IN ('ANALIZANDO','LISTO') AND r."liberadoEn" IS NULL AND r."ioTerminadoEn" IS NOT NULL
 AND r.version IS NOT NULL AND r.digest ~ '^[a-f0-9]{64}$' AND r."bytesReales"=a."tamanoBytes"
 AND a."tamanoBytes" BETWEEN 1 AND 5242880 AND a."mimeType" IN ('application/pdf','image/jpeg','image/png')
 AND (r.estado<>'LISTO' OR (length(r."evidenciaMotor")>0 AND length(r."evidenciaPolitica")>0))`;

/** Public read boundary plus fail-closed operational gate. Without an injected
 * validated runtime (env ADJUNTOS_ENABLED=true and private resources ready),
 * all writes/downloads stay 503 after authorization and validation. */
@Injectable()
export class AttachmentPublicApi implements AttachmentApi {
  private readonly runtime?: AttachmentRuntime;
  private readonly repository?: PrismaAttachmentRepository;
  constructor(private readonly db: PrismaService, private readonly config: ConfigService,
    @Optional() @Inject(ATTACHMENT_RUNTIME) runtime?: AttachmentRuntime | null) {
    this.runtime = runtime ?? undefined;
    if (runtime) this.repository = new PrismaAttachmentRepository(this.db as unknown as Pick<PrismaClient, '$transaction'>);
  }
  private async transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    try { return await this.db.$transaction(work); }
    catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError) throw unavailable();
      throw e;
    }
  }
  private async context(tx: Tx, task: string, actor: string): Promise<Context> {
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
    const rows = await tx.$queryRaw<Metadata[]>(Prisma.sql`SELECT a.id,a."tareaId",a."nombreArchivo",a."mimeType",a."tamanoBytes",a."subidoPorId",r.estado,a."creadoEn",
      r.id AS "reservaId", r.clave AS clave, r.version AS version, r.digest AS digest, r."bytesReales" AS "bytesReales"
      FROM adjuntos a JOIN reservas_adjuntos r ON r.id=a."reservaId" JOIN tareas t ON t.id=a."tareaId" JOIN proyectos p ON p.id=t."proyectoId"
      WHERE a.id=${id} AND a."tareaId"=${hint.tareaId} AND p.id=${context.proyectoId} AND p."espacioId"=${context.espacioId} AND p."eliminadoEn" IS NULL AND ${visible}`);
    if (!rows[0]) throw missing();
    return { row: rows[0], context };
  }
  private nestMultipart(e: MultipartError): HttpException {
    if (e.status === 413) return new PayloadTooLargeException(e.message);
    if (e.status === 415) return new UnsupportedMediaTypeException(e.message);
    if (e.status === 422) return new UnprocessableEntityException(e.message);
    return new BadRequestException(e.message);
  }
  private async repoCall<T>(work: () => Promise<T>): Promise<T> {
    try { return await work(); }
    catch (e) {
      if (e instanceof HttpException) throw e;
      if (e instanceof Prisma.PrismaClientKnownRequestError) throw unavailable();
      throw unavailable();
    }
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
      const candidates = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM reservas_adjuntos
        WHERE "tareaId"=${task} AND "espacioId"=${context.espacioId}
        AND estado IN ('ANALIZANDO','LISTO') AND "liberadoEn" IS NULL LIMIT 11`;
      if (candidates.length > 10) throw unavailable();
      if (!candidates.length) return { datos: [], meta: { limite: limit, siguienteCursor: null } };
      const after = cursor ? Prisma.sql`AND (a."creadoEn",a.id)<(${new Date(cursor.fecha)},${cursor.id})` : Prisma.empty;
      const rows = await tx.$queryRaw<Metadata[]>(Prisma.sql`SELECT a.id,a."tareaId",a."nombreArchivo",a."mimeType",a."tamanoBytes",a."subidoPorId",r.estado,a."creadoEn"
        FROM adjuntos a JOIN reservas_adjuntos r ON r.id=a."reservaId" JOIN tareas t ON t.id=a."tareaId" JOIN proyectos p ON p.id=t."proyectoId"
        WHERE a."tareaId"=${task} AND p.id=${context.proyectoId} AND p."espacioId"=${context.espacioId} AND p."eliminadoEn" IS NULL
        AND r.id IN (${Prisma.join(candidates.map(r => r.id))})
        AND ${visible} AND a."creadoEn" <= ${new Date(cut)} ${after}
        ORDER BY a."creadoEn" DESC,a.id DESC LIMIT ${limit + 1}`);
      const page = rows.slice(0, limit); const last = page.at(-1);
      return { datos: page.map(r => ({ id: r.id, tareaId: r.tareaId, nombreArchivo: r.nombreArchivo, mimeType: r.mimeType,
        tamanoBytes: r.tamanoBytes, subidoPorId: r.subidoPorId, estado: r.estado, creadoEn: r.creadoEn.toISOString() })),
      meta: { limite: limit, siguienteCursor: rows.length > limit && last ? codec.encode({ v: 1, scope, corte: cut, fecha: last.creadoEn.toISOString(), id: last.id }) : null } };
    });
  }
  async upload(task: string, actor: string, query: Record<string, unknown>, headers: Record<string, unknown>, stream?: AsyncIterable<Uint8Array>): Promise<unknown> {
    const gate = !!(this.runtime && this.repository);
    const initial = await this.transaction(async tx => {
      const context = await this.context(tx, task, actor);
      if (!gate) {
        if (context.archivado) throw new BadRequestException('El proyecto está archivado');
        if (Object.keys(query).length) throw new BadRequestException('Solicitud inválida');
        requireKey(headers['idempotency-key']);
        if (headers['content-encoding'] !== undefined && headers['content-encoding'] !== 'identity') throw new UnsupportedMediaTypeException('Tipo de archivo no permitido');
        const type = headers['content-type'];
        if (typeof type !== 'string' || !/^multipart\/form-data;\s*boundary=(?:"[^"\r\n]{1,70}"|[A-Za-z0-9'()+_,./:=?-]{1,70})$/i.test(type)) throw new BadRequestException('Multipart inválido');
        throw unavailable();
      }
      const rawKey = headers['idempotency-key'];
      if (context.archivado) {
        if (!validKey(rawKey)) throw new BadRequestException('El proyecto está archivado');
        const exists = await this.repository!.hasConfirmedPost(actor, this.runtime!.hmac.keyHmac(actor, 'POST_ADJUNTO', rawKey));
        if (!exists) throw new BadRequestException('El proyecto está archivado');
        return { archived: true as const, idKey: rawKey, contentType: '' };
      }
      if (Object.keys(query).length) throw new BadRequestException('Solicitud inválida');
      const idKey = requireKey(rawKey);
      let contentType: string;
      try { contentType = validateUploadHeaders(headers).contentType; }
      catch (e) { if (e instanceof MultipartError) throw this.nestMultipart(e); throw e; }
      return { archived: false as const, idKey, contentType };
    });
    if (!initial.archived && !gate) throw unavailable(); // unreachable: closed gate already threw
    let contentType = initial.contentType;
    if (initial.archived) {
      if (Object.keys(query).length) throw new BadRequestException('Solicitud inválida');
      try { contentType = validateUploadHeaders(headers).contentType; }
      catch (e) { if (e instanceof MultipartError) throw this.nestMultipart(e); throw e; }
    }
    if (!this.runtime || !this.repository) throw unavailable();
    if (initial.archived) {
      // Confirmed replay on archived project allowed only with same key + exact content.
      // Validation of body occurs only after a confirmed visible marker was present.
    }
    if (!stream) throw unavailable();
    let parsed;
    try { parsed = await parseSingleFileUpload(stream, contentType); }
    catch (e) { if (e instanceof MultipartError) throw this.nestMultipart(e); throw e; }
    const hmac = this.runtime.hmac;
    const scope = hmac.scope(actor, 'POST_ADJUNTO', task, initial.idKey, [parsed.filename, parsed.mimeType, Number(parsed.length), parsed.digest]);
    if (initial.archived) {
      const replay = await this.repoCall(() => this.repository!.replayUpload(scope));
      if (replay) return replay;
      throw new BadRequestException('El proyecto está archivado');
    }
    const reservation = await this.repoCall(() => this.repository!.reserve(scope));
    if ('replay' in reservation) {
      if (reservation.replay === 'replay') {
        const existing = await this.repoCall(() => this.repository!.replayUpload(scope));
        if (existing) return existing;
        throw unavailable();
      }
      if (reservation.replay === 'conflict') throw new ConflictException('Conflicto de solicitud');
      throw new ConflictException('Solicitud en curso');
    }
    const intent: UploadIntent = {
      claim: { id: reservation.id, generation: reservation.attempt.generation, fence: reservation.attempt.fence, leaseUntil: reservation.attempt.leaseUntil },
      key: reservation.key, digest: parsed.digest, bytes: parsed.length, filename: parsed.filename, mimeType: parsed.mimeType,
    };
    const controller = new AbortController();
    const deadline = Date.now() + 60000;
    const timer = setTimeout(() => controller.abort(), 60000);
    try {
      const protocol = new UploadIntentProtocol(this.repository, this.runtime.storage, hmac);
      const body = (async function* () { yield parsed.bytes; })();
      const observation = await protocol.put(scope, intent, body, controller.signal, deadline);
      if (observation.kind !== 'present' || observation.object.key !== reservation.key ||
          observation.object.digest !== parsed.digest || observation.bytes !== parsed.length ||
          !observation.object.version || observation.object.version === 'null') throw unavailable();
      const metadata = await this.repoCall(() => this.repository!.confirmReceived2D(intent.claim,
        { object: observation.object, bytes: observation.bytes }, { filename: parsed.filename, mimeType: parsed.mimeType }));
      if (!metadata) throw unavailable();
      return metadata;
    } finally { clearTimeout(timer); }
  }
  async content(id: string, actor: string, query: Record<string, unknown>, body: unknown): Promise<unknown> {
    const row = await this.transaction(async tx => {
      const { row: found } = await this.attachment(tx, id, actor);
      noQueryOrBody(query, body);
      if (found.estado === 'ANALIZANDO') throw new ConflictException('Adjunto no disponible');
      if (!this.runtime) throw unavailable();
      return found;
    });
    if (!this.runtime) throw unavailable();
    if (!row.clave || !row.version || !row.digest || !['application/pdf', 'image/png', 'image/jpeg'].includes(row.mimeType) ||
        row.tamanoBytes < 1 || row.tamanoBytes > 5242880) throw unavailable();
    const bytesReal = typeof row.bytesReales === 'bigint' ? row.bytesReales : row.bytesReales != null ? BigInt(row.bytesReales) : 0n;
    if (bytesReal !== BigInt(row.tamanoBytes)) throw unavailable();
    const object = { key: row.clave, version: row.version, digest: row.digest };
    let buffer: Buffer;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    try {
      const iterable = await this.runtime.storage.read(object, controller.signal);
      const chunks: Buffer[] = []; let total = 0; const hash = createHash('sha256');
      for await (const chunk of iterable) {
        if (controller.signal.aborted) throw new Error('ADJUNTO_ABORT');
        total += chunk.byteLength;
        if (total > 5242880) throw new Error('ADJUNTO_SIZE');
        hash.update(chunk); chunks.push(Buffer.from(chunk));
      }
      buffer = Buffer.concat(chunks, total);
      if (buffer.length !== row.tamanoBytes || hash.digest('hex') !== object.digest) throw new Error('ADJUNTO_DIGEST');
    } catch { throw unavailable(); }
    finally { clearTimeout(timer); }
    await this.transaction(async tx => {
      const { row: again } = await this.attachment(tx, id, actor);
      if (again.estado === 'ANALIZANDO') throw new ConflictException('Adjunto no disponible');
      if (again.estado !== 'LISTO' || again.reservaId !== row.reservaId || again.clave !== row.clave ||
          again.version !== row.version || again.digest !== row.digest || again.tamanoBytes !== row.tamanoBytes) throw unavailable();
    });
    const filename = row.mimeType === 'application/pdf' ? 'adjunto.pdf' : row.mimeType === 'image/jpeg' ? 'adjunto.jpg' : 'adjunto.png';
    const headers: Record<string, string> = {
      'Content-Type': row.mimeType, 'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': String(buffer.length), 'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'",
    };
    const download: AttachmentDownload = { binary: true, headers, body: buffer };
    return download;
  }
  async remove(id: string, actor: string, query: Record<string, unknown>, body: unknown, idempotencyKey: unknown): Promise<unknown> {
    try {
      const first = await this.transaction(async tx => {
        const { row, context } = await this.attachment(tx, id, actor);
        if (row.subidoPorId !== actor && context.rol !== 'ADMINISTRADOR') throw new ForbiddenException('Se requiere autor o administrador');
        if (context.archivado) throw new BadRequestException('El proyecto está archivado');
        noQueryOrBody(query, body); const idKey = requireKey(idempotencyKey);
        if (!this.runtime) throw unavailable();
        return { row, context, idKey };
      });
      if (!this.runtime || !this.repository) throw unavailable();
      const { row, idKey } = first;
      if (!row.reservaId) throw unavailable();
      const scope = this.runtime.hmac.scope(actor, 'DELETE_ADJUNTO', row.reservaId, idKey, [row.reservaId]);
      const status = await this.repoCall(() => this.repository!.lookup(scope));
      if (status === 'conflict') throw new ConflictException('Conflicto de solicitud');
      if (status === 'pending') throw new ConflictException('Solicitud en curso');
      if (status === 'replay') return { id, estado: 'ELIMINACION_PENDIENTE' };
      await this.repoCall(() => this.repository!.requestDeletion(scope));
      return { id, estado: 'ELIMINACION_PENDIENTE' };
    } catch (e) {
      if (e instanceof NotFoundException && this.runtime && validKey(idempotencyKey)) {
        const replay = await this.deletionReplay(id, actor, idempotencyKey);
        if (replay) return replay;
      }
      throw e;
    }
  }
  private async deletionReplay(id: string, actor: string, idKey: string): Promise<{ id: string; estado: 'ELIMINACION_PENDIENTE' } | null> {
    if (!this.runtime || !this.repository) return null;
    let reservaId: string | undefined;
    try {
      await this.transaction(async tx => {
        const [row] = await tx.$queryRaw<{ id: string }[]>`SELECT r.id FROM reservas_adjuntos r
          LEFT JOIN adjuntos a ON a."reservaId"=r.id WHERE r.id=${id} OR a.id=${id} LIMIT 1`;
        reservaId = row?.id;
      });
    } catch { return null; }
    if (!reservaId) return null;
    const resource = reservaId;
    const scope = this.runtime.hmac.scope(actor, 'DELETE_ADJUNTO', resource, idKey, [resource]);
    try {
      const status = await this.repository.lookup(scope);
      if (status === 'conflict') throw new ConflictException('Conflicto de solicitud');
      if (status === 'pending') throw new ConflictException('Solicitud en curso');
      return status === 'replay' ? { id, estado: 'ELIMINACION_PENDIENTE' } : null;
    } catch (e) {
      if (e instanceof ConflictException) throw e;
      return null;
    }
  }
}