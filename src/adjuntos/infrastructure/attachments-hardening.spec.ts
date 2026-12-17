import { createHash, randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  MAX_BODY, MAX_FILE, MultipartError, parseMultipartBoundary, parseSingleFileUpload, validateUploadHeaders,
} from '../application/multipart';
import { WindowsPrivateStorage } from './windows-private-storage';
import { AttachmentHmac } from './idempotency-hmac';
import { ATTACHMENT_RUNTIME, createAttachmentRuntime, type AttachmentRuntime } from './attachments-runtime';
import { AttachmentsWorkerService } from './attachments-worker.service';

@Injectable()
class RuntimeConsumer {
  constructor(@Optional() @Inject(ATTACHMENT_RUNTIME) readonly runtime: AttachmentRuntime | null) {}
}

function build(
  content: Buffer,
  options: { boundary?: string; disposition?: string; mime?: string; extraHeaders?: string; suffix?: string } = {},
): { body: Buffer; contentType: string; boundary: string } {
  const boundary = options.boundary ?? 'qaBoundary123';
  const disposition = options.disposition ?? 'form-data; name="archivo"; filename="informe.pdf"';
  const mime = options.mime ?? 'application/pdf';
  const extra = options.extraHeaders ? options.extraHeaders + '\r\n' : '';
  const suffix = options.suffix ?? '--';
  const head = `--${boundary}\r\nContent-Disposition: ${disposition}\r\nContent-Type: ${mime}\r\n${extra}\r\n`;
  const tail = `\r\n--${boundary}${suffix}`;
  return { boundary, contentType: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat([Buffer.from(head, 'utf8'), content, Buffer.from(tail, 'latin1')]) };
}
async function* stream(body: Buffer, chunk = 17): AsyncIterable<Uint8Array> {
  for (let i = 0; i < body.length; i += chunk) yield body.subarray(i, i + chunk);
}
async function expectMultipart(promise: Promise<unknown>, status: number, message?: RegExp): Promise<void> {
  await expect(promise).rejects.toBeInstanceOf(MultipartError);
  await expect(promise).rejects.toMatchObject({ status, ...(message ? { message: expect.stringMatching(message) } : {}) });
}

