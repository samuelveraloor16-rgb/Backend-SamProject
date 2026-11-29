import type { PrismaClient } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { PrismaAttachmentRepository } from './prisma-attachments.repository';
import { PrismaAttachmentDeletionRepository } from './prisma-deletions.repository';
import { AttachmentHmac } from './idempotency-hmac';
import { captureTaskReservations, lockLedger, type ReservationRow, type Tx } from './transaction-helpers';
import type { AttachmentTransactions, DeletionProcessorRepository, IdempotencyRepository } from '../application/ports';
import { LIMITS, type ReplayScope } from '../domain/attachment';
import { appendAttachmentHistorial } from '../../infraestructura/repositorios/prisma-historial-append';

type Order = { id: string; reservaId: string; espacioId: string; proyectoId: string; tareaId: string;
  generacion: bigint; fence: bigint; estado: string; leaseHasta: Date | null; proximaEjecucionEn: Date; completadoEn?: Date };
type Marker = { actorId: string; operacion: string; claveHmac: string; recursoId: string; contenidoHmac: string;
  namespaceVersion: string; reservaId: string; confirmadoEn: Date | null; expiraEn: Date; creadoEn: Date };
type IntentRow = { reservaId: string; clave: string; generacion: bigint; fence: bigint; digestEsperado: string;
  bytesEsperados: bigint; nombreArchivo: string; mimeType: string; versionObservada?: string };
/** TEST ONLY: a FIFO rollback model interpreting the used statements. NOT SQL execution,
 * PostgreSQL locks, isolation, triggers, FK or real concurrency evidence. Unknown SQL fails. */
