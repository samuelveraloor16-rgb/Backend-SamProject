import { constants, type Stats } from 'node:fs';
import { lstat, open, realpath, mkdir, link, unlink, readdir, type FileHandle } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Observation, PrivateObjectStorage, ScopedKey } from '../application/ports';
import type { ObjectIdentity } from '../domain/attachment';

const uncertain = (): Observation => ({ kind: 'uncertain', ioEnded: false });
const validKey = (key: string) => /^adjuntos\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(key);
const validVersion = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const MAX_FILE = 5242880;
const O_EXCL_WRITE = constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL;

const ACL_SCRIPT = [
  "$ErrorActionPreference='Stop'",
  "$p=$env:SAM_ATTACH_ROOT",
  "$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value",
  "$trusted=@($sid,'S-1-5-18','S-1-5-32-544')",
  "$ownerTrusted=@($sid,'S-1-5-18','S-1-5-32-544','S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464')",
  "$danger=[int64]0x40000000 -bor [int64]0x10000000 -bor [int64]0x40000 -bor [int64]0x80000 -bor [int64]0x10000 -bor [int64]0x40 -bor [int64]0x2 -bor [int64]0x100 -bor [int64]0x10",
  "$append=[int64]0x4",
  "if(-not (Test-Path -LiteralPath $p -PathType Container)){ Write-Output '{\"ok\":false,\"code\":\"ROOT_MISSING\"}'; exit 0 }",
  "$rootItem=Get-Item -LiteralPath $p -Force",
  "if(($rootItem.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){ Write-Output '{\"ok\":false,\"code\":\"ROOT_REPARSE\"}'; exit 0 }",
  "$rootAcl=Get-Acl -LiteralPath $p",
  "$rootOwner=$rootAcl.GetOwner([Security.Principal.SecurityIdentifier]).Value",
  "if($ownerTrusted -notcontains $rootOwner){ Write-Output '{\"ok\":false,\"code\":\"ROOT_OWNER\"}'; exit 0 }",
  "$cur=$p.TrimEnd('\\')",
  "while($true){",
  " $item=Get-Item -LiteralPath $cur -Force",
  " if(($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){ Write-Output '{\"ok\":false,\"code\":\"ANCESTOR_REPARSE\"}'; exit 0 }",
  " if(-not $item.PSIsContainer){ Write-Output '{\"ok\":false,\"code\":\"ANCESTOR_TYPE\"}'; exit 0 }",
  " $acl=Get-Acl -LiteralPath $cur",
  " $isRoot=($cur.ToLowerInvariant() -eq $p.TrimEnd('\\').ToLowerInvariant())",
  " if(-not $isRoot){",
  "  $o=$acl.GetOwner([Security.Principal.SecurityIdentifier]).Value",
  "  if($ownerTrusted -notcontains $o){ Write-Output '{\"ok\":false,\"code\":\"ANCESTOR_OWNER\"}'; exit 0 }",
  " }",
  " foreach($r in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){",
  "  if($r.AccessControlType -ne 'Allow'){ continue }",
  "  if(([int]$r.PropagationFlags -band [int][Security.AccessControl.PropagationFlags]::InheritOnly) -ne 0){ continue }",
  "  $rsid=$r.IdentityReference.Value",
  "  if($trusted -contains $rsid){ continue }",
  "  $rights=[int64][int]$r.FileSystemRights",
  "  if(($rights -band $danger) -ne 0){ Write-Output '{\"ok\":false,\"code\":\"ANCESTOR_ACL\"}'; exit 0 }",
  "  if($isRoot -and (($rights -band $append) -ne 0)){ Write-Output '{\"ok\":false,\"code\":\"ROOT_ACL_APPEND\"}'; exit 0 }",
  " }",
  " $parent=[IO.Path]::GetDirectoryName($cur)",
  " if([string]::IsNullOrEmpty($parent) -or $parent -eq $cur){ break }",
  " $cur=$parent",
  "}",
  "Write-Output '{\"ok\":true}'"
].join('\n');

