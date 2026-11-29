import { createHash } from 'node:crypto';
import { S3Client, PutObjectCommand, HeadObjectCommand, GetObjectCommand,
  GetBucketVersioningCommand, GetBucketPolicyStatusCommand, GetPublicAccessBlockCommand } from '@aws-sdk/client-s3';
import type { Observation, PrivateObjectStorage, ScopedKey } from '../application/ports';
import type { ObjectIdentity } from '../domain/attachment';

const MAX = 5242880;
const uncertain = (): Observation => ({ kind: 'uncertain', ioEnded: false });
const validKey = (key: string) => /^adjuntos\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(key);
const validVersion = (v: unknown): v is string => typeof v === 'string' && !!v.trim() && v !== 'null';
function checksum(value: string | undefined): string | undefined {
  if (!value || !/^[A-Za-z0-9+/]{43}=$/.test(value)) return;
  const bytes = Buffer.from(value, 'base64');
  if (bytes.length === 32 && bytes.toString('base64') === value) return bytes.toString('hex');
}

/** Internal candidate only. No DI or activation factory. Local settlement is NOT a remote barrier. */
export class S3PrivateStorageCandidate implements PrivateObjectStorage {
  constructor(private readonly client: S3Client, private readonly bucket: string) {
    if (!bucket.trim()) throw new Error('S3_CONFIGURATION_INVALID');
  }
  async put(input: Parameters<PrivateObjectStorage['put']>[0]): Promise<Observation> {
    if (!validKey(input.key) || input.noClobber !== true || input.maxBytes <= 0n || input.maxBytes > BigInt(MAX)) return uncertain();
    const chunks: Buffer[] = [];
    let size = 0;
    const controller = new AbortController();
    const abort = () => controller.abort();
    input.signal.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, Math.max(0, input.deadline - Date.now()));
    try {
      // Enforce, do not rely on documentation/default SDK retry configuration.
      if (await this.client.config.maxAttempts() !== 1) return uncertain();
      for await (const chunk of input.body) {
        if (input.signal.aborted || controller.signal.aborted || Date.now() >= input.deadline) return uncertain();
        size += chunk.byteLength;
        if (size > Number(input.maxBytes)) return uncertain();
        chunks.push(Buffer.from(chunk));
      }
      if (!size || input.signal.aborted || controller.signal.aborted || Date.now() >= input.deadline) return uncertain();
      const body = Buffer.concat(chunks, size);
      const digest = createHash('sha256').update(body).digest();
      if (BigInt(size) !== input.expectedBytes || digest.toString('hex') !== input.expectedDigest) return uncertain();
      // SDK must be configured maxAttempts:1. A conflict may still be our lost response:
      // reconcile identity/checksum below rather than treating 409/412 as absence.
      let version: string | undefined;
      try {
        const result = await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: input.key,
          Body: body, ContentLength: size, IfNoneMatch: '*', ChecksumSHA256: digest.toString('base64'),
          Metadata: { attempt: input.key.slice('adjuntos/'.length), sha256: digest.toString('hex') } }), { abortSignal: controller.signal });
        version = result.VersionId;
        if (!validVersion(version)) return uncertain();
      } catch { /* Lost response/conflict: HEAD is observation only, never fin IO. */ }
      const observed = await this.observe(input.key, version);
      if (observed.kind !== 'present' || observed.bytes !== BigInt(size) || observed.object.digest !== digest.toString('hex')) return uncertain();
      return observed;
    } catch { return uncertain(); }
    finally { clearTimeout(timer); input.signal.removeEventListener('abort', abort); }
  }
  async observe(key: ScopedKey, version?: string): Promise<Observation> {
    if (!validKey(key) || (version !== undefined && !validVersion(version))) return uncertain();
    try {
      const r = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key, VersionId: version, ChecksumMode: 'ENABLED' }));
      const digest = checksum(r.ChecksumSHA256);
      if (!validVersion(r.VersionId) || (version !== undefined && r.VersionId !== version) || r.DeleteMarker ||
          r.ChecksumType === 'COMPOSITE' || !digest || r.Metadata?.sha256 !== digest ||
          r.Metadata?.attempt !== key.slice('adjuntos/'.length) || !Number.isSafeInteger(r.ContentLength) ||
          !r.ContentLength || r.ContentLength > MAX) return uncertain();
      return { kind: 'present', object: { key, version: r.VersionId, digest }, bytes: BigInt(r.ContentLength), ioEnded: false };
    } catch { return uncertain(); }
  }
  async read(object: ObjectIdentity, signal: AbortSignal): Promise<AsyncIterable<Uint8Array>> {
    try {
      if (!validKey(object.key) || !validVersion(object.version) || !/^[a-f0-9]{64}$/.test(object.digest) || signal.aborted) throw new Error();
      const r = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: object.key,
        VersionId: object.version, ChecksumMode: 'ENABLED' }), { abortSignal: signal });
      if (r.VersionId !== object.version || r.DeleteMarker || r.ChecksumType === 'COMPOSITE' ||
          checksum(r.ChecksumSHA256) !== object.digest || !r.Body || !r.ContentLength || r.ContentLength > MAX) throw new Error();
      const chunks: Buffer[] = [];
      let size = 0;
      // No bytes exposed until entire exact version has passed integral validation.
      for await (const chunk of r.Body as AsyncIterable<Uint8Array>) {
        size += chunk.byteLength;
        if (signal.aborted || size > MAX || size > r.ContentLength) throw new Error();
        chunks.push(Buffer.from(chunk));
      }
      const body = Buffer.concat(chunks, size);
      if (signal.aborted || size !== r.ContentLength || createHash('sha256').update(body).digest('hex') !== object.digest) throw new Error();
      return (async function* () { if (signal.aborted) throw new Error('S3_READ_UNVERIFIED'); yield body; })();
    } catch { throw new Error('S3_READ_UNVERIFIED'); }
  }
  async deleteExact(key: ScopedKey, version: string | undefined, signal: AbortSignal): Promise<Observation> {
    // Even deleting an exact current version can reopen IfNoneMatch for a late PUT.
    // No accredited remote writer barrier exists. Do not issue ANY deletion.
    void key; void version; void signal;
    return uncertain();
  }
  cancelAndSettle(_key: ScopedKey): Promise<Observation> { return Promise.resolve(uncertain()); }
}

