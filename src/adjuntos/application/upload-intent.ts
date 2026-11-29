import { createHash } from 'node:crypto';
import type { Claim, Observation, PrivateObjectStorage, ScopedKey } from './ports';
import type { ReplayScope } from '../domain/attachment';

/** Internal protocol candidate. No DI, no provider accreditation, no public DTO. */
export type UploadIntent = Readonly<{
  claim: Claim; key: ScopedKey; digest: string; bytes: bigint;
  filename: string; mimeType: 'application/pdf' | 'image/png' | 'image/jpeg';
}>;
export type VersionVerified = Readonly<{
  intent: UploadIntent; object: { key: string; version: string; digest: string };
  bytes: bigint; allWritersEnded: false;
}>;
export interface UploadIntentRepository {
  /** Reauthorize + current HMAC marker + CAS; commit BEFORE any remote I/O. */
  persistUploadIntent(scope: ReplayScope, intent: UploadIntent): Promise<boolean>;
  /** Observation only: NEVER authority to confirm, release quota or settle writers. */
  recordVersionVerified(evidence: VersionVerified): Promise<boolean>;
}
const uncertain = (): Observation => ({ kind: 'uncertain', ioEnded: false });
export class UploadIntentProtocol {
  constructor(private readonly repo: UploadIntentRepository, private readonly storage: PrivateObjectStorage,
    private readonly hmac: { matchesUpload(scope: ReplayScope, file: UploadIntent): boolean }) {}
  async put(scope: ReplayScope, intent: UploadIntent, body: AsyncIterable<Uint8Array>, signal: AbortSignal, deadline: number): Promise<Observation> {
    // Full bounded byte-exact replay check BEFORE persisting intent or invoking SDK.
    if (intent.bytes <= 0n || intent.bytes > 5242880n || !/^[a-f0-9]{64}$/.test(intent.digest) ||
        !this.hmac.matchesUpload(scope, intent)) return uncertain();
    const chunks: Buffer[] = []; let size = 0; let persisted = false; let version: string | undefined;
    try {
      for await (const chunk of body) {
        size += chunk.byteLength;
        if (signal.aborted || Date.now() >= deadline || size > Number(intent.bytes)) return uncertain();
        chunks.push(Buffer.from(chunk));
      }
      const bytes = Buffer.concat(chunks, size);
      if (signal.aborted || Date.now() >= deadline || BigInt(size) !== intent.bytes || createHash('sha256').update(bytes).digest('hex') !== intent.digest) return uncertain();
      if (!await this.repo.persistUploadIntent(scope, intent)) return uncertain();
      persisted = true;
      // Durable CAS is NOT remote fencing: cancellation after commit leaves debt.
      const put = await this.storage.put({ key: intent.key, body: (async function* () { yield bytes; })(),
        maxBytes: intent.bytes, expectedDigest: intent.digest, expectedBytes: intent.bytes, noClobber: true, signal, deadline });
      if (put.kind === 'present') {
        if (put.object.key !== intent.key || put.object.digest !== intent.digest || put.bytes !== intent.bytes) return uncertain();
        version = put.object.version;
      }
    } catch { if (!persisted) return uncertain(); }
    return this.reconcile(intent, version);
  }
  /** Explicitly invocable after a lost response. No PUT, DELETE, or authorization inference. */
  async reconcile(intent: UploadIntent, version?: string): Promise<Observation> {
    try {
      const seen = await this.storage.observe(intent.key, version);
      if (seen.kind !== 'present' || seen.bytes !== intent.bytes || seen.object.key !== intent.key ||
          seen.object.digest !== intent.digest || !seen.object.version || seen.object.version === 'null' ||
          (version !== undefined && version !== seen.object.version)) return uncertain();
      if (!await this.repo.recordVersionVerified({ intent, object: seen.object, bytes: seen.bytes, allWritersEnded: false })) return uncertain();
      return { ...seen, ioEnded: false };
    } catch { return uncertain(); }
  }
}
