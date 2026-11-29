import { createHash } from 'node:crypto';
import { LIMITS, validFilename } from '../domain/attachment';

const mimeByExtension: Readonly<Record<string, string>> = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
};

/** Metadata rejection only; never silently sanitizes and never certifies bytes. */
export function validateFileMetadata(filename: string, mimeType: string): void {
  const dot = filename.lastIndexOf('.');
  const extension = filename.slice(dot + 1).toLowerCase();
  if (dot <= 0 || !validFilename(filename) || !Object.hasOwn(mimeByExtension, extension) ||
      mimeByExtension[extension] !== mimeType) throw new Error('FILE_METADATA_INVALID');
}

/** Bounded preflight, not a storage writer or a complete format validator.
 * No Content-Length authority, no byte output, no clean/ready evidence.
 * A pending iterator cannot be cancelled by Promise.race: caller must retain debt
 * until the actual producer settles. This function makes no settlement assertion. */
export async function fingerprintFile(body: AsyncIterable<Uint8Array>, signal: AbortSignal):
Promise<{ bytes: bigint; digest: string; formatValidation: 'unsupported' }> {
  const hash = createHash('sha256');
  let bytes = 0n;
  signal.throwIfAborted();
  for await (const chunk of body) {
    signal.throwIfAborted();
    if (!(chunk instanceof Uint8Array)) throw new Error('FILE_CHUNK_INVALID');
    bytes += BigInt(chunk.byteLength);
    if (bytes > LIMITS.file) throw new Error('FILE_TOO_LARGE');
    hash.update(chunk);
  }
  signal.throwIfAborted();
  if (bytes === 0n) throw new Error('FILE_EMPTY');
  return { bytes, digest: hash.digest('hex'), formatValidation: 'unsupported' };
}