class Model {
  now = new Date('2026-11-27T10:00:00Z');
  state = {
    intents: new Map<string, IntentRow>(),
    bytes: new Map<string, bigint>(), slots: new Map<string, { espacioId: string; slotsOcupados: number }>(),
    reservations: new Map<string, ReservationRow>(), markers: new Map<string, Marker>(), orders: new Map<string, Order>(),
    tasks: new Map([['t', 'p'], ['child', 'p'], ['other', 'p2']]),
    projects: new Map([['p', { espacioId: 'w', archivado: false }], ['p2', { espacioId: 'w2', archivado: false }]]),
    members: new Map([['w/u', 'MIEMBRO'], ['w/admin', 'ADMINISTRADOR'], ['w/v', 'MIEMBRO'], ['w2/u', 'MIEMBRO']]),
    metadata: new Map<string, { tareaId: string; subidoPorId: string; reservaId: string }>(), logs: [] as unknown[][],
  };
  trace: string[] = [];
  fail = '';
  failAfter = '';
  private tail: Promise<unknown> = Promise.resolve();
  readonly tx = {
    $queryRaw: (sql: TemplateStringsArray | { strings: readonly string[]; values: unknown[] }, ...values: unknown[]) => this.query(sql, values, false),
    $executeRaw: (sql: TemplateStringsArray | { strings: readonly string[]; values: unknown[] }, ...values: unknown[]) => this.query(sql, values, true),
    tarea: {
      findUnique: ({ where: { id } }: { where: { id: string } }) => {
        const project = this.state.tasks.get(id); const p = project && this.state.projects.get(project);
        return Promise.resolve(project && p ? { proyectoId: project, proyecto: p } : null);
      },
      findMany: ({ where: { id: { in: ids } } }: { where: { id: { in: string[] } } }) => Promise.resolve(ids.flatMap(id => {
        const p = this.state.tasks.get(id); return p ? [{ id, proyectoId: p }] : [];
      })),
    },
    adjunto: {
      findUnique: ({ where: { id } }: { where: { id: string } }) => Promise.resolve(this.state.metadata.get(id) ?? null),
      deleteMany: ({ where: { id } }: { where: { id: string } }) => { this.state.metadata.delete(id); return Promise.resolve({ count: 1 }); },
    },
  };
  readonly db = { $transaction: <T>(work: (tx: Tx) => Promise<T>) => {
    const result = this.tail.then(async () => {
      const saved = structuredClone(this.state);
      try { return await work(this.tx as unknown as Tx); } catch (e) { this.state = saved; throw e; }
    });
    this.tail = result.catch(() => undefined);
    return result;
  } } as unknown as Pick<PrismaClient, '$transaction'>;
  private query(input: TemplateStringsArray | { strings: readonly string[]; values: unknown[] }, args: unknown[], execute: boolean): Promise<unknown> {
    const tagged = 'strings' in input;
    const sql = (tagged ? input.strings : input).join('?').replace(/\s+/g, ' ').trim();
    const v = (tagged ? input.values : args) as (string & bigint & number & Date)[];
    this.trace.push(sql);
    if (this.fail && sql.includes(this.fail)) return Promise.reject(new Error('injected'));
    const s = this.state;
    const result = (() => {
      if (sql.startsWith('SELECT date_trunc')) return [{ now: this.now }];
      if (sql.startsWith('SELECT "reservaId" FROM intenciones_put_adjuntos') || sql.startsWith('SELECT * FROM intenciones_put_adjuntos')) return s.intents.has(v[0]!) ? [structuredClone(s.intents.get(v[0]!))] : [];
      if (sql.startsWith('INSERT INTO intenciones_put_adjuntos')) {
        s.intents.set(v[0]!, { reservaId:v[0]!, clave:v[1]!, generacion:v[2]!, fence:v[3]!, digestEsperado:v[4]!, bytesEsperados:v[5]!, nombreArchivo:v[6]!, mimeType:v[7]! }); return 1;
      }
      if (sql.startsWith('UPDATE intenciones_put_adjuntos')) {
        const i=s.intents.get(v[1]!);
        if (!i || i.clave!==v[2] || i.generacion!==v[3] || i.fence!==v[4] || i.digestEsperado!==v[5] || i.bytesEsperados!==v[6] || (i.versionObservada && i.versionObservada!==v[7])) return 0;
        i.versionObservada=v[0]!; return 1;
      }
      if (sql.startsWith('SELECT pg_advisory')) {
        if (!execute) throw new Error('UnsupportedNativeDataType: void');
        return 1; // Command rowCount only; does not model PostgreSQL locks.
      }
      if (sql.startsWith('INSERT INTO ledger_adjuntos_espacio')) { if (!s.bytes.has(v[0]!)) s.bytes.set(v[0]!, 0n); return 1; }
      if (sql.startsWith('SELECT "espacioId" FROM ledger_adjuntos_espacio')) return s.bytes.has(v[0]!) ? [{ espacioId: v[0] }] : [];
      if (sql.startsWith('SELECT "bytesOcupados"')) return [{ bytesOcupados: s.bytes.get(v[0]!) }];
      if (sql.startsWith('INSERT INTO ledger_adjuntos_tarea')) { if (!s.slots.has(v[0]!)) s.slots.set(v[0]!, { espacioId: v[1]!, slotsOcupados: 0 }); return 1; }
      if (sql.startsWith('SELECT "slotsOcupados"')) return [s.slots.get(v[0]!)];
      if (sql.startsWith('SELECT "espacioId",archivado FROM proyectos') || sql.startsWith('SELECT "espacioId" FROM proyectos')) return s.projects.has(v[0]!) ? [s.projects.get(v[0]!)] : [];
      if (sql.startsWith('SELECT "proyectoId" FROM tareas')) return s.tasks.has(v[0]!) ? [{ proyectoId: s.tasks.get(v[0]!) }] : [];
      if (sql.startsWith('SELECT id FROM usuarios')) return [{ id: v[0] }];
      if (sql.startsWith('SELECT id,"tareaId" FROM adjuntos')) return [...s.metadata].filter(([,m]) => m.reservaId === v[0]).map(([id,m]) => ({id,tareaId:m.tareaId}));
      if (sql.startsWith('SELECT "tareaId","subidoPorId","reservaId"')) return [...s.metadata.values()].filter(m => m.reservaId === v[0]);
      if (sql.startsWith('SELECT rol FROM membresias')) return s.members.has(`${v[0]}/${v[1]}`) ? [{ rol: s.members.get(`${v[0]}/${v[1]}`) }] : [];
      if (sql.startsWith('SELECT * FROM idempotencias_adjuntos')) return [...s.markers.values()].filter(m => m.actorId === v[0] && m.operacion === v[1] && m.claveHmac === v[2]);
      if (sql.startsWith('SELECT * FROM reservas_adjuntos WHERE id=')) return s.reservations.has(v[0]!) ? [structuredClone(s.reservations.get(v[0]!)!)] : [];
      if (sql.startsWith('SELECT r.*,t."proyectoId"')) return [...s.reservations.values()].filter(r => r.espacioId === v[0] && v.slice(2).includes(r.tareaId as never) && !r.liberadoEn).sort((a,b) => a.id.localeCompare(b.id)).map(r => ({...structuredClone(r),proyectoId:s.tasks.get(r.tareaId)!}));
      if (sql.startsWith('INSERT INTO reservas_adjuntos')) {
        s.reservations.set(v[0]!, { id: v[0]!, espacioId: v[1]!, proyectoId: v[2]!, tareaId: v[3]!, actorId: v[4]!, clave: v[5]!, leaseHasta: v[6]!,
          version: null, digest: null, estado: 'CUARENTENA', bytesContabilizados: LIMITS.file, bytesReales: null, slotOcupado: true, generacion: 0n, fence: 0n, ioTerminadoEn: null, liberadoEn: null }); return 1;
      }
      if (sql.startsWith('UPDATE ledger_adjuntos_espacio')) {
        const real = sql.includes('+? WHERE') && sql.includes('-?+?');
        const add = sql.includes('+? WHERE') && !real;
        const id = v[real ? 2 : 1]!; const before = s.bytes.get(id)!;
        if (!add && !real && before < v[0]!) return 0;
        s.bytes.set(id, add ? before+v[0]! : real ? before-v[0]!+v[1]! : before-v[0]!); return 1;
      }
      if (sql.startsWith('UPDATE ledger_adjuntos_tarea')) {
        const l = s.slots.get(v[0]!); if (!l || (sql.includes('-1') && l.slotsOcupados === 0)) return 0;
        l.slotsOcupados += sql.includes('+1') ? 1 : -1; return 1;
      }
      if (sql.startsWith('INSERT INTO idempotencias_adjuntos')) {
        const deletion = sql.includes('"confirmadoEn","expiraEn"');
        const m: Marker = { actorId: v[0]!, operacion: v[1]!, claveHmac: v[2]!, recursoId: v[3]!, contenidoHmac: v[4]!, namespaceVersion: v[5]!, reservaId: v[6]!,
          confirmadoEn: deletion ? v[7]! : null, expiraEn: v[deletion ? 8 : 7]!, creadoEn: v[deletion ? 9 : 8]! };
        s.markers.set(`${m.actorId}/${m.operacion}/${m.claveHmac}`, m); return 1;
      }
      if (sql.startsWith('UPDATE idempotencias_adjuntos')) { for (const m of s.markers.values()) if (m.reservaId === v[2] && !m.confirmadoEn) { m.confirmadoEn=v[0]!; m.expiraEn=v[1]!; } return 1; }
      if (sql.startsWith('UPDATE reservas_adjuntos SET estado=\'ANALIZANDO\'')) {
        const r=s.reservations.get(v[6]!)!; r.estado='ANALIZANDO'; r.bytesContabilizados=v[0]!; r.bytesReales=v[1]!; r.version=v[2]!; r.digest=v[3]!; r.ioTerminadoEn=v[4]!; r.proyectoId=v[5]!; return 1;
      }
      if (sql.startsWith('UPDATE reservas_adjuntos SET estado=\'LISTO\'')) { s.reservations.get(v[3]!)!.estado='LISTO'; return 1; }
      if (sql.startsWith('UPDATE reservas_adjuntos SET "leaseHasta"')) { s.reservations.get(v[1]!)!.leaseHasta=v[0]!; return 1; }
      if (sql.startsWith('UPDATE reservas_adjuntos SET estado=\'ELIMINACION_PENDIENTE\'')) { const r=s.reservations.get(v[1]!)!; r.estado='ELIMINACION_PENDIENTE'; r.generacion++; r.fence++; r.leaseHasta=null; r.proyectoId=v[0]!; return 1; }
      if (sql.startsWith('UPDATE reservas_adjuntos SET "bytesContabilizados"=0')) { const r=s.reservations.get(v[3]!)!; r.bytesContabilizados=0n; r.slotOcupado=false; r.ioTerminadoEn ??= v[0]!; r.liberadoEn=v[2]!; return 1; }
      if (sql.startsWith('INSERT INTO adjuntos')) { s.metadata.set(v[0]!, { tareaId: v[4]!, subidoPorId:v[5]!, reservaId:v[6]! }); return 1; }
      if (sql.startsWith('INSERT INTO registro_de_cambios')) { s.logs.push(v); return 1; }
      if (sql.startsWith('INSERT INTO ordenes_eliminar_adjuntos')) {
        const r=s.reservations.get(v[1]!)!;
        if (![...s.orders.values()].some(o => o.reservaId === r.id)) s.orders.set(v[0]!, { id:v[0]!, reservaId:r.id, espacioId:r.espacioId, proyectoId:r.proyectoId, tareaId:r.tareaId, generacion:r.generacion, fence:0n, leaseHasta:null, estado:'PENDIENTE', proximaEjecucionEn:this.now }); return 1;
      }
      if (sql.startsWith('SELECT * FROM ordenes_eliminar_adjuntos WHERE id=')) return s.orders.has(v[0]!) ? [structuredClone(s.orders.get(v[0]!)!)] : [];
      if (sql.startsWith('SELECT * FROM ordenes_eliminar_adjuntos')) return [...s.orders.values()].filter(o => o.estado !== 'COMPLETADA' && o.proximaEjecucionEn <= this.now && (!o.leaseHasta || o.leaseHasta <= this.now)).slice(0,1);
      if (sql.startsWith('UPDATE ordenes_eliminar_adjuntos SET fence=')) { const o=s.orders.get(v[1]!)!; o.fence++; o.estado='EN_CURSO'; o.leaseHasta=v[0]!; return [{ fence:o.fence }]; }
      if (sql.startsWith('UPDATE ordenes_eliminar_adjuntos SET "leaseHasta"')) { s.orders.get(v[1]!)!.leaseHasta=v[0]!; return 1; }
      if (sql.startsWith('UPDATE ordenes_eliminar_adjuntos SET estado=\'COMPLETADA\'')) { const o=s.orders.get(v[1]!)!; o.estado='COMPLETADA'; o.completadoEn=v[0]!; o.leaseHasta=null; return 1; }
      if (sql.startsWith('UPDATE ordenes_eliminar_adjuntos SET estado=\'PENDIENTE\'')) { const o=s.orders.get(v[1]!)!; o.estado='PENDIENTE'; o.leaseHasta=null; o.proximaEjecucionEn=v[0]!; return 1; }
      throw new Error(`Unmodelled ${execute ? 'execute' : 'query'}: ${sql}`);
    })();
    if (this.failAfter && sql.includes(this.failAfter)) return Promise.reject(new Error('injected-after'));
    return Promise.resolve(result);
  }
}
// Random fixture secret; never a runtime default/configuration.
const signer = new AttachmentHmac(randomBytes(32).toString('hex'), 'tests/v1');
function scope(key='key', resource='t', actor='u', operation: ReplayScope['operation']='POST_ADJUNTO', content='digest') {
  return signer.scope(actor, operation, resource, key, [content]);
}
function fixture() {
  const m = new Model(); const repo = new PrismaAttachmentRepository(m.db); const deletes = new PrismaAttachmentDeletionRepository(m.db);
  return { m, repo, deletes };
}
async function start(repo: PrismaAttachmentRepository, key='key', task='t') {
  const result = await repo.reserve(scope(key, task));
  if ('replay' in result) throw new Error('expected new reservation');
  const claim = { id: result.id, generation: result.attempt.generation, fence: result.attempt.fence, leaseUntil: result.attempt.leaseUntil };
  return { ...result, claim, object: { key: result.key, version:'immutable/v1', digest:'a'.repeat(64) } };
}
const metadata = { filename:'archivo.pdf', mimeType:'application/pdf' as const };
const absent = { kind:'absent-confirmed' as const, ioEnded:true as const, allWritersEnded:true as const };

