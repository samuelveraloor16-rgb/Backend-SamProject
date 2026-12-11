import { PrismaTareaRepository } from './prisma-tarea.repository';
import type { PrismaService } from '../prisma/prisma.service';

describe('Filtros de tareas RF-16', () => {
  it.each(['PENDIENTE', 'EN_CURSO', 'HECHA'] as const)(
    'combina el estado %s con vencidas sin sobrescribirlo',
    async (estado) => {
      const findMany = jest.fn().mockResolvedValue([]);
      const repo = new PrismaTareaRepository({ tarea: { findMany } } as unknown as PrismaService);
      await repo.listar('proyecto', { estado, vencidas: true, prioridad: 'ALTA', q: 'texto', orden: 'creadoEn' });
      expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({
          proyectoId: 'proyecto', estado, prioridad: 'ALTA',
          fechaLimite: { lt: expect.any(Date) },
          AND: [{ estado: { not: 'HECHA' } }],
          OR: [
            { titulo: { contains: 'texto', mode: 'insensitive' } },
            { descripcion: { contains: 'texto', mode: 'insensitive' } },
          ],
        }),
      }));
    },
  );
});
