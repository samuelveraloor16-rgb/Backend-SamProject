import { ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaEtiquetaRepository } from './prisma-etiqueta.repository';
import { PrismaService } from '../prisma/prisma.service';

describe('PrismaEtiquetaRepository — unicidad RF12 transaccional', () => {
  const datos = { nombre: 'Release', color: '#245B4A', espacioId: 'esp-qa' };
  const creada = { ...datos, id: 'et-qa', creadoEn: new Date() };
  function fixture(existente: { id: string } | null = null, espacio = true) {
    const orden: string[] = [];
    const tx = {
      $queryRaw: jest.fn().mockImplementation(async () => { orden.push('lock'); return espacio ? [{ id: datos.espacioId }] : []; }),
      etiqueta: {
        findFirst: jest.fn().mockImplementation(async () => { orden.push('check'); return existente; }),
        create: jest.fn().mockImplementation(async () => { orden.push('create'); return creada; }),
      },
    };
    const prisma = { $transaction: jest.fn().mockImplementation(async (fn: (value: typeof tx) => unknown) => fn(tx)) };
    return { repo: new PrismaEtiquetaRepository(prisma as unknown as PrismaService), prisma, tx, orden };
  }

  it('bloquea únicamente el espacio, comprueba case-insensitive y crea en esa transacción', async () => {
    const f = fixture();
    await expect(f.repo.crear(datos)).resolves.toEqual(creada);
    expect(f.prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(f.orden).toEqual(['lock', 'check', 'create']);
    const [sql, espacioId] = f.tx.$queryRaw.mock.calls[0]!;
    expect(sql.join('?')).toContain('WHERE "id" = ? FOR UPDATE');
    expect(espacioId).toBe(datos.espacioId);
    expect(f.tx.etiqueta.findFirst).toHaveBeenCalledWith({
      where: { espacioId: datos.espacioId, nombre: { equals: datos.nombre, mode: 'insensitive' } }, select: { id: true },
    });
    expect(f.tx.etiqueta.create).toHaveBeenCalledWith({ data: datos });
  });

  it('devuelve409 sin insertar si la comprobación bajo lock encuentra un duplicado', async () => {
    const f = fixture({ id: 'otra-etiqueta' });
    await expect(f.repo.crear(datos)).rejects.toBeInstanceOf(ConflictException);
    expect(f.orden).toEqual(['lock', 'check']);
    expect(f.tx.etiqueta.create).not.toHaveBeenCalled();
  });

  it('no inserta si el espacio desapareció después del control del servicio', async () => {
    const f = fixture(null, false);
    await expect(f.repo.crear(datos)).rejects.toBeInstanceOf(NotFoundException);
    expect(f.tx.etiqueta.findFirst).not.toHaveBeenCalled();
    expect(f.tx.etiqueta.create).not.toHaveBeenCalled();
  });
});
