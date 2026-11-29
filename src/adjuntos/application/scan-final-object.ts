import type { MalwareScanner, PrivateObjectStorage } from './ports';
import type { ObjectIdentity, Scan } from '../domain/attachment';

export type ScanDecision =
  | { kind: 'evidence'; scan: Extract<Scan, { kind: 'clean' }> }
  | { kind: 'rejected'; reason: 'cancelled' | 'object-unverified' | 'scanner-unavailable' | 'scan-not-clean' | 'evidence-mismatch' };

/** Internal evidence gate only, NOT finalize authority. No default scanner.
 * No registry/fake implementation, no repo mutations, cleanup or quota release.
 * Caller must route rejection through durable 2B deletion orders, not unlink. */
export async function scanFinalObject(storage: PrivateObjectStorage, scanner: MalwareScanner,
  object: ObjectIdentity, signal: AbortSignal,
  approved: Readonly<{ engine: string; policy: string }>): Promise<ScanDecision> {
  if (signal.aborted) return { kind: 'rejected', reason: 'cancelled' };
  if (!object.key || !object.version || !/^[a-f0-9]{64}$/.test(object.digest) ||
      !approved.engine.trim() || !approved.policy.trim()) {
    return { kind: 'rejected', reason: 'object-unverified' };
  }
  try {
    const observation = await storage.observe(object.key as Parameters<PrivateObjectStorage['observe']>[0], object.version);
    if (observation.kind !== 'present' || !observation.ioEnded ||
        observation.object.key !== object.key || observation.object.version !== object.version ||
        observation.object.digest !== object.digest || observation.bytes <= 0n || observation.bytes > 5242880n) {
      return { kind: 'rejected', reason: 'object-unverified' };
    }
    const scan = await scanner.inspect(object, signal);
    if (signal.aborted) return { kind: 'rejected', reason: 'cancelled' };
    if (!scan || scan.kind !== 'clean') return { kind: 'rejected', reason: 'scan-not-clean' };
    if (!scan.object || scan.object.key !== object.key || scan.object.version !== object.version ||
        scan.object.digest !== object.digest || scan.engine !== approved.engine || scan.policy !== approved.policy) {
      return { kind: 'rejected', reason: 'evidence-mismatch' };
    }
    return { kind: 'evidence', scan };
  } catch {
    return { kind: 'rejected', reason: signal.aborted ? 'cancelled' : 'scanner-unavailable' };
  }
}
