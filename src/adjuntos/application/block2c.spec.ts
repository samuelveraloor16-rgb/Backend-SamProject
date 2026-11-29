import { createHash } from 'node:crypto';
import type { MalwareScanner, PrivateObjectStorage, Observation } from './ports';
import type { Scan } from '../domain/attachment';
import { fingerprintFile, validateFileMetadata } from './file-preflight';
import { scanFinalObject } from './scan-final-object';
import { createPrivateLocalStorage } from '../infrastructure/local-storage-gate';

const signal = () => new AbortController().signal;
async function* chunks(...values: Uint8Array[]) { yield* values; }
const object = { key: 'opaque-server-key', version: 'immutable-version', digest: 'a'.repeat(64) };
const approved = { engine: 'real-engine-required', policy: 'approved-policy-required' };
const clean: Scan = { kind: 'clean', object, ...approved };
function ports(observation: Observation, scan: Scan = clean) {
  const inspect = jest.fn().mockResolvedValue(scan);
  // Test doubles ONLY. Not importable by runtime components.
  return { storage: { observe: jest.fn().mockResolvedValue(observation) } as unknown as PrivateObjectStorage,
    scanner: { inspect } as MalwareScanner, inspect };
}
describe('2C blocked local storage, no filesystem effects', () => {
  it('rejects production', () => {
    expect(() => createPrivateLocalStorage({ environment: 'production', root: 'x', repositoryRoot: 'y' }))
      .toThrow('DEVELOPMENT_ONLY');
  });
  it('rejects missing root', () => {
    expect(() => createPrivateLocalStorage({ environment: 'development', root: '', repositoryRoot: 'y' }))
      .toThrow('CONFIGURATION_INVALID');
  });
  it('actual host never returns an unsafe adapter', () => {
    expect(() => createPrivateLocalStorage({ environment: 'development',
      root: 'C:\\Users\\samue\\AppData\\Local\\Temp\\opencode', repositoryRoot: process.cwd() }))
      .toThrow(process.platform === 'linux' ? 'SECURITY_PROTOCOL_NOT_VERIFIED' : 'PLATFORM_UNSUPPORTED');
  });
});
describe('metadata and bounded fingerprint are NOT format acceptance', () => {
  it.each(['../a.pdf', 'a\\b.pdf', 'a\n.pdf', 'x'.repeat(181) + '.pdf', 'a.txt', 'pdf', '.pdf'])('rejects %s', name => {
    expect(() => validateFileMetadata(name, 'application/pdf')).toThrow();
  });
  it('keeps Unicode and rejects MIME disagreement without sanitization', () => {
    expect(() => validateFileMetadata('á.PDF', 'application/pdf')).not.toThrow();
    expect(() => validateFileMetadata('a.pdf', 'image/png')).toThrow();
  });
  it('counts exact 5MiB and hashes bytes but never certifies structure', async () => {
    const body = Buffer.alloc(5242880, 7);
    await expect(fingerprintFile(chunks(body.subarray(0, 7), body.subarray(7)), signal())).resolves.toEqual({
      bytes: 5242880n, digest: createHash('sha256').update(body).digest('hex'), formatValidation: 'unsupported',
    });
  });
  it('rejects +1 in later chunk and zero bytes', async () => {
    await expect(fingerprintFile(chunks(Buffer.alloc(5242880), Buffer.alloc(1)), signal())).rejects.toThrow('TOO_LARGE');
    await expect(fingerprintFile(chunks(), signal())).rejects.toThrow('EMPTY');
  });
  it('propagates producer failure and abort without absence evidence', async () => {
    async function* failed() { yield Buffer.from('x'); throw new Error('IO'); }
    await expect(fingerprintFile(failed(), signal())).rejects.toThrow('IO');
    const controller = new AbortController(); controller.abort();
    await expect(fingerprintFile(chunks(Buffer.from('x')), controller.signal)).rejects.toThrow();
  });
});
describe('injected final object scanner evidence, no promotion or cleanup', () => {
  const present: Observation = { kind: 'present', object, bytes: 1n, ioEnded: true };
  it.each<Observation>([{ kind: 'uncertain', ioEnded: false }, { kind: 'absent-confirmed', ioEnded: true },
    { ...present, ioEnded: false }, { ...present, object: { ...object, version: 'other' } }])('rejects unverifiable object %j', async observation => {
    const p = ports(observation);
    expect((await scanFinalObject(p.storage, p.scanner, object, signal(), approved)).kind).toBe('rejected');
    expect(p.inspect).not.toHaveBeenCalled();
  });
  it.each<Scan>([{ kind: 'infected' }, { kind: 'unknown' }, { kind: 'unavailable' },
    { ...clean, object: { ...object, digest: 'b'.repeat(64) } }, { ...clean, policy: 'other' }])('rejects nonmatching evidence %j', async scan => {
    const p = ports(present, scan);
    expect((await scanFinalObject(p.storage, p.scanner, object, signal(), approved)).kind).toBe('rejected');
  });
  it('rejects undefined result and scanner error; never assumes clean', async () => {
    const p = ports(present); p.inspect.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('timeout'));
    expect((await scanFinalObject(p.storage, p.scanner, object, signal(), approved)).kind).toBe('rejected');
    expect((await scanFinalObject(p.storage, p.scanner, object, signal(), approved)).kind).toBe('rejected');
  });
  it('returns only evidence with exact identity, not LISTO authority', async () => {
    const p = ports(present);
    await expect(scanFinalObject(p.storage, p.scanner, object, signal(), approved)).resolves.toEqual({ kind: 'evidence', scan: clean });
  });
});
