import { Prisma } from '@prisma/client';
import { appendHistorial } from './prisma-historial-append';

describe('append general: transporte void y fence transaccional offline', () => {
  it('usa el TransactionClient recibido: shared151613 antes del INSERT con reloj BD', async () => {
    const trace: string[] = [];
    const query = jest.fn(async () => { throw new Error('UnsupportedNativeDataType: void'); });
    let release!: () => void;
    const acquired = new Promise<void>(resolve => { release = resolve; });
    const execute = jest.fn(async (sql: TemplateStringsArray) => {
      const text = sql.join('?');
      trace.push(text);
      if (text === 'SELECT pg_advisory_xact_lock_shared(151613)') await acquired;
      return 1;
    });
    const tx = { $queryRaw: query, $executeRaw: execute } as unknown as Prisma.TransactionClient;
    const pending = appendHistorial(tx, { entidad: 'TAREA', entidadId: 't', espacioId: 'e', proyectoId: 'p', tareaId: 't', usuarioId: 'u' }, 'ELIMINADO');
    // Observe rejection immediately too, so the original queryRaw implementation fails cleanly.
    const result = pending.then(() => undefined, error => error as unknown);
    const beforeRelease = [...trace];
    release();
    expect(await result).toBeUndefined();
    expect(beforeRelease).toEqual(['SELECT pg_advisory_xact_lock_shared(151613)']);
    expect(query).not.toHaveBeenCalled();
    expect(execute).toHaveBeenCalledTimes(2);
    expect(trace[1]).toContain('INSERT INTO "registro_de_cambios"');
    expect(trace[1]).toContain("date_trunc('milliseconds', clock_timestamp() AT TIME ZONE 'UTC')");
  });
});
