import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AttachmentPublicApi } from './public-api.repository';
import { AttachmentsController } from './attachments.controller';
import { ATTACHMENT_API } from '../application/public-api';
import { JwtStrategy } from '../../interfaces/http/jwt.strategy';
import { USUARIO_REPOSITORY } from '../../dominio/puertos/usuario.repository';
import type { PrismaService } from '../../infraestructura/prisma/prisma.service';

describe('§16 HTTP read boundary and closed operational gate (SQL double)', () => {
  let app: INestApplication; let api: AttachmentPublicApi; let token: string;
  let rows: unknown[][]; let sql: string[]; let secret: string | undefined;
  const metadata = { id: 'public-id', tareaId: 'task', nombreArchivo: 'synthetic.pdf', mimeType: 'application/pdf', tamanoBytes: 100,
    subidoPorId: 'actor', estado: 'ANALIZANDO', creadoEn: new Date('2026-01-01T00:00:00Z'), url: 'NEVER_EXPOSE', clave: 'NEVER_EXPOSE' };
  const context = { espacioId: 'space', proyectoId: 'project', archivado: false, rol: 'MIEMBRO' };
  const clock = { now: new Date('2026-12-01T00:00:00Z') };
  const tx = {
    $executeRaw: async (q: TemplateStringsArray) => { sql.push(q.join('?')); return 1; },
    $queryRaw: async (q: TemplateStringsArray | { sql: string }) => { sql.push(Array.isArray(q) ? q.join('?') : (q as { sql: string }).sql); return rows.shift() ?? []; },
    adjunto: { findUnique: async () => ({ tareaId: 'task' }) },
  };
  beforeAll(async () => {
    const config = { get: (name: string) => name === 'JWT_SECRET' ? 'isolated-test-secret-not-for-runtime' : secret } as unknown as ConfigService;
    api = new AttachmentPublicApi({ $transaction: async (fn: (arg: unknown) => unknown) => fn(tx) } as unknown as PrismaService, config);
    const module = await Test.createTestingModule({ imports: [PassportModule], controllers: [AttachmentsController], providers: [
      { provide: ATTACHMENT_API, useValue: api }, { provide: ConfigService, useValue: config }, JwtStrategy,
      { provide: USUARIO_REPOSITORY, useValue: { buscarPorId: async () => ({ id: 'actor', nombre: 'QA', email: 'qa@example.invalid', tokenVersion: 0 }) } },
    ] }).compile();
    app = module.createNestApplication({ logger: false }); app.setGlobalPrefix('api/v1'); await app.init();
    token = new JwtService({ secret: config.get('JWT_SECRET') }).sign({ sub: 'actor', tokenVersion: 0 });
  });
  beforeEach(() => { rows = []; sql = []; secret = 'cursor-test-only'.repeat(4); });
  afterAll(async () => { await app.close(); });
  const auth = (r: request.Test) => r.set('Authorization', `Bearer ${token}`);
  it.each(['get', 'post', 'delete'] as const)('JWT required for %s; token URL never authenticates', async method => {
    const route = method === 'delete' ? '/adjuntos/public-id' : '/tareas/task/adjuntos';
    expect((await request(app.getHttpServer())[method]('/api/v1' + route + '?access_token=' + token)).status).toBe(401); expect(sql).toEqual([]);
  });
  it('lists allowlisted metadata only and never exposes legacy/keys', async () => {
    rows = [[context], [clock], [{ id: 'reservation' }], [metadata]];
    const r = await auth(request(app.getHttpServer()).get('/api/v1/tareas/task/adjuntos'));
    expect(r.status).toBe(200); expect(r.body.meta).toEqual({ limite: 20, siguienteCursor: null });
    expect(r.body.datos[0]).toEqual({ id: metadata.id, tareaId: 'task', nombreArchivo: metadata.nombreArchivo, mimeType: metadata.mimeType,
      tamanoBytes: 100, subidoPorId: 'actor', estado: 'ANALIZANDO', creadoEn: metadata.creadoEn.toISOString() });
    const query = sql.at(-1)!; expect(query).toContain('a.url IS NULL'); expect(query).toContain('r."tareaId"=a."tareaId"');
    expect(query).toContain('ORDER BY'); expect(query).toContain('LIMIT');
    expect(sql.join(' ')).not.toMatch(/INSERT|UPDATE|DELETE FROM|ledger_adjuntos/i);
  });
  it('unrelated/nonexistent task is indistinguishable before cursor validation', async () => {
    rows = [[]]; const r = await auth(request(app.getHttpServer()).get('/api/v1/tareas/task/adjuntos?limite=invalid'));
    expect(r.status).toBe(404); expect(sql).toHaveLength(2);
  });
  it('requires dedicated cursor secret even for empty result', async () => {
    secret = undefined; rows = [[context]];
    expect((await auth(request(app.getHttpServer()).get('/api/v1/tareas/task/adjuntos'))).status).toBe(503);
    secret = 'qa-cursor-secret'.repeat(4);
    rows = [[context], [clock], Array.from({ length: 11 }, (_, i) => ({ id: String(i) }))];
    expect((await auth(request(app.getHttpServer()).get('/api/v1/tareas/task/adjuntos'))).status).toBe(503);
  });
  it.each(['limite=0', 'limite=101', 'cursor=x', 'cursor=' + 'x'.repeat(2049), 'page=1', 'limite=1&limite=2'])('rejects invalid list parameters %s', async query => {
    rows = [[context], [clock]];
    expect((await auth(request(app.getHttpServer()).get('/api/v1/tareas/task/adjuntos?' + query))).status).toBe(400);
  });
  it('binds cursor to actor/resource/limit and returns descending keyset', async () => {
    rows = [[context], [clock], [{ id: 'reservation' }], [metadata, { ...metadata, id: 'second' }]];
    const first = await auth(request(app.getHttpServer()).get('/api/v1/tareas/task/adjuntos?limite=1'));
    expect(first.status).toBe(200); expect(first.body.meta.siguienteCursor).toEqual(expect.any(String));
    rows = [[context], [clock], [{ id: 'reservation' }], []];
    const next = await auth(request(app.getHttpServer()).get('/api/v1/tareas/task/adjuntos').query({ limite: 1, cursor: first.body.meta.siguienteCursor }));
    expect(next.status).toBe(200); expect(next.body.datos).toEqual([]); expect(sql.at(-1)).toContain('(a."creadoEn",a.id)<');
    rows = [[context], [clock]];
    expect((await auth(request(app.getHttpServer()).get('/api/v1/tareas/other/adjuntos').query({ limite: 1, cursor: first.body.meta.siguienteCursor }))).status).toBe(400);
  });
  it('valid POST stops503 before consuming bytes/reserving quota (never fake202)', async () => {
    rows = [[context]];
    const r = await auth(request(app.getHttpServer()).post('/api/v1/tareas/task/adjuntos')).set('Idempotency-Key', 'one_intention').set('Content-Type', 'multipart/form-data; boundary=qa').send('--qa--');
    expect(r.status).toBe(503); expect(sql).toHaveLength(2); expect(JSON.stringify(r.body)).not.toMatch(/clave|digest|scanner|root/);
  });
  it('archived task writes rejected before gate', async () => {
    rows = [[{ ...context, archivado: true }]];
    expect((await auth(request(app.getHttpServer()).post('/api/v1/tareas/task/adjuntos'))).status).toBe(400);
    rows = [[{ ...context, archivado: true }], [metadata]];
    expect((await auth(request(app.getHttpServer()).delete('/api/v1/adjuntos/public-id')).set('Idempotency-Key', 'key')).status).toBe(400);
    rows = [[{ ...context, archivado: true }], [clock], []];
    expect((await auth(request(app.getHttpServer()).get('/api/v1/tareas/task/adjuntos'))).status).toBe(200);
  });
  it('encoding and missing key cannot pass upload gate', async () => {
    rows = [[context]];
    expect((await auth(request(app.getHttpServer()).post('/api/v1/tareas/task/adjuntos'))).status).toBe(400);
    rows = [[context]];
    const response = await auth(request(app.getHttpServer()).post('/api/v1/tareas/task/adjuntos')).set('Idempotency-Key', 'key').set('Content-Encoding', 'unsupported');
    expect(response.status).toBe(415);
  });
  it('ANALIZANDO409, LISTO503 without redirect; hidden metadata404', async () => {
    rows = [[context], [metadata]];
    expect((await auth(request(app.getHttpServer()).get('/api/v1/adjuntos/public-id/contenido'))).status).toBe(409);
    rows = [[context], [{ ...metadata, estado: 'LISTO' }]];
    const ready = await auth(request(app.getHttpServer()).get('/api/v1/adjuntos/public-id/contenido'));
    expect(ready.status).toBe(503); expect(ready.headers.location).toBeUndefined();
    rows = [[context], []]; expect((await auth(request(app.getHttpServer()).get('/api/v1/adjuntos/public-id/contenido'))).status).toBe(404);
  });
  it('DELETE enforces author/admin and is503 without false durable acceptance', async () => {
    rows = [[context], [{ ...metadata, subidoPorId: 'other' }]];
    expect((await auth(request(app.getHttpServer()).delete('/api/v1/adjuntos/public-id')).set('Idempotency-Key', 'key')).status).toBe(403);
    rows = [[context], [metadata]];
    expect((await auth(request(app.getHttpServer()).delete('/api/v1/adjuntos/public-id')).set('Idempotency-Key', 'key')).status).toBe(503);
    expect(sql.join(' ')).not.toMatch(/INSERT|UPDATE|DELETE FROM/);
  });
});
