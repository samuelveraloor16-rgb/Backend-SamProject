/** QA explícita: identidad antes de escribir, fixture nueva y rollback total. */
import { Prisma, PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Client } from 'pg';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { catalogoPlantillas } from '../../src/aplicacion/proyectos/catalogo-plantillas';
import { ProyectosService } from '../../src/aplicacion/proyectos/proyectos.service';
import { PrismaProyectoRepository } from '../../src/infraestructura/repositorios/prisma-proyecto.repository';
import { PrismaEspacioRepository } from '../../src/infraestructura/repositorios/prisma-espacio.repository';
import { PrismaTareaRepository } from '../../src/infraestructura/repositorios/prisma-tarea.repository';
import type { PrismaService } from '../../src/infraestructura/prisma/prisma.service';

const url = process.env.SAM_PLANTILLAS_QA_URL;
const suite = url ? describe : describe.skip;
suite('Plantillas: PostgreSQL QA aislado', () => {
  it('coincide con preview, respeta miembros y revocación y revierte fallos', async () => {
    const u = new URL(url!);
    if (!['127.0.0.1', '[::1]'].includes(u.hostname) || u.port !== '55433' ||
      u.username !== 'qa_sam_isolated' || u.pathname !== '/sam_rfqa_push' || !process.env.SAM_PLANTILLAS_QA_DIR) throw new Error('QA explícita requerida');
    const pg = new Client({ connectionString: url, connectionTimeoutMillis: 2000 });
    try {
      await pg.connect();
      const r = (await pg.query(`SELECT current_user u,current_database() db,current_setting('data_directory') d,inet_server_port() p,system_identifier::text s FROM pg_control_system()`)).rows[0];
      if (r.u !== 'qa_sam_isolated' || r.db !== 'sam_rfqa_push' || r.p !== 55433 || r.s !== '7718055417743005888' || path.resolve(r.d).toLowerCase() !== path.resolve(process.env.SAM_PLANTILLAS_QA_DIR!).toLowerCase()) throw new Error('Identidad QA incorrecta');
    } finally { await pg.end(); }
    const prisma = new PrismaClient({ adapter: new PrismaPg(url!) });
    const rollback = new Error('ROLLBACK_FIXTURE');
    const marker = randomUUID();
    try {
      await expect(prisma.$transaction(async tx => {
        const user = await tx.usuario.create({ data: { email: `${marker}@example.invalid`, nombre: 'QA', passwordHash: 'fixture' } });
        const second = await tx.usuario.create({ data: { email: `b-${marker}@example.invalid`, nombre: 'QA2', passwordHash: 'fixture' } });
        const outsider = await tx.usuario.create({ data: { email: `c-${marker}@example.invalid`, nombre: 'QA3', passwordHash: 'fixture' } });
        const space = await tx.espacioDeTrabajo.create({ data: { nombre: `QA-${marker}` } });
        await tx.membresia.createMany({ data: [{ usuarioId: user.id, espacioId: space.id, rol: 'MIEMBRO' }, { usuarioId: second.id, espacioId: space.id, rol: 'ADMINISTRADOR' }] });
        let failAt = 0;
        // Savepoint reproduce rollback interno; la transacción externa revierte toda la fixture.
        const adapter = new Proxy(tx, { get(target, prop, receiver) {
          if (prop !== '$transaction') return Reflect.get(target, prop, receiver);
          return async (fn: (t: Prisma.TransactionClient) => Promise<unknown>) => {
            await tx.$executeRawUnsafe('SAVEPOINT plantilla_qa');
            let count = 0;
            const wrapped = new Proxy(tx, { get(t, key, rec) {
              if (key !== 'tarea') return Reflect.get(t, key, rec);
              return new Proxy(t.tarea, { get(delegate, method, recv) {
                if (method !== 'create') return Reflect.get(delegate, method, recv);
                return (...args: Parameters<typeof delegate.create>) => {
                  if (failAt && ++count === failAt) throw new Error('fallo inyectado');
                  return delegate.create(...args);
                };
              } });
            } });
            try { const result = await fn(wrapped); await tx.$executeRawUnsafe('RELEASE SAVEPOINT plantilla_qa'); return result; }
            catch (e) { await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT plantilla_qa'); await tx.$executeRawUnsafe('RELEASE SAVEPOINT plantilla_qa'); throw e; }
          };
        } }) as unknown as PrismaService;
        const repo = new PrismaProyectoRepository(adapter);
        const tareasRepo = new PrismaTareaRepository(adapter);
        const service = new ProyectosService(repo, new PrismaEspacioRepository(adapter));
        const catalogo = catalogoPlantillas();
        for (const plantilla of catalogo.plantillas) {
          const p = await service.crear(space.id, user.id, { nombre: `QA-${plantilla.id}`, miembros: [second.id], plantillaId: plantilla.id, plantillaVersion: catalogo.version });
          expect(p.miembros.map(m => m.id).sort()).toEqual([user.id, second.id].sort());
          const tareas = await tx.tarea.findMany({ where: { proyectoId: p.id }, orderBy: { creadoEn: 'asc' } });
          expect(tareas.map(t => t.titulo).sort()).toEqual([...plantilla.tareas].sort());
          expect(tareas.every(t => t.estado === 'PENDIENTE' && t.prioridad === 'MEDIA' && t.responsableId === null && t.fechaLimite === null && t.tareaPadreId === null)).toBe(true);
          expect(await tx.registroDeCambios.count({ where: { proyectoId: p.id, accion: 'CREADO' } })).toBe(tareas.length + 1);
          const editada = await tareasRepo.actualizar(tareas[0]!.id, { titulo: 'Editada en QA' }, user.id);
          expect(editada.titulo).toBe('Editada en QA');
          await tareasRepo.eliminar(tareas[0]!.id, user.id);
          expect(await tx.tarea.findUnique({ where: { id: tareas[0]!.id } })).toBeNull();
        }
        const base = await tx.proyecto.count({ where: { espacioId: space.id } });
        const tareasBase = await tx.tarea.count({ where: { proyecto: { espacioId: space.id } } });
        const auditoriaBase = await tx.registroDeCambios.count({ where: { espacioId: space.id } });
        await expect(service.crear(space.id, user.id, { nombre: 'desfase', plantillaId: 'tesis', plantillaVersion: 'vieja' })).rejects.toMatchObject({ status: 409 });
        await expect(service.crear(space.id, user.id, { nombre: 'ajeno', miembros: [outsider.id], plantillaId: 'tesis', plantillaVersion: catalogo.version })).rejects.toMatchObject({ status: 400 });
        failAt = 2;
        await expect(service.crear(space.id, user.id, { nombre: 'fallo', plantillaId: 'tesis', plantillaVersion: catalogo.version })).rejects.toThrow('fallo inyectado');
        failAt = 0;
        expect(await tx.proyecto.count({ where: { espacioId: space.id } })).toBe(base);
        expect(await tx.tarea.count({ where: { proyecto: { espacioId: space.id } } })).toBe(tareasBase);
        expect(await tx.registroDeCambios.count({ where: { espacioId: space.id } })).toBe(auditoriaBase);
        const zero = await service.crear(space.id, user.id, { nombre: 'desde cero' });
        expect(await tx.tarea.count({ where: { proyectoId: zero.id } })).toBe(0);
        const admin = await service.crear(space.id, second.id, { nombre: 'admin', plantillaId: 'tesis', plantillaVersion: catalogo.version });
        expect(admin.miembros.map(m => m.id)).toContain(second.id);
        await tx.membresia.delete({ where: { usuarioId_espacioId: { usuarioId: user.id, espacioId: space.id } } });
        await expect(service.crear(space.id, user.id, { nombre: 'revocado', plantillaId: 'tesis', plantillaVersion: catalogo.version })).rejects.toMatchObject({ status: 404 });
        await expect(repo.crear({ nombre: 'revocado', espacioId: space.id, miembrosIds: [user.id], titulosIniciales: ['fixture'] }, user.id)).rejects.toMatchObject({ status: 404 });
        throw rollback;
      }, { timeout: 30000 })).rejects.toBe(rollback);
      expect(await prisma.usuario.count({ where: { email: `${marker}@example.invalid` } })).toBe(0);
    } finally { await prisma.$disconnect(); }
  }, 45000);
});
