import { deepStrictEqual, strictEqual, ok } from 'node:assert';
import { createHash } from 'node:crypto';
import { PushCoordinator } from '../../src/aplicacion/push/push-coordinator';
import { DetectorVencimientos } from '../../src/aplicacion/push/detector-vencimientos';
import { PrismaVencimientosRepository } from '../../src/infraestructura/repositorios/prisma-vencimientos.repository';
import type { PrismaService } from '../../src/infraestructura/prisma/prisma.service';

/** Pure future guard design; does not discover tools, credentials or targets. */
export interface Target {
  cluster: string; endpoint: string; database: string; role: string; schema: string;
}
export interface Manifest {
  testId: string;
  nonce: string;
  allowlistTarget: Target;
}
export interface Receipt {
  testId: string; nonce: string; target: Target;
  createdByHarness: true; creationId: string;
}
export function assertTarget(manifest: Manifest, observed: Target, phase: 'create' | 'seed' | 'run' | 'verify',
  existingDatabases: readonly string[], receipt?: Receipt): void {
  ok(/^[a-f0-9]{32}$/.test(manifest.nonce), 'Nonce inválido');
  ok(manifest.testId.length > 0, 'testId requerido');
  const name = `samproject_solo_inapp_${manifest.nonce}`;
  strictEqual(manifest.allowlistTarget.database, name, 'Target no exclusivo');
  for (const value of Object.values(observed)) ok(typeof value === 'string' && value.trim().length > 0, 'Identidad incompleta');
  deepStrictEqual(observed, manifest.allowlistTarget, 'Identidad target no coincide');
  if (phase === 'create') {
    ok(!existingDatabases.includes(name), 'Rechazar CUALQUIER base existente');
    return;
  }
  ok(receipt?.createdByHarness === true && receipt.creationId.length > 0, 'Falta provenancia de creación');
  strictEqual(receipt.testId, manifest.testId);
  strictEqual(receipt.nonce, manifest.nonce);
  deepStrictEqual(receipt.target, observed, 'Recibo de otro target');
  // A future adapter MUST authenticate this receipt against its private creation ledger,
  // and verify database OID/creation evidence. A user-authored JSON is NOT proof.
}

export interface Snapshot {
  notifications: { id: string; usuarioId: string; tareaId: string; tipo: string }[];
  identities: string[];
  /** Entire isolated target, all columns; canonical ordering supplied by reader. */
  outbox: unknown[];
  claims: unknown[];
  attempts: unknown[];
}
export interface ExpectedEvent {
  taskId: string; userId: string; due: Date;
  /** Initial run creates one, a separate run must expect zero with same event. */
  alreadyPersisted: boolean;
}
export function eventDigest(event: ExpectedEvent, now: Date): string {
  const key = `${event.due <= now ? 'vencfin' : 'venc24'}:${event.taskId}:${event.userId}:${event.due.toISOString()}`;
  return createHash('sha256').update(JSON.stringify([key, event.userId])).digest('hex');
}

/** No NestApp, scheduler, providers, pool, environment or connection constructor.
 * DB adapter is intentionally absent from this delivery. Caller supplies an already
 * guarded storage boundary. Today only the audited double below is executable. */
export async function runOnce(db: PrismaService, readSnapshot: () => Promise<Snapshot>, event: ExpectedEvent, now: Date) {
  ok(Number.isFinite(now.getTime()) && Number.isFinite(event.due.getTime()), 'Fecha inválida');
  ok(event.due.getTime() > now.getTime() && event.due.getTime() <= now.getTime() + 86400000, 'Fixture debe vencer en 24h');
  const before = structuredClone(await readSnapshot());
  const digest = eventDigest(event, now);
  const type = 'TAREA_POR_VENCER';
  const matches = (s: Snapshot) => s.notifications.filter(n => n.tareaId === event.taskId && n.usuarioId === event.userId && n.tipo === type);
  strictEqual(matches(before).length, event.alreadyPersisted ? 1 : 0, 'Baseline aviso inesperado');
  strictEqual(before.identities.filter(d => d === digest).length, event.alreadyPersisted ? 1 : 0, 'Baseline identidad inesperado');
  let forbiddenCalls = 0;
  const dispatcher = { despachar: async (): Promise<number> => {
    forbiddenCalls++; throw new Error('Dispatcher prohibido');
  } };
  const detector = new DetectorVencimientos(new PrismaVencimientosRepository(db));
  const coordinator = new PushCoordinator(detector, dispatcher, () => false, () => new Date(now));
  // Exactly one explicit coordinator invocation per execution. Never DEFAULT.
  const result = await coordinator.ejecutar('SOLO_INAPP');
  const after = structuredClone(await readSnapshot());
  strictEqual(forbiddenCalls, 0, 'Fuga al dispatcher');
  deepStrictEqual(result, { omitido: false, deteccion: 'OK', despacho: 'OMITIDO', procesadas: 0, generadas: event.alreadyPersisted ? 0 : 1 });
  for (const key of ['outbox', 'claims', 'attempts'] as const) deepStrictEqual(after[key], before[key], `Cambio externo: ${key}`);
  strictEqual(matches(after).length, 1, 'No existe exactamente un aviso persistido');
  ok(matches(after)[0]!.id.length > 0, 'Falta ID de fila persistida');
  strictEqual(after.identities.filter(d => d === digest).length, 1, 'Falta identidad durable');
  if (event.alreadyPersisted) deepStrictEqual(after, before, 'Repetición alteró persistencia');
  else {
    deepStrictEqual(after.identities.filter(d => d !== digest), before.identities, 'Cambios de identidad ajenos');
    deepStrictEqual(after.notifications.filter(n => n.id !== matches(after)[0]!.id), before.notifications, 'Cambios de avisos ajenos');
  }
  return { evidence: 'STORAGE_BOUNDARY_NOT_DATABASE_PROOF', result, before, after, forbiddenCalls };
}
