import { constants, type Stats } from 'node:fs';
import { lstat, open, realpath, mkdir, link, unlink, statfs, type FileHandle } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import type { Observation, PrivateObjectStorage, ScopedKey } from '../application/ports';
import type { ObjectIdentity } from '../domain/attachment';

const uncertain = (): Observation => ({ kind: 'uncertain', ioEnded: false });
const flags = () => constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW;
const validKey = (key: string) => /^adjuntos\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(key);
const validVersion = (v: string) => /^[0-9a-f-]{36}$/.test(v);
function trusted(s: Stats, directory: boolean): void {
  if (s.isSymbolicLink() || (directory ? !s.isDirectory() : !s.isFile()) ||
      s.uid !== process.getuid!() || (s.mode & 0o777) !== (directory ? 0o700 : 0o600) ||
      (!directory && s.nlink !== 1)) throw new Error('LOCAL_STORAGE_UNTRUSTED');
}

/** Development-only Linux candidate. No runtime registration. Root must be
 * provisioned by its custodian, never created here. Same-uid hostile code/root
 * is outside the boundary. Permanent key directories fence ALL later puts,
 * including across restarts. Incomplete attempts retain debt indefinitely. */
export class LinuxPrivateStorage implements PrivateObjectStorage {
  private constructor(private readonly root: FileHandle) {}
  static async create(config: { environment: string; root: string; repositoryRoots: readonly string[] }): Promise<LinuxPrivateStorage> {
    if (config.environment !== 'development' || process.platform !== 'linux' || !process.getuid ||
        !constants.O_NOFOLLOW || !constants.O_DIRECTORY) throw new Error('LOCAL_STORAGE_PLATFORM_UNSUPPORTED');
    if (!path.isAbsolute(config.root) || !config.repositoryRoots.length) throw new Error('LOCAL_STORAGE_CONFIGURATION_INVALID');
    const canonical = await realpath(config.root);
    if (canonical !== config.root || config.repositoryRoots.some(r => {
      const relative = path.relative(path.resolve(r), canonical);
      return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
    })) throw new Error('LOCAL_STORAGE_ROOT_INVALID');
    // No ancestor writable by another uid. This deliberately rejects /tmp and
    // shared trees: a preflight check alone cannot protect mutable ancestors.
    for (let ancestor = canonical; ; ancestor = path.dirname(ancestor)) {
      const s = await lstat(ancestor);
      if (s.isSymbolicLink() || !s.isDirectory() || ![0, process.getuid()].includes(s.uid) || (s.mode & 0o022)) throw new Error('LOCAL_STORAGE_ANCESTOR_UNTRUSTED');
      if (ancestor === path.dirname(ancestor)) break;
    }
    trusted(await lstat(canonical), true);
    // Do not infer local crash/directory-sync semantics from API success on
    // NFS/FUSE/overlay/tmpfs/unknown mounts. EXT-family magic only (this does
    // not by itself certify mount options or ext4 operational approval).
    if ((await statfs(canonical)).type !== 0xef53) throw new Error('LOCAL_STORAGE_FILESYSTEM_UNSUPPORTED');
    const root = await open(canonical, flags());
    try { trusted(await root.stat(), true); return new LinuxPrivateStorage(root); }
    catch (e) { await root.close(); throw e; }
  }
  async close(): Promise<void> { await this.root.close(); }
  private anchor(h: FileHandle): string { return `/proc/self/fd/${h.fd}`; }
  private async directory(key: string): Promise<FileHandle> {
    if (!validKey(key)) throw new Error('LOCAL_STORAGE_KEY_INVALID');
    const h = await open(`${this.anchor(this.root)}/${key.slice(9)}`, flags());
    try { trusted(await h.stat(), true); return h; } catch (e) { await h.close(); throw e; }
  }
  private async file(dir: FileHandle, name: string): Promise<FileHandle> {
    const h = await open(`${this.anchor(dir)}/${name}`, constants.O_RDONLY | constants.O_NOFOLLOW);
    try { trusted(await h.stat(), false); return h; } catch (e) { await h.close(); throw e; }
  }
  private async marker(dir: FileHandle, name: string): Promise<void> {
    const h = await open(`${this.anchor(dir)}/${name}`, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
    try { await h.sync(); } finally { await h.close(); }
    await dir.sync();
  }
  private async exists(dir: FileHandle, name: string): Promise<boolean> {
    try { const h = await this.file(dir, name); await h.close(); return true; }
    catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return false; throw e; }
  }
  async put(input: Parameters<PrivateObjectStorage['put']>[0]): Promise<Observation> {
    if (!validKey(input.key) || !input.noClobber || !/^[a-f0-9]{64}$/.test(input.expectedDigest) ||
        input.expectedBytes < 1n || input.expectedBytes > 5242880n || input.maxBytes < input.expectedBytes ||
        input.maxBytes > 5242880n || input.signal.aborted || Date.now() >= input.deadline) return uncertain();
    let dir: FileHandle | undefined;
    try {
      // Never removed, even after deletion. A crashed writer cannot be mistaken
      // for one that has settled, and a later process cannot acquire its key.
      await mkdir(`${this.anchor(this.root)}/${input.key.slice(9)}`, { mode: 0o700 });
      await this.root.sync();
      dir = await this.directory(input.key);
      const temp = `${this.anchor(dir)}/partial`;
      const handle = await open(temp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
      const hash = createHash('sha256'); let bytes = 0n;
      try {
        for await (const chunk of input.body) {
          if (input.signal.aborted || Date.now() >= input.deadline) throw new Error('LOCAL_STORAGE_CANCELLED');
          bytes += BigInt(chunk.byteLength);
          if (bytes > input.expectedBytes || bytes > input.maxBytes) throw new Error('LOCAL_STORAGE_SIZE');
          hash.update(chunk);
          let offset = 0;
          while (offset < chunk.byteLength) {
            const written = await handle.write(chunk, offset, chunk.byteLength - offset);
            if (!written.bytesWritten) throw new Error('LOCAL_STORAGE_WRITE');
            offset += written.bytesWritten;
          }
        }
        if (input.signal.aborted || Date.now() >= input.deadline || bytes !== input.expectedBytes || hash.digest('hex') !== input.expectedDigest) throw new Error('LOCAL_STORAGE_CONTENT');
        await handle.sync();
      } finally { await handle.close(); }
      const version = randomUUID();
      await link(temp, `${this.anchor(dir)}/${version}`); // atomic no-clobber
      await dir.sync();
      await unlink(temp);
      await dir.sync();
      // Names carry only a server version/digest, never PII. Marker is created
      // ONLY after the last write handle is closed and publication is durable.
      await this.marker(dir, `sealed-${version}-${input.expectedDigest}`);
      return { kind: 'present', object: { key: input.key, version, digest: input.expectedDigest }, bytes, ioEnded: true };
    } catch { return uncertain(); }
    finally { await dir?.close(); }
  }
  private async snapshot(key: string, version?: string): Promise<{ object: ObjectIdentity; bytes: Buffer }> {
    const dir = await this.directory(key);
    try {
      if (await this.exists(dir, 'deleted')) throw new Error('LOCAL_STORAGE_DELETED');
      // Directory enumeration bounded by protocol (one partial/object/seal).
      const { readdir } = await import('node:fs/promises');
      const entries = await readdir(this.anchor(dir));
      if (entries.length > 3) throw new Error('LOCAL_STORAGE_LAYOUT');
      const seals = entries.filter(x => /^sealed-[0-9a-f-]{36}-[a-f0-9]{64}$/.test(x));
      if (seals.length !== 1) throw new Error('LOCAL_STORAGE_UNSEALED');
      const seal = seals[0]!; const v = seal.slice(7, 43); const digest = seal.slice(44);
      if (!validVersion(v) || (version && v !== version)) throw new Error('LOCAL_STORAGE_VERSION');
      const marker = await this.file(dir, seal); await marker.close();
      const file = await this.file(dir, v);
      try {
        const stat = await file.stat();
        if (stat.size < 1 || stat.size > 5242880) throw new Error('LOCAL_STORAGE_SIZE');
        const bytes = Buffer.alloc(stat.size);
        let offset = 0;
        while (offset < bytes.length) {
          const r = await file.read(bytes, offset, bytes.length - offset, offset);
          if (!r.bytesRead) throw new Error('LOCAL_STORAGE_TRUNCATED');
          offset += r.bytesRead;
        }
        if (createHash('sha256').update(bytes).digest('hex') !== digest || await this.exists(dir, 'deleted')) throw new Error('LOCAL_STORAGE_CONTENT');
        return { object: { key, version: v, digest }, bytes };
      } finally { await file.close(); }
    } finally { await dir.close(); }
  }
  async observe(key: ScopedKey, version?: string): Promise<Observation> {
    try { const s = await this.snapshot(key, version); return { kind: 'present', object: s.object, bytes: BigInt(s.bytes.length), ioEnded: true }; }
    catch { return uncertain(); } // ENOENT alone does not fence a future writer.
  }
  async read(object: ObjectIdentity, signal: AbortSignal): Promise<AsyncIterable<Uint8Array>> {
    if (signal.aborted) throw new Error('LOCAL_STORAGE_CANCELLED');
    const snapshot = await this.snapshot(object.key, object.version);
    if (snapshot.object.digest !== object.digest || signal.aborted) throw new Error('LOCAL_STORAGE_CONTENT');
    // Bounded 5MiB private snapshot prevents TOCTOU after validation. HTTP caller
    // MUST still reauthorize before headers; no promise of retroactive revocation.
    return (async function* () { if (signal.aborted) throw new Error('LOCAL_STORAGE_CANCELLED'); yield snapshot.bytes; })();
  }
  async deleteExact(key: ScopedKey, version: string | undefined, signal: AbortSignal): Promise<Observation> {
    if (!validVersion(version ?? '') || signal.aborted) return uncertain();
    let dir: FileHandle | undefined;
    try {
      dir = await this.directory(key);
      const sealPrefix = `sealed-${version}-`;
      const { readdir } = await import('node:fs/promises');
      const names = await readdir(this.anchor(dir));
      if (names.length > 3 || names.filter(x => x.startsWith(sealPrefix)).length !== 1) return uncertain();
      const seal = names.find(x => x.startsWith(sealPrefix))!;
      const sealHandle = await this.file(dir, seal); await sealHandle.close();
      if (!await this.exists(dir, 'deleted')) {
        await this.snapshot(key, version); // integrity/identity before intent
        try { await this.marker(dir, 'deleted'); }
        catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e; }
      }
      // All writers ended BEFORE seal. Directory is permanent and exclusive.
      // Concurrent exact deletes are harmless; uncertain fsync never frees debt.
      try {
        const file = await this.file(dir, version!); await file.close();
        await unlink(`${this.anchor(dir)}/${version}`);
      } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
      await dir.sync();
      return { kind: 'absent-confirmed', ioEnded: true };
    } catch { return uncertain(); }
    finally { await dir?.close(); }
  }
  async cancelAndSettle(key: ScopedKey): Promise<Observation> {
    // No timeout/lease evidence. A partial/crashed attempt remains uncertain;
    // recovery requires an independently accredited supervisor, not unlink.
    return this.observe(key);
  }
}
