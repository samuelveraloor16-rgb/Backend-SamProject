/** QA opt-in: solo clúster temporal YA disponible, nunca inicia servicios.
 * Sin DATABASE_URL heredada ni DML en tablas reales: únicamente pg_temp + ROLLBACK.
 */
import { Client } from 'pg';
import { consultaMiDia } from '../../src/infraestructura/mi-dia/mi-dia.sql';
import type { GrupoMiDia, ItemMiDia } from '../../src/dominio/puertos/mi-dia.port';

const disponible = Boolean(process.env.SAM_MIDIA_QA_URL);
const suite = disponible ? describe : describe.skip;
suite('Mi día PostgreSQL temporal aislado (opt-in)', () => {
  let pg: Client;
  beforeAll(async () => {
    const url = new URL(process.env.SAM_MIDIA_QA_URL!);
    if (!['127.0.0.1', '[::1]'].includes(url.hostname) || url.port !== '55433' ||
      url.username !== 'qa_sam_isolated' || url.pathname !== '/sam_rfqa_push' ||
      !process.env.SAM_MIDIA_QA_SYSID || !process.env.SAM_MIDIA_QA_DIR) throw new Error('QA aislada explícita requerida');
    pg = new Client({ connectionString: url.toString(), connectionTimeoutMillis: 2000 });
    await pg.connect();
    const { rows: [r] } = await pg.query(`SELECT current_user AS usr, current_database() AS db, system_identifier::text AS sysid,
      current_setting('data_directory') AS dir, inet_server_port()::text AS port FROM pg_control_system()`);
    expect(r).toEqual({ usr: 'qa_sam_isolated', db: 'sam_rfqa_push', sysid: process.env.SAM_MIDIA_QA_SYSID,
      dir: process.env.SAM_MIDIA_QA_DIR, port: url.port });
    await pg.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    await pg.query(`CREATE TEMP TABLE espacios_de_trabajo (id text, nombre text) ON COMMIT DROP;
      CREATE TEMP TABLE proyectos (id text, nombre text, "espacioId" text, "eliminadoEn" timestamp, archivado boolean DEFAULT false) ON COMMIT DROP;
      CREATE TEMP TABLE membresias ("espacioId" text, "usuarioId" text) ON COMMIT DROP;
      CREATE TEMP TABLE tareas (id text, titulo text, prioridad text DEFAULT 'MEDIA', estado text DEFAULT 'PENDIENTE',
        "fechaLimite" timestamp, "tareaPadreId" text, "proyectoId" text, "responsableId" text) ON COMMIT DROP;
      SET LOCAL search_path TO pg_temp, pg_catalog;
      SET LOCAL timezone TO 'Pacific/Auckland';`);
  });
  beforeEach(async () => {
    await pg.query(`TRUNCATE pg_temp.tareas, pg_temp.proyectos, pg_temp.espacios_de_trabajo, pg_temp.membresias;
      INSERT INTO pg_temp.espacios_de_trabajo VALUES ('e','Espacio'), ('ajeno','Ajeno');
      INSERT INTO pg_temp.proyectos(id,nombre,"espacioId") VALUES ('p','Proyecto','e'), ('p2','Segundo','e'), ('pa','Ajeno','ajeno');
      INSERT INTO pg_temp.membresias VALUES ('e','yo');`);
  });
  afterAll(async () => { if (pg) { await pg.query('ROLLBACK').catch(() => undefined); await pg.end(); } });
  const tarea = (id: string, fecha: string | null, proyecto = 'p', responsable = 'yo', padre: string | null = null, estado = 'PENDIENTE') =>
    pg.query(`INSERT INTO pg_temp.tareas(id,titulo,"fechaLimite","proyectoId","responsableId","tareaPadreId",estado)
      VALUES ($1,$1,$2,$3,$4,$5,$6)`, [id, fecha, proyecto, responsable, padre, estado]);
  async function leer(grupo: GrupoMiDia, zona = 'UTC', corte = '2026-12-13T00:30:00Z', page = 1, pageSize = 100) {
    const q = consultaMiDia('yo', { grupo, zona, page, pageSize });
    // ÚNICAMENTE arnés: sustituye reloj SQL en la consulta REAL. No es parámetro público.
    const text = q.text.replace('SELECT now() AS corte', `SELECT $${q.values.length + 1}::timestamptz AS corte`);
    const { rows: [r] } = await pg.query(text, [...q.values, corte]);
    return r as { corte: Date; hoy: Date; manana: Date; total: string; items: ItemMiDia[] };
  }
  it.each([
    ['America/New_York', '2026-03-08T12:00:00Z', 23, '2026-03-08T05:00:00.000Z'],
    ['America/New_York', '2026-11-01T12:00:00Z', 25, '2026-11-01T04:00:00.000Z'],
    ['Europe/Madrid', '2026-03-29T12:00:00Z', 23, '2026-03-28T23:00:00.000Z'],
    ['Australia/Lord_Howe', '2026-10-04T12:00:00Z', 23.5, '2026-10-03T13:30:00.000Z'],
  ])('medianoches civiles DST reales %s %s', async (zona, corte, horas, hoy) => {
    const r = await leer('HOY', zona, corte);
    expect(r.hoy.toISOString()).toBe(hoy);
    expect((r.manana.getTime() - r.hoy.getTime()) / 3600000).toBe(horas);
  });
  it('UTC medianoche, límites exactos, futuro sin horizonte y null últimas', async () => {
    await tarea('antes', '2026-12-12T23:59:59.999');
    await tarea('inicio', '2026-12-13T00:00:00');
    await tarea('fin', '2026-12-13T23:59:59.999');
    await tarea('manana', '2026-12-14T00:00:00');
    await tarea('lejano', '2040-01-01T00:00:00');
    await tarea('sin-fecha', null);
    expect((await leer('VENCIDAS')).items.map(t => t.id)).toEqual(['antes']);
    const hoy = await leer('HOY');
    expect(hoy.items.map(t => t.id)).toEqual(['inicio', 'fin']);
    expect(hoy.items.every(t => !t.vencida)).toBe(true);
    const proximas = await leer('PROXIMAS');
    expect(proximas.items.map(t => t.id)).toEqual(['manana', 'lejano', 'sin-fecha']);
    expect(proximas.items[2]?.fechaLimite).toBeNull();
  });
  it('día del usuario difiere de UTC/servidor, sin cambiar RF15', async () => {
    await tarea('hoy-local', '2026-12-12T23:00:00');
    expect((await leer('HOY', 'America/Guayaquil')).items.map(t => t.id)).toEqual(['hoy-local']);
    expect((await leer('VENCIDAS', 'America/Guayaquil')).items).toEqual([]);
    expect((await leer('VENCIDAS', 'UTC')).items.map(t => t.id)).toEqual(['hoy-local']);
  });
  it('solo actor asignado, membresía actual, padre válido, no HECHA/archivado/eliminado', async () => {
    await tarea('padre', null); await tarea('sub', null, 'p', 'yo', 'padre');
    await tarea('otro', null, 'p', 'otro'); await tarea('hecha', null, 'p', 'yo', null, 'HECHA');
    await tarea('sin-acceso', null, 'pa'); await tarea('padre-ajeno', null, 'p2');
    await tarea('sub-invalida', null, 'p', 'yo', 'padre-ajeno');
    await tarea('huerfana', null, 'p', 'yo', 'no-existe');
    expect((await leer('PROXIMAS')).items.map(t => t.id)).toEqual(['padre', 'padre-ajeno', 'sub']);
    await pg.query(`UPDATE pg_temp.proyectos SET archivado=true WHERE id='p2'`);
    expect((await leer('PROXIMAS')).items.map(t => t.id)).toEqual(['padre', 'sub']);
    await pg.query(`UPDATE pg_temp.tareas SET "responsableId"='otro' WHERE id='sub'`);
    expect((await leer('PROXIMAS')).items.map(t => t.id)).toEqual(['padre']);
    await pg.query(`UPDATE pg_temp.proyectos SET "eliminadoEn"=now() WHERE id='p'`);
    expect((await leer('PROXIMAS')).total).toBe('0');
    await pg.query(`UPDATE pg_temp.proyectos SET "eliminadoEn"=NULL WHERE id='p'; DELETE FROM pg_temp.membresias WHERE "usuarioId"='yo'`);
    expect((await leer('PROXIMAS')).items).toEqual([]);
  });
  it('count coherente y paginación estable sin duplicados; página fuera de rango conserva total', async () => {
    for (const id of ['c', 'a', 'b']) await tarea(id, '2026-12-14T00:00:00');
    await tarea('null', null);
    const p1 = await leer('PROXIMAS', 'UTC', undefined, 1, 2);
    const p2 = await leer('PROXIMAS', 'UTC', undefined, 2, 2);
    const p3 = await leer('PROXIMAS', 'UTC', undefined, 3, 2);
    expect([p1.total, p2.total, p3.total]).toEqual(['4', '4', '4']);
    expect([...p1.items, ...p2.items].map(t => t.id)).toEqual(['a', 'b', 'c', 'null']);
    expect(p3.items).toEqual([]);
    expect(Object.keys(p1.items[0]!).sort()).toEqual(['id','titulo','prioridad','estado','fechaLimite','vencida','tareaPadreId','proyecto','espacio'].sort());
  });
});
