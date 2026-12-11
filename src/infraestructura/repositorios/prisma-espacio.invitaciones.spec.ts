import { Prisma } from '@prisma/client';
import type { InvitacionEntity, MembresiaEntity, ResolucionInvitacion, SelectorInvitacion } from '../../dominio/puertos/espacio.repository';
import { PrismaService } from '../prisma/prisma.service';
import { PrismaEspacioRepository } from './prisma-espacio.repository';

const ahora = new Date('2026-12-03T12:00:00Z');

/** Serializador JS para probar decisiones/relecturas del adaptador, NO locks PostgreSQL. */
function harness() {
  let i: InvitacionEntity = { id: 'i1', tokenHash: 'hash', email: 'invitado@example.com', rol: 'MIEMBRO', espacioId: 'e1', invitadoPorId: null, expiraEn: new Date('2026-12-04'), aceptadaEn: null, resultado: 'PENDIENTE', resueltoPorUsuarioId: null, resueltaEn: null, creadoEn: ahora };
  let miembro: MembresiaEntity | null = null;
  const usuario = { id: 'u1', email: ' INVITADO@example.com ' };
  const duplicados = { miembroDelCorreo: false, consumoAnterior: false };
  const consultas: string[] = [];
  const query = jest.fn(async (sql: TemplateStringsArray, ...values: unknown[]): Promise<unknown> => {
    const text = sql.join('?');
    consultas.push(text);
    if (text.includes('AS "miembroDelCorreo"')) return [duplicados];
    if (text.includes('FROM "usuarios"')) return [usuario];
    if (text.includes('SELECT "espacioId"')) {
      const selector = values[0];
      if (typeof selector !== 'object' || selector === null || !('values' in selector) || !Array.isArray(selector.values)) throw new Error('Selector no parametrizado');
      return selector.values[0] === 'inexistente' ? [] : [{ espacioId: i.espacioId }];
    }
    if (text.includes('FROM "espacios_de_trabajo"')) return [{ id: 'e1', nombre: 'Equipo' }];
    if (text.includes('FROM "invitaciones"')) return [i];
    if (text.includes('clock_timestamp')) return [{ ahora }];
    throw new Error('Consulta inesperada');
  });
  const execute = jest.fn(async (_sql: TemplateStringsArray, ...values: unknown[]) => {
    const resultado = values[0];
    if (resultado !== 'ACEPTADA' && resultado !== 'RECHAZADA') throw new Error('Resolución inesperada');
    i = { ...i, resultado, resueltoPorUsuarioId: usuario.id, resueltaEn: ahora, aceptadaEn: resultado === 'ACEPTADA' ? ahora : null };
    return 1;
  });
  const create = jest.fn(async ({ data }: { data: { usuarioId: string; espacioId: string; rol: 'MIEMBRO' | 'ADMINISTRADOR' } }) => {
    miembro = { ...data, id: 'm1', creadoEn: ahora };
    return miembro;
  });
  const tx = { $queryRaw: query, $executeRaw: execute, membresia: { findUnique: jest.fn(async () => miembro), create } };
  let cola = Promise.resolve();
  const transaction = jest.fn((callback: (client: typeof tx) => Promise<unknown>) => {
    const next = cola.then(async () => {
      const anterior = i;
      try { return await callback(tx); } catch (error) { i = anterior; throw error; }
    });
    cola = next.then(() => undefined, () => undefined);
    return next;
  });
  const repo = new PrismaEspacioRepository({ $transaction: transaction } as unknown as PrismaService);
  const resolver = (resolucion: ResolucionInvitacion = 'ACEPTADA', selector: SelectorInvitacion = { id: 'i1' }, usuarioId = 'u1') => {
    // Emula lectura del usuario por ID de sesión, nunca un email proporcionado a la operación.
    return repo.resolverInvitacion({ selector, usuarioId, resolucion });
  };
  return { resolver, query, execute, create, transaction, consultas, usuario, duplicados,
    get invitacion() { return i; }, set invitacion(value: InvitacionEntity) { i = value; },
    get miembro() { return miembro; }, set miembro(value: MembresiaEntity | null) { miembro = value; } };
}