/** Read-only necessary checks, explicitly invoked only with separately approved provider.
 * Unsupported MinIO operations fail closed; success is NOT provider certification. */
export async function probePrivateBucket(client: S3Client, bucket: string): Promise<'necessary-checks-pass' | 'blocked'> {
  if (!bucket.trim()) return 'blocked';
  try {
    const version = await client.send(new GetBucketVersioningCommand({ Bucket: bucket }));
    const policy = await client.send(new GetBucketPolicyStatusCommand({ Bucket: bucket }));
    const access = await client.send(new GetPublicAccessBlockCommand({ Bucket: bucket }));
    const p = access.PublicAccessBlockConfiguration;
    return version.Status === 'Enabled' && policy.PolicyStatus?.IsPublic === false &&
      p?.BlockPublicAcls === true && p.IgnorePublicAcls === true && p.BlockPublicPolicy === true && p.RestrictPublicBuckets === true
      ? 'necessary-checks-pass' : 'blocked';
  } catch { return 'blocked'; }
}
export function createPrivateS3Storage(config: { environment: string; provider: string; endpoint: string; bucket: string }): PrivateObjectStorage {
  if (config.environment !== 'development' || config.provider !== 'minio' || !config.endpoint || !config.bucket) throw new Error('S3_CONFIGURATION_INVALID');
  throw new Error('S3_ACTIVE_PROVIDER_VALIDATION_REQUIRED');
}
