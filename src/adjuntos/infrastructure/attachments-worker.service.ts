import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import type { PrismaClient } from '@prisma/client';
import type { Claim, ScopedKey } from '../application/ports';
import type { Scan } from '../domain/attachment';
import { PrismaService } from '../../infraestructura/prisma/prisma.service';
import { ATTACHMENT_RUNTIME, type AttachmentRuntime } from './attachments-runtime';
import { PrismaAttachmentDeletionRepository } from './prisma-deletions.repository';
import { PrismaAttachmentRepository } from './prisma-attachments.repository';

const LIMIT = 5242880n;
const LEASE = 120000;
const SCAN_TIMEOUT_MS = 45000;
const DELETE_TIMEOUT_MS = 30000;
const TICK_MS = 1000;

/** Durable background processor for upload scan finalization and deletion
 * orders. Not constructed unless a validated runtime exists. Fail-closed: on
 * scan unavailability the attachment stays ANALIZANDO and is retried later;
 * only a scanner verdict (clean -> LISTO, infected/unknown -> tombstone) or a
 * confirmed exact-key absence + writer barrier releases debt. */
@Injectable()
export class AttachmentsWorkerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AttachmentsWorkerService.name);
  private readonly abort = new AbortController();
  private timer?: NodeJS.Timeout;
  private busy = false;
  private stopping = false;
  private readonly repo: PrismaAttachmentRepository;
  private readonly deletions: PrismaAttachmentDeletionRepository;
  constructor(private readonly db: PrismaService,
    @Optional() @Inject(ATTACHMENT_RUNTIME) private readonly runtime: AttachmentRuntime | null) {
    const txDb = db as unknown as Pick<PrismaClient, '$transaction'>;
    this.repo = new PrismaAttachmentRepository(txDb);
    this.deletions = new PrismaAttachmentDeletionRepository(txDb);
  }
  onModuleInit(): void {
    if (!this.runtime) return;
    this.timer = setInterval(() => { void this.tick(); }, TICK_MS);
    this.timer.unref?.();
  }
  onModuleDestroy(): void {
    this.stopping = true;
    this.abort.abort();
    if (this.timer) clearInterval(this.timer);
  }
  private signalWithTimeout(ms: number): { signal: AbortSignal; done: () => void } {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    const forward = () => controller.abort();
    this.abort.signal.addEventListener('abort', forward, { once: true });
    return { signal: controller.signal, done: () => { clearTimeout(timer); this.abort.signal.removeEventListener('abort', forward); } };
  }
  private async tick(): Promise<void> {
    if (!this.runtime || this.busy || this.stopping) return;
    this.busy = true;
    try {
      await this.processScans(this.runtime, 10);
      await this.processDeletions(this.runtime, 10);
    } catch {
      this.logger.error('ADJUNTOS worker tick failed');
    } finally { this.busy = false; }
  }
  private async deferScan(claim: Claim, retryMs: number): Promise<void> {
    try { await this.repo.deferScan(claim, new Date(Date.now() + retryMs)); } catch { /* retried by lease expiry */ }
  }
  private async processScans(runtime: AttachmentRuntime, limit: number): Promise<void> {
    for (let i = 0; i < limit && !this.stopping; i++) {
      let claimed: { claim: Claim; object: { key: string; version: string; digest: string } } | null;
      try { claimed = await this.repo.claimScan(LEASE); } catch { return; }
      if (!claimed) return;
      try {
        const object = claimed.object;
        const observed = await runtime.storage.observe(object.key as ScopedKey, object.version);
        if (observed.kind !== 'present' || !observed.ioEnded || observed.object.key !== object.key ||
            observed.object.version !== object.version || observed.object.digest !== object.digest ||
            observed.bytes < 1n || observed.bytes > LIMIT) {
          await this.deferScan(claimed.claim, runtime.scanRetryMs);
          continue;
        }
        const { signal, done } = this.signalWithTimeout(SCAN_TIMEOUT_MS);
        let scan: Scan;
        try { scan = await runtime.scanner.inspect(object, signal); }
        catch { scan = { kind: 'unavailable' }; }
        finally { done(); }
        if (scan.kind === 'clean') {
          if (scan.object.key !== object.key || scan.object.version !== object.version ||
              scan.object.digest !== object.digest || scan.engine !== runtime.approved.engine ||
              scan.policy !== runtime.approved.policy) {
            await this.deferScan(claimed.claim, runtime.scanRetryMs);
            continue;
          }
          await this.repo.finalize2D(claimed.claim, scan);
        } else if (scan.kind === 'infected' || scan.kind === 'unknown') {
          // Non-clean scanner verdict: durable tombstone + deletion order, not unlink.
          await this.repo.finalize2D(claimed.claim, scan);
        } else {
          // Scanner unreachable/timeout/mismatch: fail-closed, keep ANALIZANDO and retry.
          await this.deferScan(claimed.claim, runtime.scanRetryMs);
        }
      } catch {
        await this.deferScan(claimed.claim, runtime.scanRetryMs);
      }
    }
  }
  private async retryDeletion(claim: Claim, attempts: number): Promise<void> {
    const exponent = Math.min(Math.max(attempts, 0), 6);
    // Durable retry requires nextAt >= dbNow()+60000; keep a margin for the DB clock read after this call.
    const delay = Math.min(3540000, 60000 * 2 ** exponent);
    try { await this.deletions.retry(claim, Date.now() + delay + 1000); } catch { /* lease expiry retries later */ }
  }
  private async processDeletions(runtime: AttachmentRuntime, limit: number): Promise<void> {
    for (let i = 0; i < limit && !this.stopping; i++) {
      let claim: Claim | null;
      try { claim = await this.deletions.claim(Date.now(), LEASE); } catch { return; }
      if (!claim) return;
      let attempts = 0;
      try {
        const target = await this.deletions.describe(claim);
        if (!target) continue;
        attempts = target.intentos;
        if (!target.version) { await this.retryDeletion(claim, attempts); continue; }
        const { signal, done } = this.signalWithTimeout(DELETE_TIMEOUT_MS);
        let absence;
        try { absence = await runtime.storage.deleteExact(target.key as ScopedKey, target.version, signal); }
        catch { absence = { kind: 'uncertain', ioEnded: false } as const; }
        finally { done(); }
        if (absence.kind === 'absent-confirmed' && absence.ioEnded) {
          const acked = await this.deletions.acknowledge(claim, { kind: 'absent-confirmed', ioEnded: true, allWritersEnded: true });
          if (!acked) await this.retryDeletion(claim, attempts);
        } else {
          await this.retryDeletion(claim, attempts);
        }
      } catch {
        await this.retryDeletion(claim, attempts);
      }
    }
  }
}