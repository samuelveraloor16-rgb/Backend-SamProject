/** Opt-in: sólo clúster QA conocido, esquema propio vacío, dos pools y commits reales. */
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Client } from 'pg';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PrismaTareaRepository } from '../../src/infraestructura/repositorios/prisma-tarea.repository';
import type { PrismaService } from '../../src/infraestructura/prisma/prisma.service';

const url = process.env.SAM_RECURRENCIA_QA_URL;
(url ? describe : describe.skip)('Recurrencia PostgreSQL QA', () => {
  it('concurrencia real, rollback, replay, copia autorizada, calendario, restricciones y cascadas', async () => {
    const u = new URL(url!);
    if (u.hostname !== '127.0.0.1' || u.port !== '55433' || u.username !== 'qa_sam_isolated' || u.pathname !== '/sam_rfqa_push' || !process.env.SAM_RECURRENCIA_QA_DIR) throw new Error('QA explícita requerida');
    const pg = new Client({ connectionString: url, connectionTimeoutMillis: 3000 });
    const schema = `qa_recurrencia_${randomUUID().replaceAll('-', '')}`;
    const tables = ['usuarios', 'espacios_de_trabajo', 'membresias', 'proyectos', 'proyecto_miembros', 'tareas', 'etiquetas', 'tarea_etiquetas', 'registro_de_cambios', 'eventos_finalizacion_tarea'];
    let a: PrismaClient | undefined;
    let b: PrismaClient | undefined;
    let created = false;
    try {
      await pg.connect();
      const r = (await pg.query(`SELECT current_user u,current_database() db,current_setting('data_directory') d,inet_server_port() p,system_identifier::text s FROM pg_control_system()`)).rows[0];
      if (r.u !== u.username || r.db !== 'sam_rfqa_push' || r.p !== 55433 || r.s !== '7718055417743005888' || path.resolve(r.d).toLowerCase() !== path.resolve(process.env.SAM_RECURRENCIA_QA_DIR!).toLowerCase()) throw new Error('Identidad QA incorrecta');
      await pg.query(`CREATE SCHEMA "${schema}"`); created = true;
      // Sólo estructura, jamás copiar filas de tablas existentes.
      for (const t of tables) await pg.query(`CREATE TABLE "${schema}"."${t}" (LIKE public."${t}" INCLUDING ALL)`);
      const fks = (await pg.query(`SELECT c.conname,n.relname,pg_get_constraintdef(c.oid) def FROM pg_constraint c JOIN pg_class n ON n.oid=c.conrelid JOIN pg_namespace s ON s.oid=n.relnamespace WHERE c.contype='f' AND s.nspname='public' AND n.relname=ANY($1::text[])`, [tables])).rows;
      await pg.query(`SET search_path TO "${schema}",public`);
      const enums = (await pg.query(`SELECT t.typname,array_agg(e.enumlabel::text ORDER BY e.enumsortorder) labels FROM pg_type t JOIN pg_enum e ON e.enumtypid=t.oid JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname='public' AND t.typname=ANY($1::text[]) GROUP BY t.typname`, [['RolEspacio', 'EstadoTarea', 'PrioridadTarea', 'TipoEventoFinalizacion']])).rows;
      for (const e of enums) await pg.query(`CREATE TYPE "${schema}"."${e.typname}" AS ENUM (${e.labels.map((v: string) => `'${v.replaceAll("'", "''")}'`).join(',')})`);
      const cols = (await pg.query(`SELECT c.table_name,c.column_name,c.udt_name,c.column_default FROM information_schema.columns c WHERE c.table_schema=$1 AND c.udt_name=ANY($2::text[])`, [schema, enums.map(e => e.typname)])).rows;
      for (const c of cols) {
        await pg.query(`ALTER TABLE "${schema}"."${c.table_name}" ALTER COLUMN "${c.column_name}" DROP DEFAULT`);
        await pg.query(`ALTER TABLE "${schema}"."${c.table_name}" ALTER COLUMN "${c.column_name}" TYPE "${schema}"."${c.udt_name}" USING "${c.column_name}"::text::"${schema}"."${c.udt_name}"`);
        if (c.column_default) await pg.query(`ALTER TABLE "${schema}"."${c.table_name}" ALTER COLUMN "${c.column_name}" SET DEFAULT ${c.column_default.replaceAll('public.', '')}`);
      }
      for (const fk of fks) {
        // Las diez tablas seleccionadas sólo se relacionan entre sí.
        await pg.query(`ALTER TABLE "${schema}"."${fk.relname}" ADD CONSTRAINT "${fk.conname}" ${fk.def.replaceAll('REFERENCES public.', `REFERENCES "${schema}".`)}`);
      }
      const foreignRefs = (await pg.query(`SELECT c.oid FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid JOIN pg_namespace n ON n.oid=t.relnamespace JOIN pg_class r ON r.oid=c.confrelid JOIN pg_namespace rn ON rn.oid=r.relnamespace WHERE c.contype='f' AND n.nspname=$1 AND rn.nspname<>$1`, [schema])).rowCount;
      if (foreignRefs) throw new Error('FK QA fuera del esquema propio');
      await pg.query(`SET search_path TO "${schema}"`);
      await pg.query(readFileSync(path.join(__dirname, '../../prisma/migrations/20261213210000_recurrencia_experimental/migration.sql'), 'utf8'));
      const isolated = new URL(url!);
      isolated.searchParams.set('options', `-csearch_path=${schema}`);
      const make = () => new PrismaClient({ adapter: new PrismaPg({ connectionString: isolated.toString(), max: 2 }, { schema }) });
      a = make(); b = make();
      const [pidA, pidB] = await Promise.all([a.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() pid`, b.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() pid`]);
      expect(pidA[0]!.pid).not.toBe(pidB[0]!.pid);
      const ra = new PrismaTareaRepository(a as unknown as PrismaService);
      const rb = new PrismaTareaRepository(b as unknown as PrismaService);
      const actor = await a.usuario.create({ data: { email: `${schema}@example.invalid`, nombre: 'QA', passwordHash: 'fixture-no-login' } });
      const revoked = await a.usuario.create({ data: { email: `r-${schema}@example.invalid`, nombre: 'QA2', passwordHash: 'fixture-no-login' } });
      const space = await a.espacioDeTrabajo.create({ data: { nombre: schema } });
      await a.membresia.createMany({ data: [actor.id, revoked.id].map(usuarioId => ({ usuarioId, espacioId: space.id })) });
      const project = await a.proyecto.create({ data: { nombre: 'QA', espacioId: space.id } });
      const destination = await a.proyecto.create({ data: { nombre: 'Destino QA', espacioId: space.id } });
      const label = await a.etiqueta.create({ data: { nombre: 'válida', espacioId: space.id } });
      const base = { titulo: 'Mensual', descripcion: 'Conservar', prioridad: 'ALTA' as const, fechaLimite: new Date('2026-01-31T15:30:01.123Z'), responsableId: actor.id, proyectoId: project.id, etiquetasIds: [label.id], recurrenciaFrecuencia: 'MENSUAL' as const, zonaHoraria: 'America/Guayaquil' };
      const original = await ra.crear(base, actor.id);
      expect((await rb.buscarPorId(original.id))!.fechaLimite!.toISOString()).toBe('2026-01-31T15:30:01.123Z');
      const results = await Promise.all([ra.cambiarEstado(original.id, 'HECHA', actor.id), rb.cambiarEstado(original.id, 'HECHA', actor.id)]);
      expect(results[0].proximaTareaId).toBeTruthy();
      expect(results[1].proximaTareaId).toBe(results[0].proximaTareaId);
      expect(await a.tarea.count({ where: { recurrenciaOrigenId: original.id } })).toBe(1);
      expect(await a.eventoFinalizacionTarea.count({ where: { tareaId: original.id } })).toBe(1);
      const nextId = results[0].proximaTareaId!;
      const next = (await rb.buscarPorId(nextId))!;
      expect(next).toMatchObject({ titulo: base.titulo, descripcion: base.descripcion, prioridad: 'ALTA', estado: 'PENDIENTE', responsableId: actor.id, tareaPadreId: null, fechaFinalizacion: null, totalSubtareas: 0 });
      expect(next.etiquetas.map(e => e.id)).toEqual([label.id]);
      expect(next.fechaLimite!.toISOString()).toBe('2026-02-28T15:30:01.123Z');
      expect(next.recurrencia).toMatchObject({ diaAncla: 31, horaAncla: '10:30:01.123', frecuencia: 'MENSUAL' });
      await ra.actualizar(nextId, { titulo: 'Mensual editada', recurrenciaFrecuencia: 'MENSUAL', zonaHoraria: base.zonaHoraria }, actor.id);
      expect((await rb.buscarPorId(nextId))!.recurrencia!.diaAncla).toBe(31);
      await ra.cambiarEstado(original.id, 'PENDIENTE', actor.id);
      await rb.cambiarEstado(original.id, 'HECHA', actor.id);
      expect(await a.tarea.count({ where: { recurrenciaOrigenId: original.id } })).toBe(1);
      expect(await a.eventoFinalizacionTarea.count({ where: { tareaId: original.id } })).toBe(3);
      await ra.actualizar(original.id, { recurrenciaFrecuencia: 'NO_REPETIR' }, actor.id);
      expect((await rb.buscarPorId(nextId))!.recurrencia!.frecuencia).toBe('MENSUAL');
      await ra.actualizar(nextId, { recurrenciaFrecuencia: 'NO_REPETIR' }, actor.id);
      await ra.cambiarEstado(nextId, 'HECHA', actor.id);
      expect(await a.tarea.count({ where: { recurrenciaOrigenId: nextId } })).toBe(0);
      // Borrar próxima no permite recrearla al recompletar original.
      await a.tarea.delete({ where: { id: nextId } });
      await ra.actualizar(original.id, { recurrenciaFrecuencia: 'MENSUAL', zonaHoraria: base.zonaHoraria }, actor.id);
      await ra.cambiarEstado(original.id, 'PENDIENTE', actor.id);
      await ra.cambiarEstado(original.id, 'HECHA', actor.id);
      expect(await a.tarea.count({ where: { recurrenciaOrigenId: original.id } })).toBe(0);
      // Fallo SQL al insertar próxima: estado, finalización, evento y auditoría revierten.
      const failed = await ra.crear({ ...base, titulo: 'rollback' }, actor.id);
      await pg.query(`ALTER TABLE "${schema}".tareas ADD CONSTRAINT qa_fail_next CHECK ("recurrenciaOrigenId" IS DISTINCT FROM '${failed.id}')`);
      const journal = await a.registroDeCambios.count();
      await expect(ra.cambiarEstado(failed.id, 'HECHA', actor.id)).rejects.toThrow();
      expect((await rb.buscarPorId(failed.id))!).toMatchObject({ estado: 'PENDIENTE', fechaFinalizacion: null, proximaTareaId: null });
      expect(await a.eventoFinalizacionTarea.count({ where: { tareaId: failed.id } })).toBe(0);
      expect(await a.registroDeCambios.count()).toBe(journal);
      await pg.query(`ALTER TABLE "${schema}".tareas DROP CONSTRAINT qa_fail_next`);
      // Responsable revocado, etiqueta de otro espacio y padre con hijas.
      const parent = await ra.crear(base, actor.id);
      const foreignSpace = await a.espacioDeTrabajo.create({ data: { nombre: 'otro espacio QA' } });
      const foreignLabel = await a.etiqueta.create({ data: { nombre: 'inválida para origen', espacioId: foreignSpace.id } });
      await a.tareaEtiqueta.create({ data: { tareaId: parent.id, etiquetaId: foreignLabel.id } });
      await a.tarea.update({ where: { id: parent.id }, data: { responsableId: revoked.id } });
      await a.membresia.delete({ where: { usuarioId_espacioId: { usuarioId: revoked.id, espacioId: space.id } } });
      const child = await ra.crearSubtareaAutorizada({ ...base, recurrenciaFrecuencia: undefined, zonaHoraria: undefined, responsableId: null, tareaPadreId: parent.id }, actor.id);
      await expect(ra.actualizar(child.id, { recurrenciaFrecuencia: 'DIARIA', zonaHoraria: 'UTC' }, actor.id)).rejects.toMatchObject({ status: 400 });
      const parentDone = await ra.cambiarEstado(parent.id, 'HECHA', actor.id);
      expect((await rb.buscarPorId(parentDone.proximaTareaId!))!).toMatchObject({ responsableId: null, totalSubtareas: 0 });
      expect((await rb.buscarPorId(parentDone.proximaTareaId!))!.etiquetas.map(e => e.id)).toEqual([label.id]);
      expect((await rb.buscarPorId(child.id))!.estado).toBe('PENDIENTE');
      expect((await a.eventoFinalizacionTarea.findFirstOrThrow({ where: { tareaId: parent.id } })).contable).toBe(false);
      const march = await ra.cambiarEstado(parentDone.proximaTareaId!, 'HECHA', actor.id);
      expect((await rb.buscarPorId(march.proximaTareaId!))!.fechaLimite!.toISOString()).toBe('2026-03-31T15:30:01.123Z');
      await ra.actualizar(march.proximaTareaId!, { fechaLimite: new Date('2026-03-27T15:30:01.123Z') }, actor.id);
      const april = await rb.cambiarEstado(march.proximaTareaId!, 'HECHA', actor.id);
      expect((await rb.buscarPorId(april.proximaTareaId!))!.fechaLimite!.toISOString()).toBe('2026-04-27T15:30:01.123Z');
      await ra.actualizar(april.proximaTareaId!, { recurrenciaFrecuencia: 'NO_REPETIR', fechaLimite: null }, actor.id);
      expect((await rb.buscarPorId(april.proximaTareaId!))!).toMatchObject({ fechaLimite: null, recurrencia: { frecuencia: 'NO_REPETIR' } });
      await expect(ra.crear({ ...base, fechaLimite: null }, actor.id)).rejects.toMatchObject({ status: 400 });
      await expect(ra.actualizar(failed.id, { fechaLimite: null }, actor.id)).rejects.toMatchObject({ status: 400 });
      await expect(ra.actualizar(failed.id, { fechaLimite: new Date('2026-03-01'), fechaLimiteOffsetExplicito: false }, actor.id)).rejects.toMatchObject({ status: 400 });
      await expect(ra.crear({ ...base, zonaHoraria: 'No/Existe' }, actor.id)).rejects.toMatchObject({ status: 400 });
      await a.proyecto.update({ where: { id: project.id }, data: { archivado: true } });
      await expect(rb.cambiarEstado(failed.id, 'HECHA', actor.id)).rejects.toMatchObject({ status: 400 });
      await expect(ra.actualizar(failed.id, { recurrenciaFrecuencia: 'NO_REPETIR' }, actor.id)).rejects.toMatchObject({ status: 400 });
      await expect(ra.crear(base, actor.id)).rejects.toMatchObject({ status: 400 });
      await a.proyecto.update({ where: { id: project.id }, data: { archivado: false } });
      await expect(rb.cambiarEstado(failed.id, 'HECHA', revoked.id)).rejects.toMatchObject({ status: 404 });
      const moving = await ra.crear(base, actor.id);
      await ra.moverConSubtareas(moving.id, destination.id, actor.id);
      const moved = await rb.cambiarEstado(moving.id, 'HECHA', actor.id);
      expect((await ra.buscarPorId(moved.proximaTareaId!))!.proyectoId).toBe(destination.id);
      // UNIQUE real y cascada RF09, sin FK nueva restrictiva.
      await expect(a.tarea.create({ data: { titulo: 'duplicada', proyectoId: project.id, recurrenciaOrigenId: parent.id } })).rejects.toMatchObject({ code: 'P2002' });
      const events = await a.eventoFinalizacionTarea.count();
      await a.proyecto.delete({ where: { id: project.id } });
      await a.proyecto.delete({ where: { id: destination.id } });
      expect(await a.tarea.count()).toBe(0);
      expect(await a.eventoFinalizacionTarea.count()).toBe(events);
    } finally {
      await Promise.all([a?.$disconnect(), b?.$disconnect()]);
      if (created) await pg.query(`DROP SCHEMA "${schema}" CASCADE`); // Sólo esquema aleatorio propio.
      await pg.end();
    }
  }, 60000);
});