function verifyAcl(root: string): void {
  const encoded = Buffer.from(ACL_SCRIPT, 'utf16le').toString('base64');
  let out: string;
  const systemRoot = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows';
  const powershell = path.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const probeEnv = {
    SystemRoot: systemRoot, WINDIR: process.env.WINDIR || systemRoot,
    PATH: `${path.dirname(powershell)};${path.join(systemRoot, 'System32')}`,
    TEMP: process.env.TEMP || tmpdir(), TMP: process.env.TMP || process.env.TEMP || tmpdir(),
    USERPROFILE: process.env.USERPROFILE || root, SAM_ATTACH_ROOT: root,
  };
  try {
    // Absolute PowerShell path plus minimal environment: no runtime secrets are inherited.
    out = execFileSync(powershell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], {
      env: probeEnv, encoding: 'utf8', timeout: 20000, windowsHide: true,
    });
  } catch { throw new Error('LOCAL_STORAGE_ACL_PROBE_FAILED'); }
  let parsed: { ok?: boolean; code?: string };
  try { parsed = JSON.parse(out.trim().split(/\r?\n/).filter(Boolean).at(-1) ?? ''); }
  catch { throw new Error('LOCAL_STORAGE_ACL_PROBE_FAILED'); }
  if (!parsed.ok) throw new Error('LOCAL_STORAGE_' + (parsed.code || 'ACL_UNTRUSTED'));
}

function trusted(s: Stats, directory: boolean): void {
  if (s.isSymbolicLink() || (directory ? !s.isDirectory() : !s.isFile())) throw new Error('LOCAL_STORAGE_UNTRUSTED');
  if (!directory && s.nlink !== 1) throw new Error('LOCAL_STORAGE_UNTRUSTED');
}

/** Development-only Windows private object storage candidate behind the existing
 * PrivateObjectStorage port. Root is custodian-provisioned with owner-only ACL
 * (current user, SYSTEM, Administrators); ancestors must have no reparse point
 * and no untrusted write/delete/ownership control. Same-user hostile code is
 * outside the boundary. Directory fsync is unavailable on Windows: durability
 * relies on file fsync plus atomic NTFS hard-link no-clobber publication. */
export class WindowsPrivateStorage implements PrivateObjectStorage {
  private closed = false;
  private constructor(private readonly rootPath: string, private readonly root: FileHandle,
    private readonly rootDev: number, private readonly rootIno: number) {}