describe('multipart estricto de un archivo (RF-09, contrato 16)', () => {
  const pdf = Buffer.from('%PDF-1.4\nsynthetic\n%%EOF', 'latin1');
  it('acepta un PDF valido y calcula digest/tamano exactos', async () => {
    const { body, contentType } = build(pdf);
    const parsed = await parseSingleFileUpload(stream(body), contentType);
    expect(parsed.filename).toBe('informe.pdf');
    expect(parsed.mimeType).toBe('application/pdf');
    expect(parsed.length).toBe(BigInt(pdf.length));
    expect(parsed.digest).toBe(createHash('sha256').update(pdf).digest('hex'));
    expect(parsed.bytes.equals(pdf)).toBe(true);
  });
  it('acepta nombre Unicode valido y PNG/JPEG con magia correcta', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    let b = build(png, { disposition: 'form-data; name="archivo"; filename="foto-\u00f1.png"', mime: 'image/png' });
    expect((await parseSingleFileUpload(stream(b.body), b.contentType)).mimeType).toBe('image/png');
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
    b = build(jpg, { disposition: 'form-data; name="archivo"; filename="x.jpeg"', mime: 'image/jpeg' });
    expect((await parseSingleFileUpload(stream(b.body), b.contentType)).mimeType).toBe('image/jpeg');
  });
  it('rechaza campos extra, archivo ausente, multipart multiple y epilogo no permitido', async () => {
    const field = Buffer.from('--b\r\nContent-Disposition: form-data; name="otro"\r\n\r\nx\r\n--b--', 'latin1');
    await expectMultipart(parseSingleFileUpload(stream(field), 'multipart/form-data; boundary=b'), 400);
    const noFile = build(pdf, { disposition: 'form-data; name="archivo"' });
    await expectMultipart(parseSingleFileUpload(stream(noFile.body), noFile.contentType), 400);
    const multi = build(pdf, { suffix: '--\r\n--qaBoundary123\r\nContent-Disposition: form-data; name="archivo"; filename="b.pdf"\r\nContent-Type: application/pdf\r\n\r\nx\r\n--qaBoundary123--' });
    await expectMultipart(parseSingleFileUpload(stream(multi.body), multi.contentType), 400);
    const epilogue = build(pdf, { suffix: '--\r\nextra' });
    await expectMultipart(parseSingleFileUpload(stream(epilogue.body), epilogue.contentType), 400);
    const extraHeader = build(pdf, { extraHeaders: 'X-Injected: yes' });
    await expectMultipart(parseSingleFileUpload(stream(extraHeader.body), extraHeader.contentType), 400);
    const preamble = Buffer.concat([Buffer.from('preamble\r\n', 'latin1'), build(pdf).body]);
    await expectMultipart(parseSingleFileUpload(stream(preamble), build(pdf).contentType), 400);
  });
  it('rechaza MIME/ext/firma inconsistentes y nombres con controles/separadores', async () => {
    const magicMismatch = build(pdf, { mime: 'image/png', disposition: 'form-data; name="archivo"; filename="falso.png"' });
    await expectMultipart(parseSingleFileUpload(stream(magicMismatch.body), magicMismatch.contentType), 422);
    const extMismatch = build(pdf, { disposition: 'form-data; name="archivo"; filename="informe.txt"' });
    await expectMultipart(parseSingleFileUpload(stream(extMismatch.body), extMismatch.contentType), 422);
    for (const name of ['a/b.pdf', 'a\\b.pdf', 'a\u0000b.pdf', 'x'.repeat(181) + '.pdf']) {
      const b = build(pdf, { disposition: `form-data; name="archivo"; filename="${name}"` });
      await expectMultipart(parseSingleFileUpload(stream(b.body), b.contentType), 422);
    }
    const badMime = build(pdf, { mime: 'text/html' });
    await expectMultipart(parseSingleFileUpload(stream(badMime.body), badMime.contentType), 415);
    const empty = build(Buffer.alloc(0));
    await expectMultipart(parseSingleFileUpload(stream(empty.body), empty.contentType), 422);
  });
  it('aplica limite de 5MiB+64KiB al cuerpo y valida headers antes de consumir', async () => {
    expect(MAX_FILE).toBe(5242880); expect(MAX_BODY).toBe(5308416);
    const tooBigContent = Buffer.alloc(MAX_FILE + 1, 0x41);
    const b = build(tooBigContent);
    await expectMultipart(parseSingleFileUpload(stream(b.body, 65536), b.contentType), 413);
    const headers = validateUploadHeaders({ 'content-type': 'multipart/form-data; boundary=abc', 'content-length': String(MAX_BODY) });
    expect(headers.boundary).toBe('abc');
    expect(() => validateUploadHeaders({ 'content-type': 'multipart/form-data; boundary=abc', 'content-length': String(MAX_BODY + 1) }))
      .toThrow(MultipartError);
    try { validateUploadHeaders({ 'content-type': 'multipart/form-data; boundary=abc', 'content-length': '1' }); }
    catch { throw Error('unexpected'); }
    expect(() => validateUploadHeaders({ 'content-type': 'multipart/form-data; boundary=abc', 'content-length': '1', 'transfer-encoding': 'chunked' }))
      .toThrow(MultipartError);
    try { validateUploadHeaders({ 'content-type': 'multipart/form-data; boundary=abc', 'content-encoding': 'gzip' }); throw Error('expected'); }
    catch (e) { expect(e).toMatchObject({ status: 415 }); }
    expect(() => parseMultipartBoundary('multipart/form-data; boundary=' + 'x'.repeat(71))).toThrow(MultipartError);
  });
});