describe('captura identidad real §16.6 (modelo rollback, NO PostgreSQL)', () => {
  it('metadata con id distinto: evento real, orden única y lock previo al tombstone', async () => {
    const {m,repo} = fixture(); const r = await start(repo);
    m.state.metadata.set('metadata-real', {reservaId:r.id,tareaId:'t',subidoPorId:'u'});
    await repo.captureBeforeCascade({workspace:'w',taskIds:['t']});
    await repo.captureBeforeCascade({workspace:'w',taskIds:['t']});
    expect(m.state.logs).toHaveLength(1); expect(m.state.orders.size).toBe(1);
    expect(m.state.logs[0]![1]).toBe('metadata-real');
    expect(JSON.parse(m.state.logs[0]![3] as string)).toEqual({adjuntoId:'metadata-real'});
    expect(m.state.logs[0]!.slice(4)).toEqual([null,'SISTEMA','w','p','t']);
    expect(m.trace.findIndex(s=>s.startsWith('SELECT id,"tareaId" FROM adjuntos'))).toBeLessThan(m.trace.findIndex(s=>s.startsWith("UPDATE reservas_adjuntos SET estado='ELIMINACION_PENDIENTE'")));
  });
  it('solo reserva conserva cuota, clave y contexto/order sin historial ADJUNTO', async () => {
    const {m,repo} = fixture(); const r = await start(repo); const before = structuredClone(m.state.reservations.get(r.id)!);
    await repo.captureBeforeCascade({workspace:'w',taskIds:['t']});
    expect(m.state.logs).toEqual([]); expect(m.state.orders.size).toBe(1);
    expect(m.state.reservations.get(r.id)).toMatchObject({clave:before.clave,bytesContabilizados:before.bytesContabilizados,slotOcupado:true,liberadoEn:null});
    expect([...m.state.orders.values()][0]).toMatchObject({reservaId:r.id,espacioId:'w',proyectoId:'p',tareaId:'t'});
  });
  it('metadata de otra tarea vinculada no se confunde con ausencia ni inventa contexto', async () => {
    const {m,repo} = fixture(); const r = await start(repo);
    m.state.metadata.set('metadata-real', {reservaId:r.id,tareaId:'other',subidoPorId:'u'});
    const before = structuredClone(m.state);
    await expect(repo.captureBeforeCascade({workspace:'w',taskIds:['t']})).rejects.toThrow('ADJUNTO_METADATA');
    expect(m.state).toEqual(before);
  });
  it('append rechazado después de tombstone revierte metadata/reserva/orden', async () => {
    const {m,repo} = fixture(); const r = await start(repo);
    m.state.metadata.set('metadata-real', {reservaId:r.id,tareaId:'t',subidoPorId:'u'});
    const before = structuredClone(m.state); m.fail='INSERT INTO registro_de_cambios';
    await expect(repo.captureBeforeCascade({workspace:'w',taskIds:['t']})).rejects.toThrow('injected');
    expect(m.state).toEqual(before);
    expect(m.trace.some(s=>s.startsWith("UPDATE reservas_adjuntos SET estado='ELIMINACION_PENDIENTE'"))).toBe(true);
  });
  it('fallo después de insertar orden durable revierte orden, evento y tombstone', async () => {
    const {m,repo} = fixture(); const r = await start(repo);
    m.state.metadata.set('metadata-real', {reservaId:r.id,tareaId:'t',subidoPorId:'u'});
    const before = structuredClone(m.state); m.failAfter='INSERT INTO ordenes_eliminar_adjuntos';
    await expect(repo.captureBeforeCascade({workspace:'w',taskIds:['t']})).rejects.toThrow('injected-after');
    expect(m.state).toEqual(before);
    expect(m.trace.some(s=>s.startsWith('INSERT INTO registro_de_cambios'))).toBe(true);
  });
  it.each(['id','espacioId','proyectoId','tareaId'])('writer rechaza contexto %s vacío antes de SQL', async field => {
    const m = new Model();
    await expect(appendAttachmentHistorial(m.tx as unknown as Tx,
      {...{id:'real',espacioId:'w',proyectoId:'p',tareaId:'t'},[field]:''}, null,
      'ADJUNTO_ELIMINACION_SOLICITADA')).rejects.toThrow('Detalle de historial inválido');
    expect(m.trace).toEqual([]);
  });
});