  static async create(config: { environment: string; root: string; repositoryRoots: readonly string[] }): Promise<WindowsPrivateStorage> {
    if (config.environment !== 'development' || process.platform !== 'win32') throw new Error('LOCAL_STORAGE_PLATFORM_UNSUPPORTED');
    if (!config.root || !path.isAbsolute(config.root) || !config.repositoryRoots.length) throw new Error('LOCAL_STORAGE_CONFIGURATION_INVALID');
    const absolute = path.resolve(config.root).replace(/[\\/]+$/, '');
    const canonical = (await realpath(absolute)).replace(/[\\/]+$/, '');
    if (canonical.toLowerCase() !== absolute.toLowerCase()) throw new Error('LOCAL_STORAGE_ROOT_INVALID');
    for (const repo of config.repositoryRoots) {
      if (!repo) continue;
      let real: string;
      try { real = await realpath(path.resolve(repo)); } catch { real = path.resolve(repo); }
      const relative = path.relative(real, canonical);
      if (relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative))) {
        throw new Error('LOCAL_STORAGE_ROOT_INVALID');
      }
    }
    verifyAcl(canonical);
    const rootStat = await lstat(canonical);
    trusted(rootStat, true);
    const root = await open(canonical, 'r');
    try {
      const handleStat = await root.stat();
      trusted(handleStat, true);
      if (handleStat.dev !== rootStat.dev || handleStat.ino !== rootStat.ino) throw new Error('LOCAL_STORAGE_ROOT_UNTRUSTED');
      return new WindowsPrivateStorage(canonical, root, handleStat.dev, handleStat.ino);
    } catch (e) { await root.close(); throw e; }
  }
  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    await this.root.close();
  }
  private async assertRoot(): Promise<void> {
    if (this.closed) throw new Error('LOCAL_STORAGE_CLOSED');
    const s = await lstat(this.rootPath);
    trusted(s, true);
    if (s.dev !== this.rootDev || s.ino !== this.rootIno) throw new Error('LOCAL_STORAGE_ROOT_UNTRUSTED');
    const hs = await this.root.stat();
    trusted(hs, true);
    if (hs.dev !== this.rootDev || hs.ino !== this.rootIno) throw new Error('LOCAL_STORAGE_ROOT_UNTRUSTED');
  }
  private dirPath(key: string): string {
    if (!validKey(key)) throw new Error('LOCAL_STORAGE_KEY_INVALID');
    return path.join(this.rootPath, key.slice(9));
  }
  private async openDirectory(key: string): Promise<{ handle: FileHandle; dir: string }> {
    await this.assertRoot();
    const dir = this.dirPath(key);
    const before = await lstat(dir);
    trusted(before, true);
    const handle = await open(dir, 'r');
    try {
      const stat = await handle.stat();
      trusted(stat, true);
      if (stat.dev !== before.dev || stat.ino !== before.ino) throw new Error('LOCAL_STORAGE_DIRECTORY_UNTRUSTED');
      return { handle, dir };
    } catch (e) { await handle.close(); throw e; }
  }
  private async file(dir: string, name: string, checkSize = false): Promise<{ handle: FileHandle; size: number }> {
    if (name.includes('/') || name.includes('\\') || name === '.' || name === '..') throw new Error('LOCAL_STORAGE_LAYOUT');
    const target = path.join(dir, name);
    const before = await lstat(target);
    trusted(before, false);
    const handle = await open(target, 'r');
    try {
      const stat = await handle.stat();
      trusted(stat, false);
      if (stat.dev !== before.dev || stat.ino !== before.ino) throw new Error('LOCAL_STORAGE_FILE_UNTRUSTED');
      if (checkSize && (stat.size < 1 || stat.size > MAX_FILE)) throw new Error('LOCAL_STORAGE_SIZE');
      return { handle, size: stat.size };
    } catch (e) { await handle.close(); throw e; }
  }
  private async exists(dir: string, name: string): Promise<boolean> {
    try {
      const s = await lstat(path.join(dir, name));
      trusted(s, false);
      return true;
    } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return false; throw e; }
  }
  private async marker(dir: string, name: string): Promise<void> {
    const target = path.join(dir, name);
    const handle = await open(target, O_EXCL_WRITE, 0o600);
    try {
      const s = await handle.stat();
      trusted(s, false);
      await handle.sync();
    } finally { await handle.close(); }
    const after = await lstat(target);
    trusted(after, false);
  }
  async put(input: Parameters<PrivateObjectStorage['put']>[0]): Promise<Observation> {
    if (!validKey(input.key) || !input.noClobber || !/^[a-f0-9]{64}$/.test(input.expectedDigest) ||
        input.expectedBytes < 1n || input.expectedBytes > 5242880n || input.maxBytes < input.expectedBytes ||
        input.maxBytes > 5242880n || input.signal.aborted || Date.now() >= input.deadline) return uncertain();
    let dirHandle: FileHandle | undefined;
    try {
      await this.assertRoot();
      const dir = this.dirPath(input.key);
      await mkdir(dir); // Never reused: permanent key directory fences later writers.
      const opened = await this.openDirectory(input.key);
      dirHandle = opened.handle;
      const temp = path.join(dir, 'partial');
      const target = path.join(dir, 'object-partial');
      // Exclusive create under the permanent key directory; partial stays on failure.
      const handle = await open(temp, O_EXCL_WRITE, 0o600);
      const hash = createHash('sha256'); let bytes = 0n; let tempStat: Stats;
      try {
        const hs = await handle.stat();
        trusted(hs, false);
        for await (const chunk of input.body) {
          if (input.signal.aborted || Date.now() >= input.deadline) throw new Error('LOCAL_STORAGE_CANCELLED');
          const base = Number(bytes);
          bytes += BigInt(chunk.byteLength);
          if (bytes > input.expectedBytes || bytes > input.maxBytes || bytes > 5242880n) throw new Error('LOCAL_STORAGE_SIZE');
          hash.update(chunk);
          let offset = 0;
          while (offset < chunk.byteLength) {
            const written = await handle.write(chunk, offset, chunk.byteLength - offset, base + offset);
            if (!written.bytesWritten) throw new Error('LOCAL_STORAGE_WRITE');
            offset += written.bytesWritten;
          }
        }
        if (input.signal.aborted || Date.now() >= input.deadline || bytes !== input.expectedBytes ||
            hash.digest('hex') !== input.expectedDigest) throw new Error('LOCAL_STORAGE_CONTENT');
        await handle.sync();
        tempStat = await handle.stat();
        trusted(tempStat, false);
      } finally { await handle.close(); }
      const version = randomUUID();
      const finalPath = path.join(dir, version);
      await link(temp, finalPath); // Atomic no-clobber publication on same volume.
      await unlink(temp); // Cleanup of temporary partial after durable link.
      const published = await lstat(finalPath);
      trusted(published, false);
      if (published.dev !== tempStat.dev || published.ino !== tempStat.ino) throw new Error('LOCAL_STORAGE_PUBLISH');
      // Sealed marker created only after the writer handle is closed and publication visible.
      await this.marker(dir, `sealed-${version}-${input.expectedDigest}`);
      return { kind: 'present', object: { key: input.key, version, digest: input.expectedDigest }, bytes, ioEnded: true };
    } catch { return uncertain(); }
    finally { await dirHandle?.close(); }
  }
  private async snapshot(key: string, version?: string): Promise<{ object: ObjectIdentity; bytes: Buffer }> {
    const { handle, dir } = await this.openDirectory(key);
    try {
      if (await this.exists(dir, 'deleted')) throw new Error('LOCAL_STORAGE_DELETED');
      const entries = await readdir(dir);
      if (entries.length > 3) throw new Error('LOCAL_STORAGE_LAYOUT');
      const seals = entries.filter(x => /^sealed-[0-9a-f-]{36}-[a-f0-9]{64}$/.test(x));
      if (seals.length !== 1) throw new Error('LOCAL_STORAGE_UNSEALED');
      const seal = seals[0]!; const v = seal.slice(7, 43); const digest = seal.slice(44);
      if (!validVersion(v) || (version !== undefined && v !== version)) throw new Error('LOCAL_STORAGE_VERSION');
      const marker = await this.file(dir, seal); await marker.handle.close();
      const file = await this.file(dir, v, true);
      try {
        const bytes = Buffer.alloc(file.size);
        let offset = 0;
        while (offset < bytes.length) {
          const r = await file.handle.read(bytes, offset, bytes.length - offset, offset);
          if (!r.bytesRead) throw new Error('LOCAL_STORAGE_TRUNCATED');
          offset += r.bytesRead;
        }
        if (createHash('sha256').update(bytes).digest('hex') !== digest || await this.exists(dir, 'deleted')) {
          throw new Error('LOCAL_STORAGE_CONTENT');
        }
        return { object: { key, version: v, digest }, bytes };
      } finally { await file.handle.close(); }
    } finally { await handle.close(); }
  }
  async observe(key: ScopedKey, version?: string): Promise<Observation> {
    try {
      const s = await this.snapshot(key, version);
      return { kind: 'present', object: s.object, bytes: BigInt(s.bytes.length), ioEnded: true };
    } catch { return uncertain(); }
  }
  async read(object: ObjectIdentity, signal: AbortSignal): Promise<AsyncIterable<Uint8Array>> {
    if (signal.aborted) throw new Error('LOCAL_STORAGE_CANCELLED');
    const snapshot = await this.snapshot(object.key, object.version);
    if (snapshot.object.digest !== object.digest || signal.aborted) throw new Error('LOCAL_STORAGE_CONTENT');
    return (async function* () {
      if (signal.aborted) throw new Error('LOCAL_STORAGE_CANCELLED');
      yield snapshot.bytes;
    })();
  }
  async deleteExact(key: ScopedKey, version: string | undefined, signal: AbortSignal): Promise<Observation> {
    if (!validVersion(version ?? '') || signal.aborted) return uncertain();
    let dirHandle: FileHandle | undefined;
    try {
      const opened = await this.openDirectory(key);
      dirHandle = opened.handle; const dir = opened.dir;
      const sealPrefix = `sealed-${version}-`;
      const names = await readdir(dir);
      if (names.length > 3 || names.filter(x => x.startsWith(sealPrefix)).length !== 1) return uncertain();
      const seal = names.find(x => x.startsWith(sealPrefix))!;
      const sealHandle = await this.file(dir, seal); await sealHandle.handle.close();
      if (!await this.exists(dir, 'deleted')) {
        await this.snapshot(key, version); // Verify integrity/identity before deletion intent.
        try { await this.marker(dir, 'deleted'); }
        catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e; }
      }
      try {
        const file = await this.file(dir, version!); await file.handle.close();
        await unlink(path.join(dir, version!));
      } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
      if (await this.exists(dir, version!)) throw new Error('LOCAL_STORAGE_DELETE');
      return { kind: 'absent-confirmed', ioEnded: true };
    } catch { return uncertain(); }
    finally { await dirHandle?.close(); }
  }
  async cancelAndSettle(key: ScopedKey): Promise<Observation> {
    // No timeout/lease evidence. A partial/crashed attempt remains uncertain.
    return this.observe(key);
  }
}