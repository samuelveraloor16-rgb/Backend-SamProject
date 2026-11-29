import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

describe('installed PrismaPg command path (stub transport, no PostgreSQL)', () => {
  it('returns rowCount for void whereas queryRaw rejects the same transport response', async () => {
    const pool = new Pool();
    // Stub only the pg transport. Real installed adapter performs its own conversion.
    const transport = jest.spyOn(pool, 'query').mockResolvedValue({
      fields: [{ name: 'pg_advisory_xact_lock', dataTypeID: 2278 }],
      rows: [['']], rowCount: 1, command: 'SELECT',
    } as never);
    const adapter = await new PrismaPg(pool).connect();
    const args = ['["actor","POST_ADJUNTO","hmac"]'];
    const query = {
      sql: 'SELECT pg_advisory_xact_lock(hashtextextended($1, 151614))', args,
      argTypes: [{ scalarType: 'string' as const, arity: 'scalar' as const, dbType: 'TEXT' }],
    };
    try {
      await expect(adapter.executeRaw(query)).resolves.toBe(1);
      await expect(adapter.queryRaw(query)).rejects.toMatchObject({
        cause: { kind: 'UnsupportedNativeDataType' },
      });
      expect(transport).toHaveBeenCalledTimes(2);
      for (const [config] of transport.mock.calls) {
        expect(config).toMatchObject({ text: query.sql, values: args, rowMode: 'array' });
      }
    } finally {
      await adapter.dispose();
      transport.mockRestore();
      await pool.end();
    }
  });
});
