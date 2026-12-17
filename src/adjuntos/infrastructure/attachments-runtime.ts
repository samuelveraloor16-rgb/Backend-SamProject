import { Logger } from '@nestjs/common';
import type { MalwareScanner, PrivateObjectStorage } from '../application/ports';
import { ClamAvScanner } from './clamav-scanner';
import { AttachmentHmac } from './idempotency-hmac';
import { WindowsPrivateStorage } from './windows-private-storage';

export const ATTACHMENT_RUNTIME = Symbol('ATTACHMENT_RUNTIME');
export type AttachmentRuntime = Readonly<{
  storage: PrivateObjectStorage;
  hmac: AttachmentHmac;
  scanner: MalwareScanner;
  approved: Readonly<{ engine: string; policy: string }>;
  scanRetryMs: number;
}>;
const logger = new Logger('AttachmentsRuntime');

function positiveInt(raw: string | undefined, fallback?: number): number | null {
  if (raw === undefined) return fallback ?? null;
  if (!/^[1-9][0-9]*$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value <= 2147483647 ? value : null;
}

/** Operational gate for the Fase 3 attachment runtime. Fails closed (returns
 * null) unless every private resource is explicitly configured and validated.
 * No default scanner, no fallback secrets, no filesystem side effects on failure. */
export async function createAttachmentRuntime(env: NodeJS.ProcessEnv = process.env): Promise<AttachmentRuntime | null> {
  if (env.ADJUNTOS_ENABLED !== 'true') return null;
  try {
    const environment = env.ADJUNTOS_ENVIRONMENT;
    const root = env.ADJUNTOS_STORAGE_ROOT;
    const idempotencySecret = env.ADJUNTOS_IDEMPOTENCIA_SECRET;
    const cursorSecret = env.ADJUNTOS_CURSOR_SECRET;
    const namespaceVersion = env.ADJUNTOS_NAMESPACE_VERSION || 'adjuntos-v1';
    const clamHost = env.ADJUNTOS_CLAMAV_HOST;
    const clamPort = positiveInt(env.ADJUNTOS_CLAMAV_PORT);
    const approvedVersion = env.ADJUNTOS_CLAMAV_APPROVED_VERSION;
    const policy = env.ADJUNTOS_CLAMAV_POLICY;
    const timeoutMs = positiveInt(env.ADJUNTOS_CLAMAV_TIMEOUT_MS, 15000);
    const scanRetryMs = positiveInt(env.ADJUNTOS_SCAN_RETRY_MS, 5000);
    if (!environment || !root || !idempotencySecret || Buffer.byteLength(idempotencySecret) < 32 ||
        !cursorSecret || Buffer.byteLength(cursorSecret) < 32 || !namespaceVersion ||
        (clamHost !== '127.0.0.1' && clamHost !== '::1') || clamPort === null || clamPort < 1 || clamPort > 65535 ||
        !approvedVersion || !approvedVersion.startsWith('ClamAV ') || !policy || !policy.trim() ||
        timeoutMs === null || timeoutMs < 1 || timeoutMs > 60000 ||
        scanRetryMs === null || scanRetryMs < 1000 || scanRetryMs > 60000) {
      logger.warn('ADJUNTOS runtime disabled: configuration incomplete (fail-closed)');
      return null;
    }
    const storage = await WindowsPrivateStorage.create({
      environment, root, repositoryRoots: [process.cwd()],
    });
    const scanner = new ClamAvScanner(storage, {
      host: clamHost as '127.0.0.1' | '::1', port: clamPort, approvedVersion, policy, timeoutMs,
    });
    const hmac = new AttachmentHmac(idempotencySecret, namespaceVersion);
    return { storage, hmac, scanner, approved: { engine: approvedVersion, policy }, scanRetryMs };
  } catch (e) {
    const code = e instanceof Error ? e.message.split(/[\r\n]/)[0]!.slice(0, 80) : 'UNKNOWN';
    logger.warn(`ADJUNTOS runtime disabled (fail-closed): ${/^[A-Z0-9_]+$/.test(code) ? code : 'INIT_FAILED'}`);
    return null;
  }
}