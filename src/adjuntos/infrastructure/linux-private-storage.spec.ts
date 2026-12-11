import { LinuxPrivateStorage } from './linux-private-storage';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, chmod, symlink } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import type { ScopedKey } from '../application/ports';

describe('Linux private storage security boundary', () => {
  it('rejects production before any filesystem access', async () => {
    await expect(LinuxPrivateStorage.create({ environment: 'production', root: '/not-created', repositoryRoots: ['/repo'] })).rejects.toThrow('PLATFORM_UNSUPPORTED');
  });
  it('does not fake Linux guarantees on Windows', async () => {
    if (process.platform === 'linux') return;
    await expect(LinuxPrivateStorage.create({ environment: 'development', root: 'C:\\not-created', repositoryRoots: ['C:\\repo'] })).rejects.toThrow('PLATFORM_UNSUPPORTED');
  });
});

// Requires an explicitly provisioned private QA parent with trusted ancestors,
// NOT os.tmpdir(). Never chmod/remove someone else's root. Files are retained
// for persistence inspection; no general recursive cleanup/destructive fixtures.
const real = process.platform === 'linux' && process.env.ADJUNTOS_LINUX_QA_ROOT ? describe : describe.skip;
real('REAL Linux filesystem QA (not run on Windows)', () => {
  let root: string;
  let storage: LinuxPrivateStorage;
  const body = Buffer.from('synthetic storage-only bytes; not a validated PDF');
  const digest = createHash('sha256').update(body).digest('hex');
  const key = `adjuntos/${randomUUID()}` as ScopedKey;
  const input = () => ({ key, body: (async function* () { yield body; })(), maxBytes: 5242880n, expectedBytes: BigInt(body.length), expectedDigest: digest,
    noClobber: true as const, deadline: Date.now() + 5000, signal: new AbortController().signal });
  beforeAll(async () => {
    root = await mkdtemp(path.join(process.env.ADJUNTOS_LINUX_QA_ROOT!, 'adjuntos-qa-'));
    await chmod(root, 0o700);
    storage = await LinuxPrivateStorage.create({ environment: 'development', root, repositoryRoots: [process.cwd()] });
  });
  afterAll(async () => { await storage?.close(); });
  it('rejects roots inside repositories', async () => {
    await expect(LinuxPrivateStorage.create({ environment: 'development', root, repositoryRoots: [root] })).rejects.toThrow('ROOT_INVALID');
  });
  it('rejects unsafe shared ancestors', async () => {
    await expect(LinuxPrivateStorage.create({ environment: 'development', root: os.tmpdir(), repositoryRoots: [process.cwd()] })).rejects.toThrow();
  });
  it('persists immutable bytes across adapter restart and fences late put after deletion', async () => {
    const put = await storage.put(input()); expect(put.kind).toBe('present');
    if (put.kind !== 'present') throw Error('PUT_FAILED');
    expect(put.ioEnded).toBe(true);
    await storage.close(); storage = await LinuxPrivateStorage.create({ environment: 'development', root, repositoryRoots: [process.cwd()] });
    expect(await storage.observe(key, put.object.version)).toEqual(put);
    const chunks = []; for await (const chunk of await storage.read(put.object, input().signal)) chunks.push(chunk);
    expect(Buffer.concat(chunks)).toEqual(body);
    expect((await storage.put(input())).kind).toBe('uncertain');
    expect(await storage.deleteExact(key, put.object.version, input().signal)).toEqual({ kind: 'absent-confirmed', ioEnded: true });
    expect(await storage.deleteExact(key, put.object.version, input().signal)).toEqual({ kind: 'absent-confirmed', ioEnded: true });
    expect((await storage.put(input())).kind).toBe('uncertain');
    await expect(storage.read(put.object, input().signal)).rejects.toThrow();
  });
  it('rejects traversal, symlinks, invalid bytes and parallel writers', async () => {
    expect((await storage.put({ ...input(), key: '../outside' as ScopedKey })).kind).toBe('uncertain');
    const linkKey = `adjuntos/${randomUUID()}` as ScopedKey;
    const target = path.join(root, 'untrusted'); await mkdir(target, { mode: 0o700 });
    await symlink(target, path.join(root, linkKey.slice(9)));
    expect((await storage.observe(linkKey)).kind).toBe('uncertain');
    const parallel = `adjuntos/${randomUUID()}` as ScopedKey;
    const results = await Promise.all([storage.put({ ...input(), key: parallel }), storage.put({ ...input(), key: parallel })]);
    expect(results.filter(x => x.kind === 'present')).toHaveLength(1);
    expect((await storage.put({ ...input(), key: `adjuntos/${randomUUID()}` as ScopedKey, expectedDigest: '0'.repeat(64) })).kind).toBe('uncertain');
    const incomplete = `adjuntos/${randomUUID()}` as ScopedKey;
    expect((await storage.put({ ...input(), key: incomplete, expectedBytes: 1n })).kind).toBe('uncertain');
    expect((await storage.cancelAndSettle(incomplete)).kind).toBe('uncertain');
  });
});
