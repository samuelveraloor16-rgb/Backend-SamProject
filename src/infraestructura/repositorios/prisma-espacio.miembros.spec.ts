import { PrismaEspacioRepository } from './prisma-espacio.repository';
import { PrismaService } from '../prisma/prisma.service';
import type { GestionMembresia } from '../../dominio/puertos/espacio.repository';

function setup(roles: Record<string, string> = { a: 'ADMINISTRADOR', b: 'MIEMBRO' }, personal = false) {
  const consultas: string[] = [];
  const miembros = Object.entries(roles).map(([usuarioId, rol]) => ({ id: 'm-' + usuarioId, espacioId: 'e', usuarioId, rol, creadoEn: new Date(0) }));
  const update = jest.fn(async ({ data }: { data: { rol: string } }) => ({ ...miembros[1], ...data }));
  const remove = jest.fn();
  const tx = {
    $queryRaw: jest.fn(async (sql: TemplateStringsArray) => {
      const text = sql.join('?'); consultas.push(text);
      if (text.includes('FROM "espacios_de_trabajo"')) return [{ id: 'e', esPersonal: personal }];
      if (text.includes('AS "totalAdministradores"')) return [{ autorizado: 'a' in roles, total: miembros.length, totalAdministradores: miembros.filter(m => m.rol === 'ADMINISTRADOR').length, datos: miembros.length ? [{ usuarioId: 'a', nombre: 'Sintético', email: 'a@example.invalid', rol: roles.a }] : [] }];
      if (text.includes('JOIN "usuarios"')) return [{ usuarioId: 'a', nombre: 'Sintético', email: 'a@example.invalid', rol: 'ADMINISTRADOR' }];
      if (text.includes('FROM "membresias"')) return miembros;
      return [{ id: 'a' }, { id: 'b' }];
    }),
    membresia: { update, delete: remove, findUnique: jest.fn(async () => miembros[0] ?? null), count: jest.fn(async () => miembros.length) },
  };
  const transaction = jest.fn(async (fn: (client: typeof tx) => unknown) => fn(tx));
  const repo = new PrismaEspacioRepository({ $transaction: transaction } as unknown as PrismaService);
  const gestionar = (datos: Partial<GestionMembresia> = {}) => repo.gestionarMembresia({ espacioId: 'e', actorId: 'a', objetivoId: 'b', accion: 'ROL', rol: 'ADMINISTRADOR', ...datos } as GestionMembresia);
  return { repo, gestionar, consultas, update, remove, transaction, tx };
}
describe('RF07 adaptador: autorización y último administrador en una TX (mocks)', () => {
  it('promueve bajo locks usuarios→espacio→membresías y ReadCommitted', async () => {
    const h = setup(); await h.gestionar();
    expect(h.consultas[0]).toMatch(/usuarios.*ORDER BY.*FOR UPDATE/);
    expect(h.consultas[1]).toMatch(/espacios_de_trabajo.*FOR UPDATE/);
    expect(h.consultas[2]).toMatch(/membresias.*ORDER BY.*FOR UPDATE/);
    expect(h.update).toHaveBeenCalledWith({ where: { id: 'm-b' }, data: { rol: 'ADMINISTRADOR' } });
    expect(h.transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: 'ReadCommitted' });
  });
  it.each(['ROL', 'QUITAR', 'SALIR'] as const)('%s último admin409 incluso solo', async accion => {
    const h = setup({ a: 'ADMINISTRADOR' });
    await expect(h.gestionar({ objetivoId: 'a', accion, rol: 'MIEMBRO' })).rejects.toMatchObject({ status: 409 });
    expect(h.update).not.toHaveBeenCalled(); expect(h.remove).not.toHaveBeenCalled();
  });
  it('autodegradación409 con otros miembros pero sin otro ADMINISTRADOR', async () => {
    const h = setup({ a: 'ADMINISTRADOR', b: 'MIEMBRO', c: 'MIEMBRO' });
    await expect(h.gestionar({ objetivoId: 'a', accion: 'ROL', rol: 'MIEMBRO' })).rejects.toMatchObject({
      status: 409, message: 'Debe quedar al menos un administrador en el espacio. Transfiere el rol antes.',
    });
    expect(h.update).not.toHaveBeenCalled(); expect(h.remove).not.toHaveBeenCalled();
  });
  it('autodegradación permitida con otro ADMINISTRADOR: actualiza al actor, no al otro', async () => {
    const h = setup({ a: 'ADMINISTRADOR', b: 'ADMINISTRADOR' });
    h.update.mockResolvedValue({ id: 'm-a', usuarioId: 'a', espacioId: 'e', rol: 'MIEMBRO', creadoEn: new Date(0) });
    await expect(h.gestionar({ objetivoId: 'a', accion: 'ROL', rol: 'MIEMBRO' })).resolves.toMatchObject({ usuarioId: 'a', rol: 'MIEMBRO' });
    expect(h.update).toHaveBeenCalledWith({ where: { id: 'm-a' }, data: { rol: 'MIEMBRO' } });
    expect(h.remove).not.toHaveBeenCalled();
  });
  it('quitar OTRO administrador409 exige degradarlo primero incluso con dos admins', async () => {
    const h = setup({ a: 'ADMINISTRADOR', b: 'ADMINISTRADOR' });
    await expect(h.gestionar({ accion: 'QUITAR', objetivoId: 'b' })).rejects.toMatchObject({ status: 409, message: 'Primero cambia su rol a miembro' });
    expect(h.remove).not.toHaveBeenCalled(); expect(h.update).not.toHaveBeenCalled();
  });
  it('quitar OTRO miembro permitido y degradar OTRO administrador permitido', async () => {
    const h = setup(); await h.gestionar({ accion: 'QUITAR', objetivoId: 'b' }); expect(h.remove).toHaveBeenCalledWith({ where: { id: 'm-b' } });
    const admins = setup({ a: 'ADMINISTRADOR', b: 'ADMINISTRADOR' });
    await admins.gestionar({ accion: 'ROL', objetivoId: 'b', rol: 'MIEMBRO' });
    expect(admins.update).toHaveBeenCalledWith({ where: { id: 'm-b' }, data: { rol: 'MIEMBRO' } });
  });
  it.each(['ROL', 'QUITAR'] as const)('%s miembro403 antes de revelar objetivo', async accion => {
    const h = setup({ a: 'MIEMBRO' });
    await expect(h.gestionar({ accion, objetivoId: 'externo' })).rejects.toMatchObject({ status: 403 });
  });
  it('actor ajeno404 y objetivo ajeno404 para admin', async () => {
    await expect(setup({ b: 'ADMINISTRADOR' }).gestionar()).rejects.toMatchObject({ status: 404 });
    await expect(setup().gestionar({ objetivoId: 'externo' })).rejects.toMatchObject({ status: 404 });
  });
  describe.each([false, true])('misma política quitar/salir personal=%s', personal => {
    it('admin quita otro miembro; miembro sale voluntariamente', async () => {
      const h = setup(undefined, personal);
      await h.gestionar({ accion: 'QUITAR' });
      expect(h.remove).toHaveBeenCalledWith({ where: { id: 'm-b' } });
      const member = setup({ a: 'MIEMBRO', b: 'ADMINISTRADOR' }, personal);
      await member.gestionar({ accion: 'SALIR', objetivoId: 'a' });
      expect(member.remove).toHaveBeenCalledWith({ where: { id: 'm-a' } });
    });
    it('admin puede salir con otro admin sin propietario ni antigüedad', async () => {
      const h = setup({ a: 'ADMINISTRADOR', b: 'ADMINISTRADOR' }, personal);
      await h.gestionar({ accion: 'SALIR', objetivoId: 'a' });
      expect(h.remove).toHaveBeenCalledWith({ where: { id: 'm-a' } });
    });
    it.each(['ROL', 'QUITAR', 'SALIR'] as const)('último admin %s409', async accion => {
      const h = setup({ a: 'ADMINISTRADOR' }, personal);
      await expect(h.gestionar({ accion, objetivoId: 'a', rol: 'MIEMBRO' })).rejects.toMatchObject({ status: 409 });
      expect(h.remove).not.toHaveBeenCalled(); expect(h.update).not.toHaveBeenCalled();
    });
    it('otro ADMIN409 requiere degradación; otro MIEMBRO eliminable', async () => {
      const h = setup({ a: 'ADMINISTRADOR', b: 'ADMINISTRADOR' }, personal);
      await expect(h.gestionar({ accion: 'QUITAR' })).rejects.toMatchObject({ status: 409, message: 'Primero cambia su rol a miembro' });
      expect(h.remove).not.toHaveBeenCalled();
      await h.gestionar({ accion: 'ROL', rol: 'MIEMBRO' });
      expect(h.update).toHaveBeenCalledWith({ where: { id: 'm-b' }, data: { rol: 'MIEMBRO' } });
    });
    it.each(['ROL', 'QUITAR'] as const)('miembro %s403 antes de revelar objetivo', async accion => {
      const h = setup({ a: 'MIEMBRO', b: 'ADMINISTRADOR' }, personal);
      await expect(h.gestionar({ accion })).rejects.toMatchObject({ status: 403 });
      expect(h.remove).not.toHaveBeenCalled(); expect(h.update).not.toHaveBeenCalled();
    });
  });
  it('mismo rol es no-op; miembro puede salir solo como sí mismo', async () => {
    const h = setup(); await h.gestionar({ objetivoId: 'a' }); expect(h.update).not.toHaveBeenCalled();
    await expect(h.gestionar({ accion: 'SALIR' })).rejects.toMatchObject({ status: 403 });
    const member = setup({ a: 'MIEMBRO', b: 'ADMINISTRADOR' });
    await member.gestionar({ accion: 'SALIR', objetivoId: 'a' }); expect(member.remove).toHaveBeenCalledWith({ where: { id: 'm-a' } });
  });
  it('directorio proyecta solo cuatro campos y usa lock compatible con mutación', async () => {
    const h = setup(); const r = await h.repo.listarMiembros('e', 'a', 1, 20);
    expect(h.consultas[1]).toContain('FOR SHARE');
    expect(Object.keys(r.datos[0]!).sort()).toEqual(['usuarioId', 'nombre', 'email', 'rol'].sort());
    expect(r.totalAdministradores).toBe(1);
  });
  it('directorio ajeno404 con proyección acotada por autorización', async () => {
    const h = setup({}); await expect(h.repo.listarMiembros('e', 'a', 1, 20)).rejects.toMatchObject({ status: 404 });
    expect(h.consultas[2]).toContain('AND EXISTS (SELECT 1 FROM autorizacion)');
  });
  it.each(['ADMINISTRADOR', 'MIEMBRO'])('directorio %s recibe totalAdministradores sin derivarlo de la página', async rol => {
    const h = setup({ a: rol, b: 'ADMINISTRADOR', c: 'ADMINISTRADOR' });
    const r = await h.repo.listarMiembros('e', 'a', 1, 1);
    expect(r.datos).toHaveLength(1); expect(r.totalAdministradores).toBe(rol === 'ADMINISTRADOR' ? 3 : 2);
    expect(h.consultas[2]).toMatch(/WITH autorizacion AS MATERIALIZED/);
    expect(h.consultas[2]).toMatch(/count\(\*\) FILTER.*ADMINISTRADOR/);
    expect(h.consultas[2]).toContain('LIMIT ? OFFSET ?');
  });
  it('directorio página vacía mantiene conteos autorizados', async () => {
    const h = setup({ a: 'ADMINISTRADOR', b: 'ADMINISTRADOR' });
    h.tx.$queryRaw.mockResolvedValueOnce([{ id: 'a' }]).mockResolvedValueOnce([{ id: 'e', esPersonal: false }]).mockResolvedValueOnce([{ autorizado: true, datos: [], total: 2, totalAdministradores: 2 }]);
    expect(await h.repo.listarMiembros('e', 'a', 3, 1)).toEqual({ datos: [], total: 2, totalAdministradores: 2 });
  });
});
