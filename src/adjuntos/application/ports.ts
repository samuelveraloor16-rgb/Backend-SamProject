import type { Attempt, ObjectIdentity, ReplayScope, Scan } from '../domain/attachment';

declare const scopedKey: unique symbol;
/** Emitida únicamente por servidor, única por intento; jamás filename/ruta cliente. */
export type ScopedKey = string & { readonly [scopedKey]: true };
export type Observation =
  | { kind: 'present'; object: ObjectIdentity; bytes: bigint; ioEnded: boolean }
  | { kind: 'absent-confirmed'; ioEnded: true }
  | { kind: 'uncertain'; ioEnded: boolean };
export interface PrivateObjectStorage {
  /** Immutable/no-clobber; contar bytes durante IO. Deadline/cancel NO prueban fin IO. */
  put(input: { key: ScopedKey; body: AsyncIterable<Uint8Array>; maxBytes: bigint;
    expectedDigest: string; expectedBytes: bigint;
    noClobber: true; deadline: number; signal: AbortSignal }): Promise<Observation>;
  observe(key: ScopedKey, version?: string): Promise<Observation>;
  read(object: ObjectIdentity, signal: AbortSignal): Promise<AsyncIterable<Uint8Array>>;
  deleteExact(key: ScopedKey, version: string | undefined, signal: AbortSignal): Promise<Observation>;
  /** Barrera acreditada para TODOS los escritores, incluidos puts tardíos. */
  cancelAndSettle(key: ScopedKey): Promise<Observation>;
}
export interface MalwareScanner {
  /** Examinar bytes finales exactos inmutables; fake exclusivamente tests. */
  inspect(object: ObjectIdentity, signal: AbortSignal): Promise<Scan>;
}
export type Claim = Readonly<{ id: string; generation: bigint; fence: bigint; leaseUntil: number }>;
export interface AttachmentTransactions {
  /** Lock workspace→proyectos→tareas→reserva. Autorizar contexto ACTUAL antes de cuota.
   * Reserva 5MiB+slot antes IO; ledger SUM y evento mínimo atómicos. Sin IO en TX. */
  reserve(scope: ReplayScope): Promise<{ id: string; attempt: Attempt; key: ScopedKey } | { replay: 'replay' | 'conflict' | 'pending' }>;
  /** Evidencia interna del adaptador, nunca DTO cliente ni prueba basada en timeout. */
  recordReceived(claim: Claim, evidence: { object: ObjectIdentity; bytes: bigint; allWritersEnded: true },
    metadata: { filename: string; mimeType: 'application/pdf' | 'image/png' | 'image/jpeg' }): Promise<boolean>;
  renewUpload(claim: Claim): Promise<Claim | null>;
  /** Revalidar ubicación/archivo/permisos y CAS; no doblecontar reserva y real. */
  finalize(claim: Claim, scan: Scan): Promise<boolean>;
  /** Tombstone+fence+orden independiente+evento mínimo en una TX. */
  requestDeletion(scope: ReplayScope): Promise<void>;
  /** La reserva independiente conserva clave incluso si cascada elimina Adjunto.
   * Futuro writer debe crear orden y cancelar intentos ANTES del delete. */
  captureBeforeCascade(context: { workspace: string; taskIds: readonly string[] }): Promise<void>;
}
export interface IdempotencyRepository {
  /** HMAC versionada con secreto servidor configurado, sin secreto hardcoded.
   * Replay 24h desde commit, reautorizar scope; purga NO borra deuda/reservas. */
  lookup(scope: ReplayScope): Promise<'missing' | 'expired' | 'conflict' | 'pending' | 'replay'>;
}
export interface DeletionProcessorRepository {
  claim(now: number, leaseMs: 120000): Promise<Claim | null>;
  renew(claim: Claim, now: number, leaseMs: 120000): Promise<Claim | null>;
  /** CAS fence vigente; ausencia exacta+fin IO; release ledger/slot una sola vez
   * y evento SISTEMA tipado. Expirar lease NO acredita IO terminado. */
  acknowledge(claim: Claim, absence: { kind: 'absent-confirmed'; ioEnded: true; allWritersEnded: true }): Promise<boolean>;
  /** Backoff 1min→1h, sin discard; alarma >=24h. */
  retry(claim: Claim, nextAt: number): Promise<boolean>;
}
