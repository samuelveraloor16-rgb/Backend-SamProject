import { PrismaService } from '../prisma/prisma.service';
import { prismaControlado17A } from './prisma-controlado-17a';
import { diferido17A } from '../../../test/helpers/proveedor-falso-17a';

describe('17A barrera local de consultas tardías, sin cancelación SQL', () => {
  test('consulta ya iniciada puede acabar, pero no hay siguiente consulta ni escritura', async () => {
    let vivo = true; const pendiente = diferido17A<unknown[]>();
    const leer = jest.fn(() => pendiente.promesa); const siguiente = jest.fn();
    const raw = { tarea: { findMany: leer, count: siguiente } };
    const db = prismaControlado17A(raw as unknown as PrismaService, { comprobar: () => { if (!vivo) throw new Error('terminada'); } });
    const operacion = async () => { await db.tarea.findMany(); return db.tarea.count(); };
    const tarea = operacion(); vivo = false; pendiente.resolver([]);
    await expect(tarea).rejects.toThrow(); expect(leer).toHaveBeenCalledTimes(1); expect(siguiente).not.toHaveBeenCalled();
    expect(Object.keys(raw)).toEqual(['tarea']);
  });
  test('no modifica cliente global y preserva this de métodos', async () => {
    const delegate = { id: 'original', findMany: jest.fn(function (this: { id: string }) { expect(this.id).toBe('original'); return []; }) };
    const raw = { tarea: delegate }; const db = prismaControlado17A(raw as unknown as PrismaService, { comprobar: () => {} });
    expect(db).not.toBe(raw); await db.tarea.findMany(); expect(raw.tarea).toBe(delegate);
  });
  test('callback de tx permanece real y no inicia otra sentencia después de expirar', async () => {
    let vivo = true; const despues = jest.fn();
    const tx = { tarea: { findMany: jest.fn(async () => { vivo = false; return []; }), count: despues } };
    const transaccion = jest.fn(async (callback: (x: unknown) => Promise<unknown>) => callback(tx));
    const db = prismaControlado17A({ $transaction: transaccion } as unknown as PrismaService,
      { comprobar: () => { if (!vivo) throw new Error('terminada'); } });
    await expect(db.$transaction(async t => { await t.tarea.findMany(); return t.tarea.count(); })).rejects.toThrow();
    expect(transaccion).toHaveBeenCalledTimes(1); expect(despues).not.toHaveBeenCalled();
  });
});
