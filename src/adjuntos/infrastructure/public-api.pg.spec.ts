import { Client } from 'pg';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { ConfigService } from '@nestjs/config';
import { AttachmentPublicApi } from './public-api.repository';
import { PrismaAttachmentRepository } from './prisma-attachments.repository';
import { AttachmentHmac } from './idempotency-hmac';
import type { PrismaService } from '../../infraestructura/prisma/prisma.service';
import { PrismaTareaRepository } from '../../infraestructura/repositorios/prisma-tarea.repository';
import { PrismaProyectoRepository } from '../../infraestructura/repositorios/prisma-proyecto.repository';

// Fixed, previously authorized disposable cluster. Never DATABASE_URL/.env or
// production credentials. All DDL is in a NEW empty database, retained after QA.
const pgQA = process.env.ADJUNTOS_PG_QA === '1' ? describe : describe.skip;
pgQA('REAL PostgreSQL55433 attachment boundaries/cascades (no storage or real scanner)', () => {
  const root = path.resolve((process.env.SAM_QA_ROOT || (() => { throw new Error('SAM_QA_ROOT_REQUIRED'); })()));
  const database = `sam_adjuntos_qa_${randomBytes(6).toString('hex')}`;
  let db: PrismaClient; let sql: Client; let api: AttachmentPublicApi; let repo: PrismaAttachmentRepository;
  let task: string; let project: string; let actor: string; let other: string; let member: string; let space: string;
  const hmac = new AttachmentHmac(randomBytes(32).toString('hex'), 'qa-v1');
  const migrations = [
    '20261117232918_init', '20261120000000_rf19', '20261121000000_idempotencia_generacion',
    '20261125120000_rf20_push_persistence', '20261125130000_rf20_dispatch_journal', '20261125180000_rf21_preferencias',
    '20261126120000_rf21_inapp', '20261126180000_rf21_correo', '20261126210000_rf22_historial_finalizaciones',
    '20261127190000_historial_general_expansivo', '20261127193000_adjuntos_bloque2a_offline',
    '20261127203000_adjuntos_bloque2b_offline', '20261127223000_adjuntos_bloque2d_offline', '20261128210000_historial_adjuntos_offline',
    '20261211190000_adjuntos_lectura_acotada',
  ];
  async function identity(client: Client, expectedDatabase: string) {
    const { rows: [r] } = await client.query(`SELECT current_user usr,current_database() db,current_setting('data_directory') dir,inet_server_port() port,system_identifier::text sysid FROM pg_control_system()`);
    expect(r).toMatchObject({ usr: 'qa_sam_isolated', db: expectedDatabase, port: 55433, sysid: (process.env.SAM_QA_SYSTEM_IDENTIFIER || (() => { throw new Error('SAM_QA_SYSTEM_IDENTIFIER_REQUIRED'); })()) });
    expect(path.resolve(r.dir).toLowerCase()).toBe(path.resolve(root, 'pgdata').toLowerCase());
  }
  beforeAll(async () => {
    const password = await readFile(path.join(root, 'pw'), 'utf8');
    const config = { host: '127.0.0.1', port: 55433, user: 'qa_sam_isolated', password, database: 'postgres', connectionTimeoutMillis: 3000 };
    const admin = new Client(config); await admin.connect();
    try {
      await identity(admin, 'postgres');
      if (!/^sam_adjuntos_qa_[0-9a-f]{12}$/.test(database)) throw Error('QA_DATABASE_NAME');
      await admin.query(`CREATE DATABASE "${database}"`);
    } finally { await admin.end(); }
    sql = new Client({ ...config, database }); await sql.connect(); await identity(sql, database);
    expect((await sql.query(`SELECT count(*)::int n FROM information_schema.tables WHERE table_schema='public'`)).rows[0].n).toBe(0);
    for (const migration of migrations) {
      // Fixed reviewed Fase1–3 allowlist; no assistant migrations, no reset.
      const text = await readFile(path.join(process.cwd(), 'prisma', 'migrations', migration, 'migration.sql'), 'utf8');
      await sql.query(text);
    }
    db = new PrismaClient({ adapter: new PrismaPg({ ...config, database }), log: [] }); await db.$connect();
    repo = new PrismaAttachmentRepository(db);
    const secret = randomBytes(32).toString('hex');
    api = new AttachmentPublicApi(db as unknown as PrismaService, { get: () => secret } as unknown as ConfigService);
    actor = (await db.usuario.create({ data: { nombre: 'Synthetic QA owner', email: `owner-${randomUUID()}@example.invalid`, passwordHash: 'not-a-login' } })).id;
    other = (await db.usuario.create({ data: { nombre: 'Synthetic QA outsider', email: `other-${randomUUID()}@example.invalid`, passwordHash: 'not-a-login' } })).id;
    member = (await db.usuario.create({ data: { nombre: 'Synthetic QA member', email: `member-${randomUUID()}@example.invalid`, passwordHash: 'not-a-login' } })).id;
    space = (await db.espacioDeTrabajo.create({ data: { nombre: 'Attachments isolated QA', membresias: { create: [{ usuarioId: actor, rol: 'ADMINISTRADOR' }, { usuarioId: member, rol: 'MIEMBRO' }] } } })).id;
    project = (await db.proyecto.create({ data: { nombre: 'Synthetic QA project', espacioId: space } })).id;
    task = (await db.tarea.create({ data: { titulo: 'Synthetic QA task', proyectoId: project } })).id;
  }, 60000);
  afterAll(async () => { await db?.$disconnect(); await sql?.end(); });
  async function analyzing(target = task) {
    const scope = hmac.scope(actor, 'POST_ADJUNTO', target, randomUUID(), ['synthetic.pdf', 'application/pdf', 100, 'a'.repeat(64)]);
    const reservation = await repo.reserve(scope); if (!('id' in reservation)) throw Error('QA_RESERVATION');
    // Explicit synthetic internal evidence ONLY to exercise SQL boundary; NOT
    // an upload, antivirus pass, LISTO or production capability accreditation.
    const claim = { id: reservation.id, generation: 0n, fence: 0n, leaseUntil: reservation.attempt.leaseUntil };
    expect(await repo.recordReceived(claim, { object: { key: reservation.key, version: randomUUID(), digest: 'a'.repeat(64) }, bytes: 100n, allWritersEnded: true },
      { filename: 'synthetic.pdf', mimeType: 'application/pdf' })).toBe(true);
    return { reservation, scope, claim };
  }
  it('starts empty, hides outsider and validates dedicated cursor', async () => {
    await expect(api.list(task, other, {}, undefined)).rejects.toMatchObject({ status: 404 });
    expect(await api.list(task, actor, {}, undefined)).toEqual({ datos: [], meta: { limite: 20, siguienteCursor: null } });
  });
  it('does not expose legacy URL or incomplete/quarantined attempts', async () => {
    await db.adjunto.create({ data: { nombreArchivo: 'legacy.pdf', mimeType: 'application/pdf', tamanoBytes: 1, url: 'https://legacy.invalid/not-downloadable', tareaId: task, subidoPorId: actor } });
    await repo.reserve(hmac.scope(actor, 'POST_ADJUNTO', task, randomUUID(), ['not-received']));
    expect((await api.list(task, actor, {}, undefined) as { datos: unknown[] }).datos).toEqual([]);
  });
  it('SQL filters before cursor pagination and reauthorizes every request', async () => {
    await analyzing(); await analyzing();
    const first = await api.list(task, actor, { limite: '1' }, undefined) as { datos: { id: string }[]; meta: { siguienteCursor: string } };
    expect(first.datos).toHaveLength(1); expect(first.meta.siguienteCursor).toEqual(expect.any(String));
    const second = await api.list(task, actor, { limite: '1', cursor: first.meta.siguienteCursor }, undefined) as { datos: { id: string }[] };
    expect(second.datos).toHaveLength(1); expect(second.datos[0]!.id).not.toBe(first.datos[0]!.id);
    await expect(api.list(task, other, { limite: '1', cursor: first.meta.siguienteCursor }, undefined)).rejects.toMatchObject({ status: 404 });
    await expect(api.list(task, member, { limite: '1', cursor: first.meta.siguienteCursor }, undefined)).rejects.toMatchObject({ status: 400 });
  });
  it('POST gate and closed DELETE do not mutate ledgers or accepted work', async () => {
    const { reservation } = await analyzing();
    const before = await db.$queryRaw`SELECT "bytesOcupados" FROM ledger_adjuntos_espacio WHERE "espacioId"=${space}`;
    await expect(api.upload(task, actor, {}, { 'idempotency-key': 'qa-key', 'content-type': 'multipart/form-data; boundary=qa' })).rejects.toMatchObject({ status: 503 });
    await expect(api.content(reservation.id, member, {}, undefined)).rejects.toMatchObject({ status: 409 });
    await expect(api.remove(reservation.id, member, {}, undefined, 'qa-key')).rejects.toMatchObject({ status: 403 });
    await expect(api.remove(reservation.id, actor, {}, undefined, 'qa-key')).rejects.toMatchObject({ status: 503 });
    expect(await db.$queryRaw`SELECT "bytesOcupados" FROM ledger_adjuntos_espacio WHERE "espacioId"=${space}`).toEqual(before);
  });
  it('real task cascade captures debt/outbox once; no bytes or storage evidence invented', async () => {
    const child = await db.tarea.create({ data: { titulo: 'Synthetic cascade task', proyectoId: project } });
    const { reservation } = await analyzing(child.id);
    const publicId = randomUUID();
    // Fixture explicitly distinguishes metadata PK from reservation PK; no
    // provenance/URL inference or assumption of accidental identity equality.
    await sql.query('UPDATE adjuntos SET id=$1 WHERE "reservaId"=$2', [publicId, reservation.id]);
    const tasks = new PrismaTareaRepository(db as unknown as PrismaService);
    await tasks.eliminar(child.id, actor);
    expect(await db.tarea.findUnique({ where: { id: child.id } })).toBeNull();
    const [order] = await sql.query('SELECT count(*)::int n FROM ordenes_eliminar_adjuntos WHERE "reservaId"=$1', [reservation.id]).then(r => r.rows);
    expect(order.n).toBe(1);
    const [debt] = await sql.query('SELECT estado,"bytesContabilizados","slotOcupado","liberadoEn" FROM reservas_adjuntos WHERE id=$1', [reservation.id]).then(r => r.rows);
    expect(debt).toMatchObject({ estado: 'ELIMINACION_PENDIENTE', bytesContabilizados: '100', slotOcupado: true, liberadoEn: null });
    const events = await sql.query(`SELECT "entidadId",detalle->>'adjuntoId' AS "adjuntoId" FROM registro_de_cambios WHERE "tareaId"=$1 AND accion='ADJUNTO_ELIMINACION_SOLICITADA'`, [child.id]);
    expect(events.rows).toEqual([{ entidadId: publicId, adjuntoId: publicId }]);
    await expect(api.list(child.id, actor, {}, undefined)).rejects.toMatchObject({ status: 404 });
  });
  it('project cascade includes subtasks and reservation-only debt without fictitious metadata', async () => {
    const p = await db.proyecto.create({ data: { nombre: 'Synthetic cascade project', espacioId: space } });
    const parent = await db.tarea.create({ data: { titulo: 'Synthetic parent', proyectoId: p.id } });
    const child = await db.tarea.create({ data: { titulo: 'Synthetic child', proyectoId: p.id, tareaPadreId: parent.id } });
    const { reservation } = await analyzing(parent.id);
    const pending = await repo.reserve(hmac.scope(actor, 'POST_ADJUNTO', child.id, randomUUID(), ['pending']));
    if (!('id' in pending)) throw Error('QA_PENDING');
    await new PrismaProyectoRepository(db as unknown as PrismaService).eliminar(p.id, actor);
    const orders = await sql.query('SELECT "reservaId" FROM ordenes_eliminar_adjuntos WHERE "reservaId"=ANY($1::text[])', [[reservation.id, pending.id]]);
    expect(orders.rows).toHaveLength(2);
    const events = await sql.query(`SELECT "entidadId" FROM registro_de_cambios WHERE "proyectoId"=$1 AND accion='ADJUNTO_ELIMINACION_SOLICITADA'`, [p.id]);
    expect(events.rows).toEqual([{ entidadId: reservation.id }]);
    expect(await db.tarea.count({ where: { proyectoId: p.id } })).toBe(0);
  });
  it('ten slots are fenced under twelve concurrent SQL reservations', async () => {
    // Separate workspace avoids consuming the earlier scenario's retained debt.
    const ws = await db.espacioDeTrabajo.create({ data: { nombre: 'Synthetic quota QA', membresias: { create: { usuarioId: actor, rol: 'ADMINISTRADOR' } } } });
    const p = await db.proyecto.create({ data: { nombre: 'Synthetic quota project', espacioId: ws.id } });
    const t = await db.tarea.create({ data: { titulo: 'Synthetic quota task', proyectoId: p.id } });
    const results = await Promise.allSettled(Array.from({ length: 12 }, () => repo.reserve(hmac.scope(actor, 'POST_ADJUNTO', t.id, randomUUID(), ['quota']))));
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(10);
    expect(results.filter(r => r.status === 'rejected').map(r => (r as PromiseRejectedResult).reason.status)).toEqual([409, 409]);
    expect((await sql.query('SELECT "slotsOcupados" FROM ledger_adjuntos_tarea WHERE "tareaId"=$1', [t.id])).rows[0].slotsOcupados).toBe(10);
    expect((await sql.query('SELECT "bytesOcupados" FROM ledger_adjuntos_espacio WHERE "espacioId"=$1', [ws.id])).rows[0].bytesOcupados).toBe('52428800');
  });
  it('confirmed idempotency replays without quota duplication and is24h from UTC commit', async () => {
    const { scope } = await analyzing();
    expect(await repo.lookup(scope)).toBe('replay');
    const before = await sql.query('SELECT "bytesOcupados" FROM ledger_adjuntos_espacio WHERE "espacioId"=$1', [space]);
    expect(await repo.reserve(scope)).toEqual({ replay: 'replay' });
    expect(await sql.query('SELECT "bytesOcupados" FROM ledger_adjuntos_espacio WHERE "espacioId"=$1', [space]).then(r => r.rows)).toEqual(before.rows);
    const { rows: [marker] } = await sql.query(`SELECT extract(epoch FROM ("confirmadoEn" AT TIME ZONE 'UTC'))*1000 AS committed,
      extract(epoch FROM ("expiraEn"-"confirmadoEn"))*1000 AS ttl,
      extract(epoch FROM clock_timestamp())*1000 AS now
      FROM idempotencias_adjuntos WHERE "actorId"=$1 AND operacion=$2 AND "claveHmac"=$3`, [scope.actor, scope.operation, scope.keyHmac]);
    expect(Number(marker.ttl)).toBe(86400000);
    expect(Math.abs(Number(marker.now) - Number(marker.committed))).toBeLessThan(10000);
    await expect(repo.reserve({ ...scope, contentHmac: 'different' })).resolves.toEqual({ replay: 'conflict' });
  });
  it('workspace100MiB cap holds across twentyone distinct task reservations', async () => {
    const ws = await db.espacioDeTrabajo.create({ data: { nombre: 'Synthetic workspace-cap QA', membresias: { create: { usuarioId: actor, rol: 'ADMINISTRADOR' } } } });
    const p = await db.proyecto.create({ data: { nombre: 'Synthetic space quota', espacioId: ws.id } });
    const tasks = await Promise.all(Array.from({ length: 21 }, () => db.tarea.create({ data: { titulo: 'Synthetic space-quota task', proyectoId: p.id } })));
    const results = await Promise.allSettled(tasks.map(t => repo.reserve(hmac.scope(actor, 'POST_ADJUNTO', t.id, randomUUID(), ['space-quota']))));
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(20);
    expect(results.filter(r => r.status === 'rejected').map(r => (r as PromiseRejectedResult).reason.status)).toEqual([409]);
    expect((await sql.query('SELECT "bytesOcupados" FROM ledger_adjuntos_espacio WHERE "espacioId"=$1', [ws.id])).rows[0].bytesOcupados).toBe('104857600');
  });
});
