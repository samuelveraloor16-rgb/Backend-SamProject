import { createServer, type Server, type Socket } from 'node:net';
import { createHash } from 'node:crypto';
import { ClamAvScanner } from './clamav-scanner';
import type { PrivateObjectStorage } from '../application/ports';

describe('ClamAV protocol adapter (daemon double, NOT real malware QA)', () => {
  const bytes = Buffer.from('synthetic scanner transport fixture');
  const object = { key: 'adjuntos/fixture', version: 'v1', digest: createHash('sha256').update(bytes).digest('hex') };
  let server: Server; let port: number; let verdict: string; let version: string; let received: Buffer;
  const sockets = new Set<Socket>();
  const storage = { read: jest.fn(async () => (async function* () { yield bytes; })()) } as unknown as PrivateObjectStorage;
  const inspect = () => new ClamAvScanner(storage, { host: '127.0.0.1', port, approvedVersion: 'ClamAV test-engine/test-signatures', policy: 'qa-policy', timeoutMs: 1000 }).inspect(object, new AbortController().signal);
  beforeEach(async () => {
    verdict = 'stream: OK'; version = 'ClamAV test-engine/test-signatures'; received = Buffer.alloc(0);
    server = createServer(socket => {
      sockets.add(socket); socket.on('close', () => sockets.delete(socket)); socket.on('error', () => undefined);
      let buffer = Buffer.alloc(0); let command = false;
      socket.on('data', (chunk: Buffer) => {
        buffer = Buffer.concat([buffer, chunk]);
        if (!command) {
          const end = buffer.indexOf(0); if (end < 0) return;
          const cmd = buffer.subarray(0, end).toString(); buffer = buffer.subarray(end + 1); command = true;
          if (cmd === 'zVERSION') { socket.end(version + '\0'); return; }
          if (cmd !== 'zINSTREAM') { socket.destroy(); return; }
        }
        while (buffer.length >= 4) {
          const size = buffer.readUInt32BE(); if (buffer.length < size + 4) return;
          received = Buffer.concat([received, buffer.subarray(4, size + 4)]); buffer = buffer.subarray(size + 4);
          if (!size) { socket.end(verdict + '\0'); return; }
        }
      });
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    port = (server.address() as { port: number }).port;
  });
  afterEach(async () => { for (const s of sockets) s.destroy(); await new Promise<void>(resolve => server.close(() => resolve())); });
  it('streams exact bytes and binds clean verdict to digest/version/motor/policy', async () => {
    expect(await inspect()).toEqual({ kind: 'clean', object, engine: version, policy: 'qa-policy' }); expect(received).toEqual(bytes);
  });
  it('does not autopass infected files', async () => { verdict = 'stream: Test-Signature FOUND'; expect(await inspect()).toEqual({ kind: 'infected' }); });
  it('does not mistake scanner errors for clean', async () => { verdict = 'INSTREAM size limit exceeded. ERROR'; expect(await inspect()).toEqual({ kind: 'unknown' }); });
  it('fails closed for changed signature version', async () => { version = 'ClamAV different/signatures'; expect(await inspect()).toEqual({ kind: 'unavailable' }); expect(received.length).toBe(0); });
  it('fails closed when bytes differ from final object digest', async () => {
    const scanner = new ClamAvScanner(storage, { host: '127.0.0.1', port, approvedVersion: version, policy: 'qa', timeoutMs: 1000 });
    expect(await scanner.inspect({ ...object, digest: '0'.repeat(64) }, new AbortController().signal)).toEqual({ kind: 'unavailable' });
  });
  it('fails closed when daemon is unavailable or caller cancelled', async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    expect(await inspect()).toEqual({ kind: 'unavailable' });
    const controller = new AbortController(); controller.abort();
    const scanner = new ClamAvScanner(storage, { host: '127.0.0.1', port, approvedVersion: version, policy: 'qa', timeoutMs: 1000 });
    expect(await scanner.inspect(object, controller.signal)).toEqual({ kind: 'unavailable' });
  });
});