describe('AttachmentHmac y runtime fail-closed', () => {
  it('keyHmac coincide con keyHmac de scope y exige secreto', () => {
    const h = new AttachmentHmac('s'.repeat(32), 'ns-v1');
    const scope = h.scope('actor', 'POST_ADJUNTO', 'task', 'idem-key', ['a']);
    expect(h.keyHmac('actor', 'POST_ADJUNTO', 'idem-key')).toBe(scope.keyHmac);
    expect(() => new AttachmentHmac('short', 'ns-v1')).toThrow('ADJUNTOS_SECRET_REQUIRED');
  });
  it('sin ADJUNTOS_ENABLED=true el runtime es null (gate cerrado)', async () => {
    expect(await createAttachmentRuntime({})).toBeNull();
    expect(await createAttachmentRuntime({ ADJUNTOS_ENABLED: 'TRUE' })).toBeNull();
  });
  it('el provider de runtime que resuelve null compila e inyecta sin fallar', async () => {
    const module = await Test.createTestingModule({ providers: [
      { provide: ATTACHMENT_RUNTIME, useFactory: async () => null },
      RuntimeConsumer,
    ] }).compile();
    expect(module.get(RuntimeConsumer).runtime ?? null).toBeNull();
    await module.close();
  });
  it('el worker mantiene nextAt dentro de los limites durables aun con desfase de reloj', async () => {
    const worker = new AttachmentsWorkerService({} as never, null);
    const retry = jest.fn(async () => true);
    (worker as unknown as { deletions: { retry: typeof retry } }).deletions = { retry };
    const now = Date.now();
    const spy = jest.spyOn(Date, 'now').mockReturnValue(now);
    try {
      const claim = { id: 'reservation', generation: 0n, fence: 0n, leaseUntil: now + 120000 };
      for (const attempts of [0, 1, 2, 6, 20]) {
        retry.mockClear();
        await (worker as unknown as { retryDeletion(c: unknown, a: number): Promise<void> }).retryDeletion(claim, attempts);
        const nextAt = (retry as unknown as jest.Mock).mock.calls[0]![1] as number;
        expect(nextAt).toBeGreaterThanOrEqual(now + 60000);
        expect(nextAt).toBeLessThanOrEqual(now + 3600000);
      }
    } finally { spy.mockRestore(); }
  });
  it('con configuracion incompleta o no segura devuelve null sin lanzar', async () => {
    expect(await createAttachmentRuntime({ ADJUNTOS_ENABLED: 'true' })).toBeNull();
    expect(await createAttachmentRuntime({ ADJUNTOS_ENABLED: 'true', ADJUNTOS_ENVIRONMENT: 'development',
      ADJUNTOS_STORAGE_ROOT: path.resolve('nonexistent-qa-root'), ADJUNTOS_IDEMPOTENCIA_SECRET: 'a'.repeat(32),
      ADJUNTOS_CURSOR_SECRET: 'b'.repeat(32), ADJUNTOS_CLAMAV_HOST: '192.168.1.10', ADJUNTOS_CLAMAV_PORT: '3310',
      ADJUNTOS_CLAMAV_APPROVED_VERSION: 'ClamAV fake', ADJUNTOS_CLAMAV_POLICY: 'p' })).toBeNull();
    expect(await createAttachmentRuntime({ ADJUNTOS_ENABLED: 'true', ADJUNTOS_ENVIRONMENT: 'production',
      ADJUNTOS_STORAGE_ROOT: path.resolve('.'), ADJUNTOS_IDEMPOTENCIA_SECRET: 'a'.repeat(32),
      ADJUNTOS_CURSOR_SECRET: 'b'.repeat(32), ADJUNTOS_CLAMAV_HOST: '127.0.0.1', ADJUNTOS_CLAMAV_PORT: '3310',
      ADJUNTOS_CLAMAV_APPROVED_VERSION: 'ClamAV 1.5.5', ADJUNTOS_CLAMAV_POLICY: 'p' })).toBeNull();
  });
});

