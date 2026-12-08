import { strictEqual } from 'node:assert';
import type { PrismaService } from '../../src/infraestructura/prisma/prisma.service';
import { runOnce, type Snapshot, type ExpectedEvent } from './harness';

export const now = new Date('2026-12-03T12:00:00Z');
export const event: ExpectedEvent = { taskId: 'ficticia-tarea', userId: 'ficticio-miembro', due: new Date('2026-12-04T12:00:00Z'), alreadyPersisted: false };

/** Simulates rows only. Does NOT prove DB locks, transactions or persistence. */
export function createDouble() {
  const state: Snapshot = {
    notifications: [], identities: [],
    outbox: [{ id: 'previo', estado: 'PENDIENTE', intentos: 2 }],
    claims: [{ id: 'claim-previo', estado: 'RESERVADO' }],
    attempts: [{ id: 'intento-previo', resultado: 'INCIERTO' }],
  };
  const audit: string[] = [];
  const fail = (name: string) => () => { audit.push(name); throw new Error(`Prohibido: ${name}`); };
  const sealed = <T extends object>(target: T): T => new Proxy(target, { get(obj, key, receiver) {
    if (!Reflect.has(obj, key)) return fail(String(key));
    return Reflect.get(obj, key, receiver);
  } });
  const candidate = { id: event.taskId, responsableId: event.userId, fechaLimite: event.due };
  const tx = sealed({
    $queryRaw: async () => [{ id: candidate.id }], // No SQL is parsed/executed.
    tarea: sealed({ findMany: async () => [candidate], findFirst: async () => candidate }),
    identidadAviso: sealed({ createMany: async ({ data }: { data: { digest: string }[] }) => {
      const digest = data[0]!.digest;
      if (state.identities.includes(digest)) return { count: 0 };
      state.identities.push(digest); return { count: 1 };
    } }),
    preferenciaNotificacion: sealed({ findUnique: async () => ({ inApp: true, push: true }) }),
    notificacion: sealed({ create: async ({ data }: { data: Omit<Snapshot['notifications'][number], 'id'> }) => {
      const row = { ...data, id: `ficticio-aviso-${state.notifications.length + 1}` };
      state.notifications.push(row); return row;
    } }),
    pushOutbox: sealed({}), dispositivo: sealed({}),
  });
  const db = sealed({ ...tx, $transaction: async (fn: (t: typeof tx) => Promise<unknown>, options: unknown) => {
    strictEqual(JSON.stringify(options), JSON.stringify({ isolationLevel: 'Serializable' }));
    const before = structuredClone(state);
    try { return await fn(tx); } catch (error) { Object.assign(state, before); throw error; }
  } });
  return { db: db as unknown as PrismaService, state, audit, snapshot: async () => structuredClone(state) };
}

export async function runDoubleOnce() {
  const storage = createDouble();
  const report = await runOnce(storage.db, storage.snapshot, event, now);
  strictEqual(storage.audit.length, 0, 'Intento externo atrapado');
  return { mode: 'DOBLES_SIN_BD', ...report };
}
