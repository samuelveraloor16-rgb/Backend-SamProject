import { PrismaEspacioRepository } from './prisma-espacio.repository';
import { PrismaService } from '../prisma/prisma.service';
import { parseFechaCalendario, resolverRangoCalendario } from '../../aplicacion/comun/calendario-rango';
import { CrearTareaDto } from '../../aplicacion/dtos/tarea-dtos';
import { validate } from 'class-validator';

describe('UTC focal: emisión/listado y tipos temporales', () => {
  const ahora = new Date('2026-12-11T00:57:45.033Z');
  function setup() {
    const clocks: string[] = [];
    const create = jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'fixture', ...data }));
    const query = jest.fn(async (sql: TemplateStringsArray | { sql: string }) => {
      const text = Array.isArray(sql) ? sql.join('?') : (sql as { sql: string }).sql;
      if (text.includes('clock_timestamp')) { clocks.push(text); return [{ ahora }]; }
      if (text.includes('count(*)')) return [{ total: 0 }];
      if (text.includes('EXISTS')) return [{ existe: false }];
      if (text.includes('FROM "usuarios"') && text.includes('lower(btrim("email"))')) return [{ id: 'b' }];
      if (text.includes('FROM "usuarios"') && text.includes('ANY')) return [{ id: 'a', email: 'a@example.invalid' }, { id: 'b', email: 'b@example.invalid' }];
      if (text.includes('FROM "usuarios"')) return [{ email: 'b@example.invalid' }];
      if (text.includes('FROM "espacios_de_trabajo"')) return [{ id: 'e' }];
      if (text.includes('FROM "membresias"')) return [{ rol: 'ADMINISTRADOR' }];
      if (text.includes('SELECT *')) return [{ id: 'fixture' }];
      return [];
    });
    const tx = { $queryRaw: query, invitacion: { create } };
    const repo = new PrismaEspacioRepository({ $transaction: async (fn: (t: typeof tx) => unknown) => fn(tx) } as unknown as PrismaService);
    return { repo, clocks, create };
  }
  it('emisión usa reloj UTC explícito y suma exactamente siete días, no cinco horas menos', async () => {
    const h = setup();
    await h.repo.crearInvitacion({ espacioId: 'e', invitadoPorId: 'a', email: 'b@example.invalid', rol: 'MIEMBRO', tokenHash: 'fixture', expiraEn: new Date(0) });
    expect(h.clocks).toEqual(["SELECT clock_timestamp() AT TIME ZONE 'UTC' AS ahora"]);
    expect(h.create.mock.calls[0]?.[0].data.expiraEn).toEqual(new Date(ahora.getTime() + 604800000));
  });
  it.each(['RECIBIDAS', 'ENVIADAS'] as const)('listado %s usa corte UTC explícito', async tipo => {
    const h = setup(); await h.repo.listarInvitacionesPendientes('b', tipo, 1, 20);
    expect(h.clocks).toEqual(["SELECT clock_timestamp() AT TIME ZONE 'UTC' AS ahora"]);
  });
  it('instante con offset conserva epoch al serializar JSON con Z', () => {
    const date = new Date('2026-12-10T19:57:45.033-05:00');
    expect(date.getTime()).toBe(ahora.getTime());
    expect(JSON.parse(JSON.stringify({ date })).date).toBe('2026-12-11T00:57:45.033Z');
  });
  it('calendario YYYY-MM-DD conserva día civil y límites UTC, no es hora del dispositivo', () => {
    expect(parseFechaCalendario('2026-12-11')?.toISOString()).toBe('2026-12-11T00:00:00.000Z');
    const r = resolverRangoCalendario('2026-12-11', '2026-12-11');
    expect(r.desdeStr).toBe('2026-12-11'); expect(r.hasta?.toISOString()).toBe('2026-12-11T23:59:59.999Z');
    expect(parseFechaCalendario('2026-02-31')).toBeNull();
  });
  it('documenta compatibilidad DTO existente: fechaLimite acepta date-only y datetime sin zona; no atribuir zona inventada', async () => {
    for (const fechaLimite of ['2026-12-11', '2026-12-11T15:00:00', '2026-12-11T15:00:00Z', '2026-12-11T10:00:00-05:00']) {
      expect(await validate(Object.assign(new CrearTareaDto(), { titulo: 'Fixture', fechaLimite }))).toHaveLength(0);
    }
  });
});
