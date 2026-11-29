/** Interno y puro. No registrado en Nest: cargas productivas OFF. */
export const LIMITS = { file: 5242880n, workspace: 104857600n, slots: 10 } as const;
export type State = 'CUARENTENA' | 'ANALIZANDO' | 'LISTO' | 'RECHAZADO' | 'ELIMINACION_PENDIENTE';
export type ObjectIdentity = Readonly<{ key: string; version: string; digest: string }>;
export type Scan =
  | { kind: 'clean'; object: ObjectIdentity; engine: string; policy: string }
  | { kind: 'infected' | 'unknown' | 'unavailable' };
export type Attempt = Readonly<{
  state: State; generation: bigint; fence: bigint; leaseUntil: number;
  bytes: bigint; slot: boolean; ioEnded: boolean; released: boolean;
  object?: ObjectIdentity;
}>;
function requireInvariant(ok: boolean): asserts ok {
  if (!ok) throw new Error('ADJUNTO_INVARIANTE');
}
export function reserve(occupied: bigint, slots: number): { bytes: bigint; slots: number } {
  requireInvariant(occupied >= 0n && occupied <= LIMITS.workspace && Number.isInteger(slots) && slots >= 0);
  requireInvariant(occupied + LIMITS.file <= LIMITS.workspace && slots < LIMITS.slots);
  return { bytes: occupied + LIMITS.file, slots: slots + 1 };
}
export function fenceCurrent(a: Attempt, generation: bigint, fence: bigint, now: number): void {
  requireInvariant(a.generation === generation && a.fence === fence && now < a.leaseUntil && !a.released);
}
export function claimExpired(a: Attempt, now: number): Attempt {
  requireInvariant(!a.released && now >= a.leaseUntil && a.fence >= 0n && a.fence < 9223372036854775807n);
  // Renueva autoridad, NO cambia evidencia IO ni libera capacidad.
  return { ...a, fence: a.fence + 1n, leaseUntil: now + 120000 };
}
export function validFilename(name: string): boolean {
  return name.length > 0 && [...name].length <= 180 &&
    !/[\p{Cc}\p{Cs}/\\]/u.test(name);
}
export function retryDelayMs(attempt: number): number {
  requireInvariant(Number.isSafeInteger(attempt) && attempt >= 0);
  return Math.min(3600000, 60000 * 2 ** Math.min(attempt, 6));
}
export function received(a: Attempt, object: ObjectIdentity, bytes: bigint): Attempt {
  requireInvariant(a.state === 'CUARENTENA' && !a.released && bytes > 0n && bytes <= LIMITS.file);
  requireInvariant(!!object.key && !!object.version && /^[a-f0-9]{64}$/.test(object.digest));
  return { ...a, state: 'ANALIZANDO', object, bytes, ioEnded: true };
}
export function promote(a: Attempt, scan: Scan, generation: bigint, fence: bigint, now: number): Attempt {
  fenceCurrent(a, generation, fence, now);
  requireInvariant(a.state === 'ANALIZANDO' && a.ioEnded && !!a.object);
  if (scan.kind !== 'clean') return { ...a, state: 'RECHAZADO' };
  requireInvariant(!!scan.engine && !!scan.policy && scan.object.key === a.object.key &&
    scan.object.version === a.object.version && scan.object.digest === a.object.digest);
  return { ...a, state: 'LISTO' };
}
export function requestDeletion(a: Attempt): Attempt {
  if (a.state === 'ELIMINACION_PENDIENTE') return a;
  requireInvariant(!a.released && a.generation < 9223372036854775807n);
  return { ...a, state: 'ELIMINACION_PENDIENTE', generation: a.generation + 1n };
}
export function acknowledgeAbsence(a: Attempt, generation: bigint, fence: bigint, now: number,
  evidence: { kind: 'absent-confirmed' | 'uncertain' | 'present'; ioEnded: boolean }): Attempt {
  fenceCurrent(a, generation, fence, now);
  requireInvariant(a.state === 'ELIMINACION_PENDIENTE' && a.ioEnded && evidence.ioEnded && evidence.kind === 'absent-confirmed');
  return { ...a, bytes: 0n, slot: false, released: true };
}
export type ReplayScope = Readonly<{ actor: string; operation: 'POST_ADJUNTO' | 'DELETE_ADJUNTO'; resource: string; keyHmac: string; contentHmac: string; namespaceVersion: string }>;
export function replay(saved: ReplayScope & { expiresAt: number; committed: boolean }, input: ReplayScope, now: number): 'expired' | 'conflict' | 'pending' | 'replay' {
  if (now >= saved.expiresAt) return 'expired';
  if (Object.keys(input).some(k => input[k as keyof ReplayScope] !== saved[k as keyof ReplayScope])) return 'conflict';
  return saved.committed ? 'replay' : 'pending';
}