describe('2B advisory command regression (transaction double, no SQL locks)', () => {
  it('keeps the attachment-only shared history fence before its insert on the same transaction', async () => {
    const m = new Model();
    const execute = jest.spyOn(m.tx, '$executeRaw');
    await appendAttachmentHistorial(m.tx as unknown as Tx,
      { id: 'attachment', espacioId: 'w', proyectoId: 'p', tareaId: 't' }, 'u', 'ADJUNTO_LISTO');
    expect(m.trace).toHaveLength(2);
    expect(m.trace[0]).toBe('SELECT pg_advisory_xact_lock_shared(151613)');
    expect(m.trace[1]).toContain('INSERT INTO registro_de_cambios');
    expect(execute.mock.calls[0]).toHaveLength(1);
  });
  it('rejects the original void query path explicitly', () => {
    const m = new Model();
    expect(() => m.tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${ 'scope' }, 151614))`)
      .toThrow('UnsupportedNativeDataType: void');
  });
  it('executes the identical lock SQL and scope on the transaction before reading marker and clock', async () => {
    const { m, repo } = fixture();
    const execute = jest.spyOn(m.tx, '$executeRaw');
    const query = jest.spyOn(m.tx, '$queryRaw');
    const s = scope();
    await repo.reserve(s);
    const calls = execute.mock.calls.filter(([sql]) => Array.from(sql as TemplateStringsArray).join('?').includes('pg_advisory'));
    expect(calls).toHaveLength(1);
    expect(Array.from(calls[0]![0] as TemplateStringsArray).join('$1'))
      .toBe('SELECT pg_advisory_xact_lock(hashtextextended($1, 151614))');
    expect(calls[0]!.slice(1)).toEqual([JSON.stringify([s.actor, s.operation, s.keyHmac])]);
    expect(query.mock.calls.some(([sql]) => Array.from(sql as TemplateStringsArray).join('').includes('pg_advisory'))).toBe(false);
    const lock = m.trace.findIndex(sql => sql.startsWith('SELECT pg_advisory'));
    expect(m.trace[lock - 1]).toContain('SELECT rol FROM membresias');
    expect(m.trace[lock + 1]).toContain('SELECT * FROM idempotencias_adjuntos');
    expect(m.trace[lock + 2]).toContain('SELECT date_trunc');
  });
});

describe('2D durable intentions, FIFO double only', () => {
  async function begin() {
    const f=fixture(); const a=await start(f.repo);
    const intent={ claim:a.claim, key:a.key, digest:a.object.digest, bytes:3n, ...metadata };
    return { ...f, a, intent };
  }
  it('binds identity once, rejects changed bytes/metadata/key/generation and keeps reservation unchanged', async () => {
    const {repo,m,intent}=await begin();
    expect(await repo.persistUploadIntent(scope(),intent)).toBe(true);
    expect(await repo.persistUploadIntent(scope(),intent)).toBe(true);
    for (const delta of [{digest:'b'.repeat(64)},{bytes:4n},{filename:'otro.pdf'},{key:'other' as typeof intent.key},
      {claim:{...intent.claim,generation:1n}}]) expect(await repo.persistUploadIntent(scope(),{...intent,...delta})).toBe(false);
    expect(m.state.bytes.get('w')).toBe(LIMITS.file);
    expect(m.state.slots.get('t')?.slotsOcupados).toBe(1);
    expect(m.state.reservations.get(intent.claim.id)?.ioTerminadoEn).toBeNull();
  });
  it('version observation survives tombstone/cascade but cannot confirm or imply writers ended', async () => {
    const {repo,m,intent,a}=await begin();
    await repo.persistUploadIntent(scope(),intent);
    const e={intent,object:a.object,bytes:3n,allWritersEnded:false as const};
    expect(await repo.recordVersionVerified(e)).toBe(true);
    expect(await repo.recordVersionVerified({...e,object:{...a.object,version:'different'}})).toBe(false);
    expect(await repo.recordVersionVerified({...e,bytes:4n})).toBe(false);
    expect(await repo.recordReceived(a.claim,{object:a.object,bytes:3n,allWritersEnded:true},metadata)).toBe(false);
    await repo.captureBeforeCascade({workspace:'w',taskIds:['t']}); m.state.tasks.delete('t');
    expect(await repo.recordVersionVerified(e)).toBe(true);
    expect(m.state.reservations.get(a.id)?.ioTerminadoEn).toBeNull();
    expect(m.state.bytes.get('w')).toBe(LIMITS.file);
    expect(m.state.orders.size).toBe(1);
    expect(m.state.metadata.size).toBe(0);
  });
  it('reauthorizes intent and rejects obsolete generation or expired marker before IO', async () => {
    const {repo,m,intent}=await begin();
    m.state.members.delete('w/u');
    await expect(repo.persistUploadIntent(scope(),intent)).rejects.toThrow();
    expect(m.state.intents.size).toBe(0);
    m.state.members.set('w/u','MIEMBRO');
    m.now=new Date(m.now.getTime()+86400001);
    expect(await repo.persistUploadIntent(scope(),intent)).toBe(false);
  });
  it('cannot use legacy finalize to bypass unsupported structure/provider/scanner even with a clean fixture', async () => {
    const {repo,m,intent,a}=await begin(); await repo.persistUploadIntent(scope(),intent);
    // Artificial TEST-only predecessor to exercise the legacy bypass guard.
    const row=m.state.reservations.get(a.id)!; row.estado='ANALIZANDO'; row.version=a.object.version; row.digest=a.object.digest;
    for (const scan of [{kind:'clean' as const,object:a.object,engine:'test-engine',policy:'test-policy'},
      {kind:'unavailable' as const}, {kind:'unknown' as const}]) expect(await repo.finalize(a.claim,scan)).toBe(false);
    expect(row.ioTerminadoEn).toBeNull(); expect(row.liberadoEn).toBeNull();
    expect(m.state.bytes.get('w')).toBe(LIMITS.file); expect(m.state.slots.get('t')?.slotsOcupados).toBe(1);
    expect(m.state.logs).toHaveLength(0);
  });
  it('rolls back intent insertion failure without partial identity/metadata/audit/ledger changes', async () => {
    const {repo,m,intent}=await begin(); const before=structuredClone(m.state);
    m.fail='INSERT INTO intenciones_put_adjuntos';
    await expect(repo.persistUploadIntent(scope(),intent)).rejects.toThrow('injected');
    expect(m.state).toEqual(before);
  });
  it('rolls back after intent insert and after observation update; never leaves partial evidence', async () => {
    const {repo,m,intent,a}=await begin(); let before=structuredClone(m.state);
    m.failAfter='INSERT INTO intenciones_put_adjuntos';
    await expect(repo.persistUploadIntent(scope(),intent)).rejects.toThrow('injected-after');
    expect(m.state).toEqual(before);
    m.failAfter=''; await repo.persistUploadIntent(scope(),intent); before=structuredClone(m.state);
    m.failAfter='UPDATE intenciones_put_adjuntos';
    await expect(repo.recordVersionVerified({intent,object:a.object,bytes:3n,allWritersEnded:false})).rejects.toThrow('injected-after');
    expect(m.state).toEqual(before);
  });
});

describe('2B internal transactional persistence (FIFO double, no PostgreSQL)', () => {
  it('satisfies future ports without AppModule or storage', () => {
    const { repo, deletes }=fixture();
    const a: AttachmentTransactions=repo; const i: IdempotencyRepository=repo; const d: DeletionProcessorRepository=deletes;
    expect([a.reserve, i.lookup, d.acknowledge].every(f => typeof f === 'function')).toBe(true);
  });
  it('reserves exactly 10 slots including in-flight attempts; concurrent +1 conflicts', async () => {
    const {m,repo}=fixture();
    const results=await Promise.allSettled(Array.from({length:11}, (_,i)=>start(repo,`k${i}`)));
    expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(10);
    expect(m.state.bytes.get('w')).toBe(10n*LIMITS.file);
    expect(m.state.slots.get('t')?.slotsOcupados).toBe(10);
    expect((results.find(r=>r.status==='rejected') as PromiseRejectedResult).reason.getStatus()).toBe(409);
  });
  it('pending deletion still occupies all 10 slots until confirmed absence releases one', async () => {
    const {m,repo,deletes}=fixture();
    for (let i=0;i<10;i++) await start(repo,`pending${i}`);
    await repo.captureBeforeCascade({workspace:'w',taskIds:['t']});
    await expect(start(repo,'extra')).rejects.toMatchObject({status:409});
    expect(m.state.slots.get('t')?.slotsOcupados).toBe(10);
    const claim=(await deletes.claim(0,120000))!; await deletes.acknowledge(claim,absent);
    await start(repo,'extra'); expect(m.state.slots.get('t')?.slotsOcupados).toBe(10);
    expect(m.state.bytes.get('w')).toBe(10n*LIMITS.file);
  });
  it('allows exact workspace capacity, rejects +1 byte even with slots free', async () => {
    const {m,repo}=fixture(); m.state.bytes.set('w',LIMITS.workspace-LIMITS.file);
    await start(repo); expect(m.state.bytes.get('w')).toBe(LIMITS.workspace);
    const q=fixture(); q.m.state.bytes.set('w',LIMITS.workspace-LIMITS.file+1n);
    await expect(start(q.repo)).rejects.toMatchObject({status:409});
    expect(q.m.state.bytes.get('w')).toBe(LIMITS.workspace-LIMITS.file+1n);
  });
  it('deduplicates simultaneous missing-marker reservations; resource/content/namespace mismatch conflicts', async () => {
    const {m,repo}=fixture(); const results=await Promise.all([repo.reserve(scope()),repo.reserve(scope())]);
    expect(results.filter(r=>'replay' in r && r.replay==='pending')).toHaveLength(1);
    expect(m.state.reservations.size).toBe(1);
    // Another authorized task in the SAME workspace: this tests collision status,
    // not a cross-workspace authorization rejection (the old fixture returned 404).
    const before=structuredClone(m.state);
    expect(await repo.reserve(scope('key','child'))).toEqual({replay:'conflict'});
    expect(await repo.lookup(scope('key','child'))).toBe('conflict');
    expect(m.state).toEqual(before);
    expect(await repo.reserve(scope('key','t','u','POST_ADJUNTO','changed'))).toEqual({replay:'conflict'});
    expect(await repo.reserve({...scope(),namespaceVersion:'changed'})).toEqual({replay:'conflict'});
  });
  it('confirmed marker also conflicts across resources without replay or quota mutation', async () => {
    const {m,repo}=fixture(); const a=await start(repo);
    await repo.recordReceived(a.claim,{object:a.object,bytes:1n,allWritersEnded:true},metadata);
    const before=structuredClone(m.state);
    expect(scope().keyHmac).toBe(scope('key','child').keyHmac);
    expect(await repo.lookup(scope('key','child'))).toBe('conflict');
    expect(await repo.reserve(scope('key','child'))).toEqual({replay:'conflict'});
    expect(m.state).toEqual(before);
  });
  it('namespaces key HMAC by actor/op, content by resource; requires server secret', () => {
    expect(()=>new AttachmentHmac('', 'v1')).toThrow('SECRET');
    expect(scope().keyHmac).not.toBe(scope('key','t','v').keyHmac);
    expect(scope().keyHmac).not.toBe(scope('key','t','u','DELETE_ADJUNTO').keyHmac);
    expect(scope().keyHmac).toBe(scope('key','other').keyHmac);
    expect(scope().contentHmac).not.toBe(scope('key','other').contentHmac);
  });
  it('expiry while IO active preserves original debt/key and creates a different object identity', async () => {
    const {m,repo}=fixture(); const first=await start(repo); m.now=new Date(m.now.getTime()+86400001);
    const second=await start(repo); expect(first.key).not.toBe(second.key);
    expect(m.state.reservations.get(first.id)?.ioTerminadoEn).toBeNull();
    expect(m.state.bytes.get('w')).toBe(2n*LIMITS.file);
    expect(m.state.reservations.size).toBe(2);
  });
  it('settles maximum to real bytes once, records metadata/audit/marker atomically; replay reauthorizes', async () => {
    const {m,repo}=fixture(); const a=await start(repo);
    expect(await repo.recordReceived(a.claim,{object:a.object,bytes:1n,allWritersEnded:true},metadata)).toBe(true);
    expect(m.state.bytes.get('w')).toBe(1n);
    expect(await repo.recordReceived(a.claim,{object:a.object,bytes:1n,allWritersEnded:true},metadata)).toBe(false);
    expect(await repo.lookup(scope())).toBe('replay');
    m.state.projects.get('p')!.archivado=true;
    expect(await repo.reserve(scope())).toEqual({replay:'replay'});
    m.state.members.delete('w/u');
    await expect(repo.lookup(scope())).rejects.toMatchObject({status:404});
  });
  it.each(['INSERT INTO reservas_adjuntos','INSERT INTO idempotencias_adjuntos'])('rolls back quota/slot/attempt after %s failure', async fail => {
    const {m,repo}=fixture(); m.fail=fail;
    await expect(start(repo)).rejects.toThrow('injected');
    expect(m.state.bytes.size).toBe(0); expect(m.state.reservations.size).toBe(0); expect(m.state.slots.size).toBe(0);
  });
  it.each(['INSERT INTO adjuntos','INSERT INTO registro_de_cambios','UPDATE idempotencias_adjuntos'])('rolls back acceptance on %s failure', async fail => {
    const {m,repo}=fixture(); const a=await start(repo); m.fail=fail;
    await expect(repo.recordReceived(a.claim,{object:a.object,bytes:7n,allWritersEnded:true},metadata)).rejects.toThrow('injected');
    expect(m.state.bytes.get('w')).toBe(LIMITS.file); expect(m.state.metadata.size).toBe(0);
    expect(m.state.reservations.get(a.id)?.estado).toBe('CUARENTENA'); expect(m.state.logs).toHaveLength(0);
  });
  it('rejects oversized actual bytes without lossy Number conversion or quota modification', async () => {
    const {m,repo}=fixture(); const a=await start(repo);
    await expect(repo.recordReceived(a.claim,{object:a.object,bytes:9223372036854775807n,allWritersEnded:true},metadata)).rejects.toThrow();
    expect(m.state.bytes.get('w')).toBe(LIMITS.file);
  });
  it('finalizes only exact internal scan evidence; rejects late finalize after deletion', async () => {
    const {m,repo}=fixture(); const a=await start(repo);
    await repo.recordReceived(a.claim,{object:a.object,bytes:100n,allWritersEnded:true},metadata);
    await expect(repo.finalize(a.claim,{kind:'clean',object:{...a.object,version:'other'},engine:'scanner',policy:'v1'})).rejects.toThrow();
    expect(await repo.finalize(a.claim,{kind:'clean',object:a.object,engine:'scanner',policy:'v1'})).toBe(true);
    await repo.requestDeletion(scope('del',a.id,'u','DELETE_ADJUNTO'));
    expect(await repo.finalize(a.claim,{kind:'clean',object:a.object,engine:'scanner',policy:'v1'})).toBe(false);
    expect(m.state.bytes.get('w')).toBe(100n); expect(m.state.orders.size).toBe(1);
    await expect(repo.lookup(scope())).rejects.toMatchObject({status:404});
  });
  it.each(['INSERT INTO ordenes_eliminar_adjuntos','INSERT INTO registro_de_cambios','INSERT INTO idempotencias_adjuntos'])('rolls back deletion/tombstone on %s failure', async fail => {
    const {m,repo}=fixture(); const a=await start(repo); await repo.recordReceived(a.claim,{object:a.object,bytes:9n,allWritersEnded:true},metadata); m.fail=fail;
    await expect(repo.requestDeletion(scope('del',a.id,'u','DELETE_ADJUNTO'))).rejects.toThrow('injected');
    expect(m.state.reservations.get(a.id)?.estado).toBe('ANALIZANDO'); expect(m.state.orders.size).toBe(0);
    expect(m.state.bytes.get('w')).toBe(9n);
  });
  it('delete replay requires current author/admin and parents; repeated request creates no duplicate work', async () => {
    const {m,repo}=fixture(); const a=await start(repo); await repo.recordReceived(a.claim,{object:a.object,bytes:9n,allWritersEnded:true},metadata);
    await expect(repo.requestDeletion(scope('del',a.id,'v','DELETE_ADJUNTO'))).rejects.toMatchObject({status:403});
    const del=scope('del',a.id,'admin','DELETE_ADJUNTO'); await repo.requestDeletion(del); const logs=m.state.logs.length;
    await repo.requestDeletion(del); expect(m.state.orders.size).toBe(1); expect(m.state.logs).toHaveLength(logs);
    await expect(repo.requestDeletion(scope('new',a.id,'v','DELETE_ADJUNTO'))).rejects.toMatchObject({status:404});
    m.state.members.set('w/admin','MIEMBRO'); await expect(repo.requestDeletion(del)).rejects.toMatchObject({status:403});
    m.state.tasks.delete('t'); await expect(repo.requestDeletion(del)).rejects.toMatchObject({status:404});
  });
  it('captures parent and child attempts before cascade, including invisible IO; keys/ledger survive deleted parents', async () => {
    const {m,repo,deletes}=fixture(); const a=await start(repo); const child=await start(repo,'child','child');
    await repo.captureBeforeCascade({workspace:'w',taskIds:['t','child']});
    expect(m.state.orders.size).toBe(2); expect(m.state.reservations.get(child.id)?.estado).toBe('ELIMINACION_PENDIENTE');
    m.state.tasks.clear(); m.state.projects.clear(); m.state.members.clear(); m.state.metadata.clear();
    expect(m.state.reservations.get(a.id)?.clave).toBe(a.key); expect(m.state.bytes.get('w')).toBe(2n*LIMITS.file);
    const c=await deletes.claim(0,120000); expect(c).not.toBeNull(); expect(await deletes.acknowledge(c!,absent)).toBe(true);
    expect(m.state.bytes.get('w')).toBe(LIMITS.file);
  });
  it('stale claim/expired lease/uncertain IO never release; current all-writer absence releases exactly once', async () => {
    const {m,repo,deletes}=fixture(); await start(repo); await repo.captureBeforeCascade({workspace:'w',taskIds:['t']});
    const first=(await deletes.claim(0,120000))!; m.now=new Date(first.leaseUntil);
    expect(await deletes.acknowledge(first,absent)).toBe(false);
    const second=(await deletes.claim(0,120000))!; expect(second.fence).toBeGreaterThan(first.fence);
    expect(await deletes.acknowledge(first,absent)).toBe(false);
    expect(await deletes.acknowledge(second,{...absent,allWritersEnded:false} as unknown as typeof absent)).toBe(false);
    expect(m.state.bytes.get('w')).toBe(LIMITS.file);
    expect(await deletes.acknowledge(second,absent)).toBe(true); expect(await deletes.acknowledge(second,absent)).toBe(false);
    expect(m.state.bytes.get('w')).toBe(0n); expect(m.state.slots.get('t')?.slotsOcupados).toBe(0);
  });
  it('physical ack is atomic with log/outbox/ledger and never trusts a caller clock', async () => {
    const {m,repo,deletes}=fixture(); const r=await start(repo);
    m.state.metadata.set('metadata-real', {reservaId:r.id,tareaId:'t',subidoPorId:'u'});
    await repo.captureBeforeCascade({workspace:'w',taskIds:['t']});
    const c=(await deletes.claim(Number.MAX_SAFE_INTEGER,120000))!; expect(c.leaseUntil).toBe(m.now.getTime()+120000);
    m.fail='INSERT INTO registro_de_cambios'; await expect(deletes.acknowledge(c,absent)).rejects.toThrow('injected');
    expect(m.state.bytes.get('w')).toBe(LIMITS.file); expect([...m.state.orders.values()][0]?.estado).toBe('EN_CURSO');
    m.fail=''; expect(await deletes.acknowledge(c,absent)).toBe(true);
  });
  it('same-transaction capture rolls back with a subsequent cascade failure', async () => {
    const {m,repo}=fixture(); const a=await start(repo);
    await expect(m.db.$transaction(async tx=>{ await lockLedger(tx,'w'); await captureTaskReservations(tx,'w',['t']); throw new Error('cascade failed'); })).rejects.toThrow('cascade failed');
    expect(m.state.orders.size).toBe(0); expect(m.state.reservations.get(a.id)?.estado).toBe('CUARENTENA');
  });
  it('authorization/archive/context gates precede capacity decisions; ledger lock precedes project/task locks', async () => {
    const {m,repo}=fixture(); m.state.bytes.set('w',LIMITS.workspace); m.state.members.clear();
    await expect(start(repo)).rejects.toMatchObject({status:404});
    expect(m.trace.some(q=>q.startsWith('SELECT "bytesOcupados"'))).toBe(false);
    expect(m.trace.findIndex(q=>q.includes('ledger_adjuntos_espacio') && q.includes('FOR UPDATE'))).toBeLessThan(m.trace.findIndex(q=>q.includes('FROM proyectos')));
    m.state.members.set('w/u','MIEMBRO'); m.state.projects.get('p')!.archivado=true;
    await expect(start(repo)).rejects.toMatchObject({status:400});
    await expect(repo.captureBeforeCascade({workspace:'w2',taskIds:['t']})).rejects.toMatchObject({status:404});
  });
  it('lease renew does not settle IO; expired upload cannot renew or receive late bytes', async () => {
    const {m,repo}=fixture(); const a=await start(repo); m.now=new Date(m.now.getTime()+1000);
    const renewed=await repo.renewUpload(a.claim); expect(renewed?.leaseUntil).toBe(m.now.getTime()+120000);
    expect(m.state.reservations.get(a.id)?.ioTerminadoEn).toBeNull();
    m.now=new Date(renewed!.leaseUntil);
    expect(await repo.renewUpload(renewed!)).toBeNull();
    expect(await repo.recordReceived(renewed!,{object:a.object,bytes:1n,allWritersEnded:true},metadata)).toBe(false);
    expect(m.state.bytes.get('w')).toBe(LIMITS.file);
  });
  it('renew/retry use live fencing; backoff preserves debt and pending order', async () => {
    const {m,repo,deletes}=fixture(); await start(repo); await repo.captureBeforeCascade({workspace:'w',taskIds:['t']});
    const claim=(await deletes.claim(0,120000))!;
    expect(await deletes.renew({...claim,fence:claim.fence+1n},0,120000)).toBeNull();
    const renewed=await deletes.renew(claim,0,120000); expect(renewed).not.toBeNull();
    await expect(deletes.retry(claim,m.now.getTime()+59999)).rejects.toThrow('BACKOFF');
    expect(await deletes.retry(claim,m.now.getTime()+60000)).toBe(true);
    expect(await deletes.acknowledge(claim,absent)).toBe(false);
    expect(await deletes.claim(0,120000)).toBeNull(); expect(m.state.bytes.get('w')).toBe(LIMITS.file);
  });
  it.each(['UPDATE ledger_adjuntos_espacio','UPDATE ordenes_eliminar_adjuntos SET estado=\'COMPLETADA\''])('ack rolls back release-once after %s failure', async fail => {
    const {m,repo,deletes}=fixture(); await start(repo); await repo.captureBeforeCascade({workspace:'w',taskIds:['t']});
    const claim=(await deletes.claim(0,120000))!; m.fail=fail;
    await expect(deletes.acknowledge(claim,absent)).rejects.toThrow('injected');
    expect(m.state.bytes.get('w')).toBe(LIMITS.file); expect([...m.state.reservations.values()][0]?.liberadoEn).toBeNull();
    m.fail=''; expect(await deletes.acknowledge(claim,absent)).toBe(true);
  });
  it.each([true,false])('model finalize/delete scheduling (delete first: %s) never resurrects', async deleteFirst => {
    const {m,repo}=fixture(); const a=await start(repo); await repo.recordReceived(a.claim,{object:a.object,bytes:5n,allWritersEnded:true},metadata);
    const finalize=()=>repo.finalize(a.claim,{kind:'clean',object:a.object,engine:'internal-fixture',policy:'v1'});
    const remove=()=>repo.requestDeletion(scope('del',a.id,'u','DELETE_ADJUNTO'));
    await Promise.all(deleteFirst ? [remove(),finalize()] : [finalize(),remove()]);
    expect(m.state.reservations.get(a.id)?.estado).toBe('ELIMINACION_PENDIENTE'); expect(m.state.orders.size).toBe(1);
    expect(m.state.bytes.get('w')).toBe(5n);
  });
});
