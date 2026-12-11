import { createConnection, type Socket } from 'node:net';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import type { MalwareScanner, PrivateObjectStorage } from '../application/ports';
import type { ObjectIdentity, Scan } from '../domain/attachment';

/** Real ClamAV clamd protocol, loopback-only, no shell/filesystem path handed to
 * daemon. VERSION must match the operator-approved signature/motor version.
 * No default approval, no fake fallback, no registration in active runtime.
 * A clean verdict is not structural validation or permission to finalize2D. */
export class ClamAvScanner implements MalwareScanner {
  constructor(private readonly storage: PrivateObjectStorage, private readonly config: Readonly<{
    host: '127.0.0.1' | '::1'; port: number; approvedVersion: string; policy: string; timeoutMs: number;
  }>) {
    if (!['127.0.0.1', '::1'].includes(config.host) || !Number.isInteger(config.port) || config.port < 1 || config.port > 65535 ||
        !config.approvedVersion.startsWith('ClamAV ') || /[\r\n\0]/.test(config.approvedVersion) ||
        !config.policy.trim() || !Number.isSafeInteger(config.timeoutMs) || config.timeoutMs < 1 || config.timeoutMs > 60000) throw new Error('SCANNER_CONFIGURATION_INVALID');
  }
  private async exchange(command: string, signal: AbortSignal, write?: (socket: Socket) => Promise<void>): Promise<string> {
    signal.throwIfAborted();
    const socket = createConnection({ host: this.config.host, port: this.config.port });
    const timer = setTimeout(() => socket.destroy(new Error('SCANNER_TIMEOUT')), this.config.timeoutMs);
    const abort = () => socket.destroy(new Error('SCANNER_CANCELLED'));
    signal.addEventListener('abort', abort, { once: true });
    // Response listener installed before connection/write; cap untrusted daemon
    // output. Rejections are observed immediately even while storage is read.
    let writeDone = !write;
    const response = new Promise<string>((resolve, reject) => {
      let buffer = Buffer.alloc(0); let done = false;
      socket.on('error', reject);
      socket.on('close', () => { if (!done) reject(new Error('SCANNER_TRUNCATED')); });
      socket.on('data', (chunk: Buffer) => {
        buffer = Buffer.concat([buffer, chunk]);
        if (buffer.length > 4096) { socket.destroy(new Error('SCANNER_RESPONSE_LIMIT')); return; }
        const end = buffer.indexOf(0);
        if (end >= 0) {
          done = true;
          if (!writeDone || end !== buffer.length - 1) reject(new Error('SCANNER_RESPONSE_INVALID'));
          else resolve(buffer.subarray(0, end).toString('utf8'));
        }
      });
    });
    void response.catch(() => undefined);
    try {
      await once(socket, 'connect', { signal });
      socket.write(`z${command}\0`);
      if (write) { await write(socket); writeDone = true; }
      return await response;
    } finally { clearTimeout(timer); signal.removeEventListener('abort', abort); socket.destroy(); }
  }
  async inspect(object: ObjectIdentity, signal: AbortSignal): Promise<Scan> {
    if (!object.key || !object.version || !/^[a-f0-9]{64}$/.test(object.digest) || signal.aborted) return { kind: 'unavailable' };
    try {
      const before = await this.exchange('VERSION', signal);
      if (before !== this.config.approvedVersion) return { kind: 'unavailable' };
      const chunks = await this.storage.read(object, signal);
      let bytes = 0; const hash = createHash('sha256');
      const result = await this.exchange('INSTREAM', signal, async socket => {
        for await (const chunk of chunks) {
          signal.throwIfAborted();
          if (socket.destroyed) throw new Error('SCANNER_DISCONNECTED');
          bytes += chunk.byteLength;
          if (bytes > 5242880) throw new Error('SCANNER_SIZE');
          hash.update(chunk);
          // Each frame bounded independently, no trust in producer chunk size.
          for (let offset = 0; offset < chunk.byteLength; offset += 65536) {
            const part = chunk.subarray(offset, offset + 65536);
            const size = Buffer.alloc(4); size.writeUInt32BE(part.byteLength);
            if (!socket.write(size)) await once(socket, 'drain', { signal });
            if (!socket.write(part)) await once(socket, 'drain', { signal });
          }
        }
        if (!bytes || hash.digest('hex') !== object.digest) throw new Error('SCANNER_DIGEST');
        socket.write(Buffer.alloc(4));
      });
      // Detect signature reload between VERSION and verdict. No best-effort
      // clean answer on a stale/different version or malformed response.
      if (await this.exchange('VERSION', signal) !== before || signal.aborted) return { kind: 'unavailable' };
      if (result === 'stream: OK') return { kind: 'clean', object: { ...object }, engine: before, policy: this.config.policy };
      if (/^stream: [^\r\n\0]+ FOUND$/.test(result)) return { kind: 'infected' };
      return { kind: 'unknown' };
    } catch { return { kind: 'unavailable' }; }
  }
}