const qaRoot = process.env.ADJUNTOS_WINDOWS_QA_ROOT;
describe('WindowsPrivateStorage: rechazos sin efectos', () => {
  it('rechaza entorno no development/plataforma y configuracion invalida', async () => {
    await expect(WindowsPrivateStorage.create({ environment: 'production', root: path.resolve('qa'), repositoryRoots: [process.cwd()] }))
      .rejects.toThrow('LOCAL_STORAGE_PLATFORM_UNSUPPORTED');
    await expect(WindowsPrivateStorage.create({ environment: 'development', root: 'relative', repositoryRoots: [process.cwd()] }))
      .rejects.toThrow('LOCAL_STORAGE_CONFIGURATION_INVALID');
    await expect(WindowsPrivateStorage.create({ environment: 'development', root: path.resolve('qa'), repositoryRoots: [] }))
      .rejects.toThrow('LOCAL_STORAGE_CONFIGURATION_INVALID');
  });
});
(qaRoot ? describe : describe.skip)('WindowsPrivateStorage QA real (root privado provisionado)', () => {
  it('put no-clobber, observe/read con digest, borrado exacto y fence permanente', async () => {
    const root = path.resolve(qaRoot!);
    await mkdir(root, { recursive: true });
    const storage = await WindowsPrivateStorage.create({ environment: 'development', root, repositoryRoots: [process.cwd()] });
    const bytes = Buffer.from('%PDF-1.4 qa windows adapter\n%%EOF', 'latin1');
    const digest = createHash('sha256').update(bytes).digest('hex');
    const key = `adjuntos/${randomUUID()}` as Parameters<WindowsPrivateStorage['put']>[0]['key'];
    const signal = new AbortController().signal;
    const put = await storage.put({ key, body: stream(bytes, 5), maxBytes: BigInt(bytes.length),
      expectedDigest: digest, expectedBytes: BigInt(bytes.length), noClobber: true, signal, deadline: Date.now() + 30000 });
    expect(put.kind).toBe('present');
    if (put.kind !== 'present') throw Error('unreachable');
    expect(put.bytes).toBe(BigInt(bytes.length));
    expect(put.object.version).toMatch(/^[0-9a-f-]{36}$/);
    expect(put.ioEnded).toBe(true);
    // No-clobber: permanent key directory fences a second writer.
    const second = await storage.put({ key, body: stream(bytes), maxBytes: BigInt(bytes.length),
      expectedDigest: digest, expectedBytes: BigInt(bytes.length), noClobber: true, signal, deadline: Date.now() + 30000 });
    expect(second.kind).toBe('uncertain');
    const observed = await storage.observe(key, put.object.version);
    expect(observed).toMatchObject({ kind: 'present', ioEnded: true, object: { key, version: put.object.version, digest } });
    expect((await storage.observe(key, randomUUID())).kind).toBe('uncertain');
    const chunks: Buffer[] = [];
    for await (const chunk of await storage.read(put.object, signal)) chunks.push(Buffer.from(chunk));
    expect(Buffer.concat(chunks).equals(bytes)).toBe(true);
    const deleted = await storage.deleteExact(key, put.object.version, signal);
    expect(deleted).toEqual({ kind: 'absent-confirmed', ioEnded: true });
    expect((await storage.observe(key, put.object.version)).kind).toBe('uncertain');
    await expect(storage.read(put.object, signal)).rejects.toThrow('LOCAL_STORAGE_DELETED');
    // Deleted marker is permanent: a repeated exact delete still confirms absence.
    expect(await storage.deleteExact(key, put.object.version, signal)).toEqual({ kind: 'absent-confirmed', ioEnded: true });
    // Traversal/invalid keys never touch the filesystem.
    const badKey = 'adjuntos/../../outside' as typeof key;
    expect((await storage.put({ key: badKey, body: stream(bytes), maxBytes: 10n, expectedDigest: digest,
      expectedBytes: 10n, noClobber: true, signal, deadline: Date.now() + 30000 })).kind).toBe('uncertain');
    expect((await storage.deleteExact(badKey, put.object.version, signal)).kind).toBe('uncertain');
  }, 60000);
});