describe('adaptador invitaciones (solo mocks, sin concurrencia real BD)', () => {
  it.each<SelectorInvitacion>([{ id: 'i1' }, { tokenHash: 'hash' }])('ID/token comparte TX, locks y CAS: %j', async (selector) => {
    const h = harness();
    await expect(h.resolver('ACEPTADA', selector)).resolves.toMatchObject({ resultado: 'ACEPTADA', membresia: { rol: 'MIEMBRO' } });
    expect(h.transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: 'ReadCommitted' });
    expect(h.consultas[0]).toMatch(/usuarios.*FOR UPDATE/s);
    expect(h.consultas[2]).toMatch(/espacios_de_trabajo.*FOR UPDATE/s);
    expect(h.consultas[3]).toMatch(/invitaciones.*FOR UPDATE/s);
    expect(h.consultas[4]).toContain("clock_timestamp() AT TIME ZONE 'UTC'");
    expect(h.execute.mock.calls[0]?.[0].join('?')).toMatch(/"resultado" = 'PENDIENTE'.*"aceptadaEn" IS NULL.*"expiraEn" > /s);
    expect(h.create).toHaveBeenCalledWith({ data: { usuarioId: 'u1', espacioId: 'e1', rol: 'MIEMBRO' } });
  });
  it('token inexistente, vencida, legacy y correo ajeno no escriben', async () => {
    const h = harness();
    await expect(h.resolver('ACEPTADA', { tokenHash: 'inexistente' })).resolves.toEqual({ error: 'INVALIDA' });
    h.invitacion = { ...h.invitacion, expiraEn: ahora };
    await expect(h.resolver()).resolves.toEqual({ error: 'INVALIDA' });
    h.invitacion = { ...h.invitacion, aceptadaEn: ahora };
    await expect(h.resolver()).resolves.toEqual({ error: 'INVALIDA' });
    h.invitacion = { ...h.invitacion, aceptadaEn: null, expiraEn: new Date('2026-12-04') };
    h.usuario.email = 'ajeno@example.com';
    await expect(h.resolver('RECHAZADA')).resolves.toEqual({ error: 'OTRO_CORREO' });
    expect(h.execute).not.toHaveBeenCalled();
    expect(h.create).not.toHaveBeenCalled();
  });
  it('rechazo es persistido/idempotente y jamás crea membresía', async () => {
    const h = harness();
    await expect(h.resolver('RECHAZADA')).resolves.toMatchObject({ resultado: 'RECHAZADA', membresia: null });
    await expect(h.resolver('RECHAZADA')).resolves.toMatchObject({ resultado: 'RECHAZADA' });
    await expect(h.resolver()).resolves.toEqual({ error: 'CONFLICTO' });
    expect(h.execute).toHaveBeenCalledTimes(1);
    expect(h.invitacion.aceptadaEn).toBeNull();
    expect(h.create).not.toHaveBeenCalled();
  });
  it('reintento devuelve rol actual, tras desmembresía no recrea y cambio email deniega', async () => {
    const h = harness();
    h.invitacion = { ...h.invitacion, rol: 'ADMINISTRADOR' };
    await h.resolver();
    h.miembro = { ...h.miembro!, rol: 'MIEMBRO' };
    await expect(h.resolver()).resolves.toMatchObject({ membresia: { rol: 'MIEMBRO' } });
    h.miembro = null;
    await expect(h.resolver()).resolves.toEqual({ error: 'CONFLICTO' });
    h.usuario.email = 'nuevo@example.com';
    await expect(h.resolver()).resolves.toEqual({ error: 'OTRO_CORREO' });
    expect(h.create).toHaveBeenCalledTimes(1);
  });
  it('solicitudes simultáneas serializadas por MOCK: mismo actor/resolución repite una vez', async () => {
    const h = harness();
    const resultados = await Promise.all([h.resolver(), h.resolver()]);
    expect(resultados.every((r) => !('error' in r))).toBe(true);
    expect(h.execute).toHaveBeenCalledTimes(1);
    expect(h.create).toHaveBeenCalledTimes(1);
  });
  it('solicitudes contrapuestas serializadas por MOCK: solo una resolución tiene éxito', async () => {
    const h = harness();
    const resultados = await Promise.all([h.resolver(), h.resolver('RECHAZADA')]);
    expect(resultados[1]).toEqual({ error: 'CONFLICTO' });
    h.usuario.id = 'otro-actor';
    await expect(h.resolver()).resolves.toEqual({ error: 'CONFLICTO' });
  });
  it('duplicada pendiente con rol superior no promueve ni consume ni da falso éxito', async () => {
    const h = harness();
    await h.resolver();
    h.invitacion = { ...h.invitacion, id: 'i2', rol: 'ADMINISTRADOR', resultado: 'PENDIENTE', aceptadaEn: null, resueltoPorUsuarioId: null, resueltaEn: null };
    await expect(h.resolver('ACEPTADA', { id: 'i2' })).resolves.toEqual({ error: 'YA_MIEMBRO' });
    expect(h.miembro?.rol).toBe('MIEMBRO');
    expect(h.invitacion.resultado).toBe('PENDIENTE');
    expect(h.execute).toHaveBeenCalledTimes(1);
  });
  it('CAS perdido no crea membresía', async () => {
    const h = harness();
    h.execute.mockResolvedValueOnce(0);
    await expect(h.resolver()).resolves.toEqual({ error: 'CONFLICTO' });
    expect(h.create).not.toHaveBeenCalled();
  });
  it('duplicado con correo normalizado de otro usuario legacy no obtiene rol superior', async () => {
    const h = harness();
    h.duplicados.miembroDelCorreo = true;
    h.invitacion = { ...h.invitacion, rol: 'ADMINISTRADOR' };
    await expect(h.resolver()).resolves.toEqual({ error: 'YA_MIEMBRO' });
    expect(h.execute).not.toHaveBeenCalled();
    expect(h.create).not.toHaveBeenCalled();
  });
  it('duplicado emitido antes de aceptación acreditada/legacy no acredita reingreso tras desmembresía', async () => {
    const h = harness();
    h.duplicados.consumoAnterior = true;
    await expect(h.resolver()).resolves.toEqual({ error: 'CONFLICTO' });
    expect(h.execute).not.toHaveBeenCalled();
    expect(h.create).not.toHaveBeenCalled();
  });
  it('unique conflict externo revierte TX (emulado) y devuelve 409 de dominio', async () => {
    const h = harness();
    h.create.mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError('conflict', { code: 'P2002', clientVersion: 'test' }));
    await expect(h.resolver()).resolves.toEqual({ error: 'YA_MIEMBRO' });
    expect(h.invitacion.resultado).toBe('PENDIENTE');
  });
});
