import { Prisma } from '@prisma/client';
import { JwtService } from '@nestjs/jwt';
import { CargaPersonaService } from '../../aplicacion/metricas/carga-persona.service';
import { CargaPorPersonaAsistente } from '../../aplicacion/asistente/carga-por-persona';
import type { TareaCarga } from '../../dominio/puertos/carga-persona.repository';
import type { UsuarioEntity } from '../../dominio/puertos/usuario.repository';
import { inicioDelDia } from '../../dominio/metricas/progreso';
import { JwtIdentidadAsistente } from '../seguridad/jwt-identidad-asistente';
import { PrismaService } from '../prisma/prisma.service';
import { PrismaAccesoResumenProyecto } from './prisma-acceso-resumen-proyecto';
import { PrismaCargaPersonaRepository } from './prisma-carga-persona.repository';

type Fila = Omit<TareaCarga, 'tareaPadre' | 'subtareas'>;
const fila = (id: string, extra: Partial<Fila> = {}): Fila => ({ id, proyectoId: 'p', tareaPadreId: null,
  responsableId: null, estado: 'PENDIENTE', fechaLimite: null, ...extra });

describe('16E Prisma/composición con dobles; NO PostgreSQL real', () => {
  let corte: Date; let filas: Fila[]; let proyectoMiembros: string[]; let vigentes: string[];
  let estado: { espacioId: string; existe: boolean; activo: boolean; version: number; token: boolean; usuario: boolean };
  let antesSnapshot: () => void; let despuesSnapshot: () => Promise<void>;
  let txProyecto: jest.Mock; let txTareas: jest.Mock; let txCount: jest.Mock; let txVinculos: jest.Mock;
  let txMiembros: jest.Mock; let txCountMiembros: jest.Mock; let txCountVinculos: jest.Mock; let reloj: jest.Mock;
  let rootProyecto: jest.Mock; let rootTareas: jest.Mock; let rootMiembros: jest.Mock; let rootVinculos: jest.Mock;
  let transaction: jest.Mock; let db: PrismaService; let repo: PrismaCargaPersonaRepository; let tool: CargaPorPersonaAsistente;
  beforeEach(() => {
    corte = new Date('2026-11-30T15:00:00Z'); const ayer = new Date(+inicioDelDia(corte) - 1);
    filas = [fila('padre', { responsableId: 'soloPadre', fechaLimite: ayer }),
      fila('hija', { tareaPadreId: 'padre', fechaLimite: ayer }),
      fila('a', { responsableId: 'ana', estado: 'EN_CURSO', fechaLimite: ayer }),
      fila('hecha', { responsableId: 'soloHecha', estado: 'HECHA' }),
      fila('ex', { responsableId: 'privado-ex', fechaLimite: ayer }), fila('sin')];
    proyectoMiembros = ['ana', 'cero', 'privado-ex'];
    vigentes = ['actor', 'ana', 'cero', 'soloHecha', 'soloPadre', 'sinVinculo'];
    estado = { espacioId: 'e', existe: true, activo: true, version: 0, token: true, usuario: true };
    antesSnapshot = () => {}; despuesSnapshot = async () => {};
    let snapFilas: Fila[] = []; let snapVinculos: string[] = []; let snapVigentes: string[] = []; let snapEstado = { ...estado };
    const referencia = (f: Fila) => ({ id: f.id, proyectoId: f.proyectoId, tareaPadreId: f.tareaPadreId });
    const seleccionar = (fs: Fila[], id: string) => fs.filter(t => t.proyectoId === id).map(t => ({ ...t,
      tareaPadre: t.tareaPadreId === null ? null : (() => { const p = fs.find(p => p.id === t.tareaPadreId); return p ? referencia(p) : null; })(),
      subtareas: fs.filter(h => h.tareaPadreId === t.id).map(referencia) }));
    const proyecto = (s: typeof estado, ms: string[], where: { id: string; espacioId?: string; eliminadoEn: null;
      espacio: { membresias: { some: { usuarioId: string } } } }) => s.existe && where.id === 'p' &&
      (!where.espacioId || where.espacioId === s.espacioId) && ms.includes(where.espacio.membresias.some.usuarioId) ?
      { espacioId: s.espacioId, espacio: { asistenteActivo: s.activo } } : null;
    txProyecto = jest.fn(async ({ where }) => proyecto(snapEstado, snapVigentes, where));
    rootProyecto = jest.fn(async ({ where }) => proyecto(estado, vigentes, where));
    txTareas = jest.fn(async ({ where }) => seleccionar(snapFilas, where.proyectoId));
    txCount = jest.fn(async ({ where }) => snapFilas.filter(t => t.proyectoId === where.proyectoId).length);
    rootTareas = jest.fn(async ({ where }) => seleccionar(filas, where.proyectoId));
    txVinculos = jest.fn(async () => snapVinculos.map(usuarioId => ({ usuarioId })));
    txCountVinculos = jest.fn(async () => snapVinculos.length);
    rootVinculos = jest.fn(async () => proyectoMiembros.map(usuarioId => ({ usuarioId })));
    const ids = (ms: string[], where: { espacioId: string; usuarioId: { in: string[] } }, space: string) =>
      where.espacioId === space ? ms.filter(id => where.usuarioId.in.includes(id)) : [];
    txMiembros = jest.fn(async ({ where }) => ids(snapVigentes, where, snapEstado.espacioId)
      .map(id => ({ usuario: { id, nombre: `Nombre ${id}` } })));
    txCountMiembros = jest.fn(async ({ where }) => ids(snapVigentes, where, snapEstado.espacioId).length);
    rootMiembros = jest.fn(async ({ where }) => ids(vigentes, where, estado.espacioId).map(usuarioId => ({ usuarioId })));
    reloj = jest.fn(async () => [{ corte }]);
    const tx = { proyecto: { findFirst: txProyecto }, tarea: { findMany: txTareas, count: txCount },
      proyectoMiembro: { findMany: txVinculos, count: txCountVinculos },
      membresia: { findMany: txMiembros, count: txCountMiembros }, $queryRaw: reloj };
    transaction = jest.fn(async fn => {
      // Date del mismo realm de Jest; structuredClone nativo produce otro instanceof Date.
      antesSnapshot(); snapFilas = filas.map(f => ({ ...f, fechaLimite: f.fechaLimite === null ? null : new Date(+f.fechaLimite) }));
      snapVinculos = [...proyectoMiembros];
      snapVigentes = [...vigentes]; snapEstado = { ...estado };
      const result = await fn(tx); await despuesSnapshot(); return result;
    });
    db = { $transaction: transaction, proyecto: { findFirst: rootProyecto }, tarea: { findMany: rootTareas },
      proyectoMiembro: { findMany: rootVinculos }, membresia: { findMany: rootMiembros } } as unknown as PrismaService;
    repo = new PrismaCargaPersonaRepository(db);
    const jwt = new JwtService({ secret: 'solo-doble-offline-16e' });
    const token = jwt.sign({ sub: 'actor', tokenVersion: 0 }, { expiresIn: 120 });
    const identidad = new JwtIdentidadAsistente(jwt, { buscarPorId: async () => estado.usuario ?
      { id: 'actor', tokenVersion: estado.version } as UsuarioEntity : null }, () => estado.token ? token : undefined);
    tool = new CargaPorPersonaAsistente(new CargaPersonaService(repo), identidad, new PrismaAccesoResumenProyecto(db));
  });
  it('lectura completa coherente, unión/HECHA/ceros, RF11 y categorías exhaustivas sin identidades históricas', async () => {
    const r = await tool.ejecutar({ proyectoId: 'p' }); if (!r.ok) throw new Error('inesperado');
    expect(r.datos).toEqual({ calculadoEn: corte.toISOString(), personas: [
      { miembro: { id: 'ana', nombre: 'Nombre ana' }, countsPendientes: 1, vencidas: 1 },
      { miembro: { id: 'cero', nombre: 'Nombre cero' }, countsPendientes: 0, vencidas: 0 },
      { miembro: { id: 'soloHecha', nombre: 'Nombre soloHecha' }, countsPendientes: 0, vencidas: 0 }],
    categorias: [{ tipo: 'SIN_ASIGNAR', countsPendientes: 2, vencidas: 1 }, { tipo: 'EXMIEMBROS', countsPendientes: 1, vencidas: 1 }] });
    expect(JSON.stringify(r)).not.toMatch(/privado-ex|soloPadre|sinVinculo|espacioId|tareas|contextos/);
    expect(txMiembros.mock.calls[0][0]).toEqual({ where: { espacioId: 'e', usuarioId: { in: ['ana', 'cero', 'privado-ex', 'soloHecha'] } },
      select: { usuario: { select: { id: true, nombre: true } } } });
    expect(rootMiembros.mock.calls[0][0].select).toEqual({ usuarioId: true });
    expect(transaction.mock.calls[0][1]).toEqual({ isolationLevel: 'RepeatableRead' });
    expect(txProyecto.mock.calls[0][0].where).toEqual({ id: 'p', espacioId: 'e', eliminadoEn: null,
      espacio: { membresias: { some: { usuarioId: 'actor' } } } });
    expect(txTareas.mock.calls[0][0].where).toEqual({ proyectoId: 'p' });
    expect(txTareas.mock.calls[0][0]).not.toHaveProperty('take'); expect(txTareas.mock.calls[0][0]).not.toHaveProperty('skip');
    expect(reloj).toHaveBeenCalledTimes(1);
    expect(txCount.mock.invocationCallOrder[0]).toBeGreaterThan(txProyecto.mock.invocationCallOrder[0]!);
    expect(rootTareas.mock.invocationCallOrder[0]).toBeGreaterThan(txMiembros.mock.invocationCallOrder[0]!);
    expect(rootProyecto).toHaveBeenCalledTimes(3); // inicial, final, scope previo a testigos raíz
  });
  it('actor solo miembro de espacio, no ProyectoMiembro, sí autorizado; archivado/Bandeja no se excluyen', async () => {
    expect(proyectoMiembros).not.toContain('actor'); expect((await tool.ejecutar({ proyectoId: 'p' })).ok).toBe(true);
    expect(txProyecto.mock.calls[0][0].where).not.toHaveProperty('archivado');
    expect(txProyecto.mock.calls[0][0].where).not.toHaveProperty('esBandejaDeEntrada');
  });
  it('cero completo real, categorías siguen presentes, no añade todo el directorio del espacio', async () => {
    filas = []; proyectoMiembros = [];
    const r = await tool.ejecutar({ proyectoId: 'p' }); if (!r.ok) throw new Error('inesperado');
    expect(r.datos.personas).toEqual([]); expect(r.datos.categorias).toEqual([
      { tipo: 'SIN_ASIGNAR', countsPendientes: 0, vencidas: 0 }, { tipo: 'EXMIEMBROS', countsPendientes: 0, vencidas: 0 }]);
    expect(txMiembros.mock.calls[0][0].where.usuarioId.in).toEqual([]);
  });
  it.each(['inexistente', 'ajeno', 'flag'])('rechaza %s antes de transacción/datos', async caso => {
    if (caso === 'inexistente') estado.existe = false;
    if (caso === 'ajeno') vigentes = vigentes.filter(id => id !== 'actor');
    if (caso === 'flag') estado.activo = false;
    const r = await tool.ejecutar({ proyectoId: 'p' }); expect(r).toMatchObject({ ok: false, error: {
      tipo: caso === 'flag' ? 'NO_PERMITIDO' : 'NO_ENCONTRADO' } }); expect(transaction).not.toHaveBeenCalled();
  });
  it.each(['scope', 'actor', 'flag'])('revalida snapshot %s antes de población/count', async caso => {
    antesSnapshot = () => {
      if (caso === 'scope') estado.espacioId = 'otro';
      if (caso === 'actor') vigentes = vigentes.filter(id => id !== 'actor');
      if (caso === 'flag') estado.activo = false;
    };
    expect(await tool.ejecutar({ proyectoId: 'p' })).toMatchObject({ ok: false, error: {
      tipo: caso === 'flag' ? 'NO_PERMITIDO' : 'NO_ENCONTRADO' } });
    expect(txTareas).not.toHaveBeenCalled(); expect(txCount).not.toHaveBeenCalled(); expect(txMiembros).not.toHaveBeenCalled();
  });
  it.each(['actor', 'tokenVersion', 'token', 'usuario', 'scope', 'proyecto', 'flag', 'persona', 'personaCero', 'soloHecha',
    'vinculoCero', 'nuevaMembresiaEx', 'nuevoVinculo', 'tareaMovida', 'asignacion', 'padreMovido', 'hijaMovida',
    'nuevaSubtarea', 'borrarSubtarea', 'estadoTarea', 'fechaTarea', 'nuevaTarea'])('revocación/cambio asíncrono %s: descarte total', async caso => {
    despuesSnapshot = async () => {
      await Promise.resolve();
      if (caso === 'actor') vigentes = vigentes.filter(id => id !== 'actor');
      if (caso === 'tokenVersion') estado.version++;
      if (caso === 'token') estado.token = false;
      if (caso === 'usuario') estado.usuario = false;
      if (caso === 'scope') estado.espacioId = 'otro';
      if (caso === 'proyecto') estado.existe = false;
      if (caso === 'flag') estado.activo = false;
      if (caso === 'persona') vigentes = vigentes.filter(id => id !== 'ana');
      if (caso === 'personaCero') vigentes = vigentes.filter(id => id !== 'cero');
      if (caso === 'soloHecha') vigentes = vigentes.filter(id => id !== 'soloHecha');
      if (caso === 'vinculoCero') proyectoMiembros = proyectoMiembros.filter(id => id !== 'cero');
      if (caso === 'nuevaMembresiaEx') vigentes.push('privado-ex');
      if (caso === 'nuevoVinculo') proyectoMiembros.push('sinVinculo');
      if (caso === 'tareaMovida') filas.find(t => t.id === 'ex')!.proyectoId = 'otro';
      if (caso === 'asignacion') filas.find(t => t.id === 'hecha')!.responsableId = 'cero';
      if (caso === 'padreMovido') filas.find(t => t.id === 'padre')!.proyectoId = 'otro';
      if (caso === 'hijaMovida') filas.find(t => t.id === 'hija')!.tareaPadreId = null;
      if (caso === 'nuevaSubtarea') filas.push(fila('nuevaHija', { tareaPadreId: 'a' }));
      if (caso === 'borrarSubtarea') filas = filas.filter(t => t.id !== 'hija');
      if (caso === 'estadoTarea') filas.find(t => t.id === 'a')!.estado = 'HECHA';
      if (caso === 'fechaTarea') filas.find(t => t.id === 'a')!.fechaLimite = null;
      if (caso === 'nuevaTarea') filas.push(fila('nueva'));
    };
    const r = await tool.ejecutar({ proyectoId: 'p' });
    const tipo = ['tokenVersion', 'token', 'usuario'].includes(caso) ? 'NO_AUTENTICADO' : caso === 'flag' ? 'NO_PERMITIDO' : 'NO_ENCONTRADO';
    expect(r).toMatchObject({ ok: false, error: { tipo } }); expect(r).not.toHaveProperty('datos');
  });
  it('guardia raíz no depende del orden de tareas/miembros; nombres no se refrescan', async () => {
    despuesSnapshot = async () => { filas.reverse(); proyectoMiembros.reverse(); vigentes.reverse(); };
    expect((await tool.ejecutar({ proyectoId: 'p' })).ok).toBe(true);
    expect(rootTareas).toHaveBeenCalledTimes(1); expect(rootMiembros).toHaveBeenCalledTimes(1);
  });
  it.each(['tareas', 'vinculos', 'miembros', 'reloj'])('lectura incompleta %s no es cero', async caso => {
    if (caso === 'tareas') txCount.mockResolvedValueOnce(100);
    if (caso === 'vinculos') txCountVinculos.mockResolvedValueOnce(100);
    if (caso === 'miembros') txCountMiembros.mockResolvedValueOnce(100);
    if (caso === 'reloj') reloj.mockResolvedValueOnce([]);
    expect(await tool.ejecutar({ proyectoId: 'p' })).toMatchObject({ ok: false, error: { tipo: 'INTERNO' } });
    expect(rootTareas).not.toHaveBeenCalled();
  });
  it.each(['hijaAjena', 'padreAjeno', 'dobleFila', 'miembroSinVinculo'])('contexto inválido %s fail-closed', async caso => {
    if (caso === 'hijaAjena') filas.find(t => t.id === 'hija')!.proyectoId = 'otro';
    if (caso === 'padreAjeno') filas.find(t => t.id === 'padre')!.proyectoId = 'otro';
    if (caso === 'dobleFila') filas.push({ ...filas[0]! });
    if (caso === 'miembroSinVinculo') txMiembros.mockResolvedValueOnce([{ usuario: { id: 'sinVinculo', nombre: 'NO' } }]);
    const r = await tool.ejecutar({ proyectoId: 'p' });
    expect(r).toMatchObject({ ok: false, error: { tipo: caso === 'hijaAjena' || caso === 'padreAjeno' ? 'NO_ENCONTRADO' : 'INTERNO' } });
    expect(r).not.toHaveProperty('datos');
  });
  it.each(['snapshot', 'root'])('errores Prisma clasificados %s sin SQL ni éxito parcial', async etapa => {
    const err = new Prisma.PrismaClientKnownRequestError('SQL secreto', { code: 'P1001', clientVersion: 'doble' });
    if (etapa === 'snapshot') txTareas.mockRejectedValueOnce(err); else rootMiembros.mockRejectedValueOnce(err);
    expect(await tool.ejecutar({ proyectoId: 'p' })).toEqual({ ok: false, error: { tipo: 'NO_DISPONIBLE', mensaje: 'Servicio no disponible' } });
  });
  it('guardia raíz vuelve a acreditar scope antes de leer testigos y flag no filtra datos', async () => {
    const s = await repo.leerVisible('p', 'actor', 'e'); if (!s) throw new Error('inesperado');
    estado.espacioId = 'otro'; expect(await repo.verificarActual('p', 'actor', s)).toBe(false);
    expect(rootTareas).not.toHaveBeenCalled();
  });
});
