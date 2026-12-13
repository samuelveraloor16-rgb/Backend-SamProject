import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PrismaMiDia } from './prisma-mi-dia';
import { consultaMiDia } from './mi-dia.sql';

describe('Mi día: adaptador de lectura parametrizada', () => {
  const q = { zona: 'UTC', grupo: 'PROXIMAS' as const, page: 1, pageSize: 20 };
  it('parametriza actor/zona/grupo/offset, sin interpolar SQL', () => {
    const sql = consultaMiDia("actor'--", q);
    expect(sql.sql).not.toContain("actor'--");
    expect(sql.values).toContain("actor'--");
    expect(sql.values).toContain('UTC');
    expect(sql.values).toContain('PROXIMAS');
    expect(sql.sql).toContain('EXISTS (SELECT 1 FROM membresias');
    expect(sql.sql).toContain('padre."proyectoId" = p.id');
    expect(sql.sql).toContain('NULLS LAST, id ASC');
    expect(sql.sql).not.toMatch(/INSERT|UPDATE|DELETE|24 hours/i);
  });
  it('zona BD no disponible aborta antes de consultar tareas', async () => {
    const raw = jest.fn().mockResolvedValue([]);
    const tx = { $executeRaw: jest.fn(), $queryRaw: raw };
    const prisma = { $transaction: jest.fn(fn => fn(tx)) };
    await expect(new PrismaMiDia(prisma as unknown as PrismaService).leer('yo', q)).rejects.toThrow(BadRequestException);
    expect(raw).toHaveBeenCalledTimes(1);
  });
  it('count/page/reloj y autorización pertenecen a una transacción read-only', async () => {
    const d = new Date('2026-12-13T00:00:00Z');
    const raw = jest.fn().mockResolvedValueOnce([{ name: 'UTC' }]).mockResolvedValueOnce([
      { corte: d, hoy: d, manana: new Date('2026-12-14Z'), total: '21', items: [] },
    ]);
    const tx = { $executeRaw: jest.fn(), $queryRaw: raw };
    const prisma = { $transaction: jest.fn(fn => fn(tx)) };
    const r = await new PrismaMiDia(prisma as unknown as PrismaService).leer('yo', { ...q, page: 3 });
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: 'RepeatableRead' });
    expect(tx.$executeRaw.mock.calls[0][0][0]).toBe('SET TRANSACTION READ ONLY');
    expect(raw).toHaveBeenCalledTimes(2);
    expect(r.meta).toEqual({ page: 3, pageSize: 20, total: 21, totalPaginas: 2, sinFechaEnProximas: true });
    expect(r.items).toEqual([]);
    expect(r.corte).toBe(d.toISOString());
  });
});
