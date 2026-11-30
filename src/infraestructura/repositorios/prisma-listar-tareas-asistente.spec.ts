import { Prisma, type EstadoTarea, type PrioridadTarea } from '@prisma/client';
import { JwtService } from '@nestjs/jwt';
import { ListarTareas } from '../../aplicacion/asistente/listar-tareas';
import type { UsuarioEntity } from '../../dominio/puertos/usuario.repository';
import { inicioDelDia } from '../../dominio/metricas/progreso';
import type { ArgumentosListarTareas } from '../../dominio/puertos/listar-tareas-asistente.port';
import { PrismaService } from '../prisma/prisma.service';
import { JwtIdentidadAsistente } from '../seguridad/jwt-identidad-asistente';
import { PrismaAccesoResumenProyecto } from './prisma-acceso-resumen-proyecto';
import { PrismaListarTareasAsistente } from './prisma-listar-tareas-asistente';

const corte = new Date(2026, 10, 28, 16, 30);
const hoy = inicioDelDia(corte);
type Fila = { id: string; titulo: string; estado: EstadoTarea; prioridad: PrioridadTarea;
  proyectoId: string; tareaPadreId: string | null; responsableId: string | null; fechaLimite: Date | null };
const fila = (id: string, extras: Partial<Fila> = {}): Fila => ({ id, titulo: `Título ${id}`, estado: 'PENDIENTE', prioridad: 'MEDIA',
  proyectoId: 'p1', tareaPadreId: null, responsableId: null, fechaLimite: null, ...extras });

describe('16C Prisma/composición con DOBLES, no prueba PostgreSQL', () => {
  let filas: Fila[];
  let miembros: string[];
  let actual: { espacioId: string; visible: boolean; flag: boolean; version: number; existe: boolean; token: boolean };
  let duranteLectura: () => Promise<void>;
  let antesSnapshot: () => void;
  let txProyecto: jest.Mock;
  let txMiembros: jest.Mock;
  let txFiltro: jest.Mock;
  let count: jest.Mock;
  let txFilas: jest.Mock;
  let rootProyecto: jest.Mock;
  let rootFilas: jest.Mock;
  let rootMiembros: jest.Mock;
  let reloj: jest.Mock;
  let transaction: jest.Mock;
  let db: PrismaService;
  let repo: PrismaListarTareasAsistente;
  let tool: ListarTareas;

  beforeEach(() => {
    filas = [fila('b', { fechaLimite: new Date(hoy.getTime() - 1), responsableId: 'm1' }),
      fila('a', { fechaLimite: new Date(hoy.getTime() - 1), tareaPadreId: 'b', estado: 'EN_CURSO', prioridad: 'ALTA' }),
      fila('z', { fechaLimite: hoy, estado: 'HECHA', responsableId: 'ex' }), fila('n')];
    miembros = ['actor', 'm1'];
    actual = { espacioId: 'e1', visible: true, flag: true, version: 0, existe: true, token: true };
    duranteLectura = async () => {}; antesSnapshot = () => {};
    let snapFilas: Fila[] = [];
    let snapMiembros: string[] = [];
    let snapActual = { ...actual };
    const contexto = (t: Fila, datos: Fila[]) => ({ id: t.id, proyectoId: t.proyectoId, tareaPadreId: t.tareaPadreId,
      tareaPadre: t.tareaPadreId === null ? null : (() => {
        const padre = datos.find(p => p.id === t.tareaPadreId);
        return padre ? { id: padre.id, proyectoId: padre.proyectoId, tareaPadreId: padre.tareaPadreId } : null;
      })() });
    const proyecto = (state: typeof actual, miembrosActuales: string[], where: Record<string, unknown>) =>
      state.visible && miembrosActuales.includes('actor') && (!where.espacioId || state.espacioId === where.espacioId) ?
        { espacioId: state.espacioId, espacio: { asistenteActivo: state.flag } } : null;
    rootProyecto = jest.fn(async ({ where }) => proyecto(actual, miembros, where));
    txProyecto = jest.fn(async ({ where }) => proyecto(snapActual, snapMiembros, where));
    txFiltro = jest.fn(async ({ where }) => snapMiembros.includes(where.usuarioId) && where.espacioId === 'e1' ? { usuarioId: where.usuarioId } : null);
    txMiembros = jest.fn(async ({ where }) => snapMiembros.filter(id => where.usuarioId.in.includes(id)).map(id => ({ usuario: { id, nombre: `Nombre ${id}` } })));
    rootMiembros = jest.fn(async ({ where }) => miembros.filter(id => where.usuarioId.in.includes(id) && where.espacioId === actual.espacioId).map(usuarioId => ({ usuarioId })));
    // Este intérprete doble verifica intención de predicados, NO acredita SQL/joins/aislamiento.
    const seleccionar = (where: Prisma.TareaWhereInput) => snapFilas.filter(t => t.proyectoId === where.proyectoId &&
      (!where.estado || t.estado === where.estado) && (!where.prioridad || t.prioridad === where.prioridad) &&
      (!where.responsableId || t.responsableId === where.responsableId) &&
      (!where.fechaLimite || (t.fechaLimite !== null && t.fechaLimite < hoy && t.estado !== 'HECHA')));
    count = jest.fn(async ({ where }) => seleccionar(where).length);
    txFilas = jest.fn(async ({ where, select, orderBy, skip, take }) => {
      let seleccionadas = seleccionar(where);
      if (!select.titulo) return seleccionadas.map(t => contexto(t, snapFilas));
      expect(orderBy).toEqual([{ fechaLimite: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }]);
      seleccionadas = [...seleccionadas].sort((a, b) => (a.fechaLimite === null ? Infinity : a.fechaLimite.getTime()) -
        (b.fechaLimite === null ? Infinity : b.fechaLimite.getTime()) || a.id.localeCompare(b.id));
      return seleccionadas.slice(skip, skip + take);
    });
    rootFilas = jest.fn(async ({ where }) => filas.filter(t => where.id.in.includes(t.id)).map(t => ({ ...contexto(t, filas), responsableId: t.responsableId })));
    reloj = jest.fn(async () => [{ corte }]);
    const tx = { proyecto: { findFirst: txProyecto }, membresia: { findFirst: txFiltro, findMany: txMiembros },
      tarea: { count, findMany: txFilas }, $queryRaw: reloj };
    transaction = jest.fn(async fn => {
      antesSnapshot(); snapFilas = structuredClone(filas); snapMiembros = [...miembros]; snapActual = { ...actual };
      const resultado = await fn(tx);
      await duranteLectura();
      return resultado;
    });
    db = { $transaction: transaction, proyecto: { findFirst: rootProyecto }, tarea: { findMany: rootFilas },
      membresia: { findMany: rootMiembros } } as unknown as PrismaService;
    repo = new PrismaListarTareasAsistente(db);
    const jwt = new JwtService({ secret: 'solo-doble-offline-16c' });
    const token = jwt.sign({ sub: 'actor', tokenVersion: 0 }, { expiresIn: 120 });
    const identidad = new JwtIdentidadAsistente(jwt, { buscarPorId: async () => actual.existe ?
      { id: 'actor', tokenVersion: actual.version } as UsuarioEntity : null }, () => actual.token ? token : undefined);
    tool = new ListarTareas(repo, identidad, new PrismaAccesoResumenProyecto(db));
  });

  it('población padres/subtareas, orden NULLS LAST/ID ASC y proyección/meta exactas', async () => {
    const r = await tool.ejecutar({ proyectoId: 'p1' });
    expect(r.ok).toBe(true); if (!r.ok) throw new Error('inesperado');
    expect(r.datos.datos.map(t => t.id)).toEqual(['a', 'b', 'z', 'n']);
    expect(r.datos.meta).toEqual({ pagina: 1, tamanoPagina: 20, total: 4, totalPaginas: 1 });
    expect(r.datos.datos[0]!.tareaPadreId).toBe('b');
    expect(r.datos.datos.find(t => t.id === 'b')?.responsable).toEqual({ id: 'm1', nombre: 'Nombre m1' });
    expect(r.datos.datos.find(t => t.id === 'z')?.responsable).toBeNull();
    expect(r.datos.datos.find(t => t.id === 'n')?.responsable).toBeNull();
    expect(JSON.stringify(r)).not.toMatch(/Nombre ex|responsableId|contextos|espacioId|email|descripcion/);
    expect(transaction.mock.calls[0][1]).toEqual({ isolationLevel: 'RepeatableRead' });
    expect(txProyecto.mock.calls[0][0]).toEqual({ where: { id: 'p1', espacioId: 'e1', eliminadoEn: null,
      espacio: { membresias: { some: { usuarioId: 'actor' } } } },
    select: { espacioId: true, espacio: { select: { asistenteActivo: true } } } });
    expect(count.mock.invocationCallOrder[0]).toBeGreaterThan(txProyecto.mock.invocationCallOrder[0]!);
    expect(rootProyecto).toHaveBeenCalledTimes(2); expect(rootFilas).toHaveBeenCalledTimes(1);
    expect(rootFilas.mock.invocationCallOrder[0]).toBeGreaterThan(transaction.mock.invocationCallOrder[0]!);
    const seleccion = txFilas.mock.calls[1][0].select;
    expect(Object.keys(seleccion).sort()).toEqual(['id', 'titulo', 'estado', 'prioridad', 'fechaLimite', 'proyectoId', 'tareaPadreId', 'responsableId'].sort());
    expect(txMiembros.mock.calls[0][0]).toEqual({ where: { espacioId: 'e1', usuarioId: { in: ['m1', 'ex'] } },
      select: { usuario: { select: { id: true, nombre: true } } } });
  });
  it('dos NULL se desempatan por ID, no creadoEn', async () => {
    filas = [fila('z'), fila('b'), fila('a')];
    const r = await tool.ejecutar({ proyectoId: 'p1' });
    expect(r.ok && r.datos.datos.map(t => t.id)).toEqual(['a', 'b', 'z']);
  });
  it('todos los filtros AND, corte local RF15 idéntico a booleano', async () => {
    const args = { proyectoId: 'p1', estado: 'PENDIENTE', prioridad: 'MEDIA', responsableId: 'm1', vencidas: true };
    const r = await tool.ejecutar(args);
    expect(r.ok && r.datos.datos.map(t => [t.id, t.vencida])).toEqual([['b', true]]);
    const where = count.mock.calls[0][0].where;
    expect(where).toEqual({ proyectoId: 'p1', estado: 'PENDIENTE', prioridad: 'MEDIA', responsableId: 'm1',
      fechaLimite: { lt: hoy }, AND: [{ estado: { not: 'HECHA' } }] });
    expect(txFilas.mock.calls.every(([arg]) => arg.where === where)).toBe(true);
    expect(reloj).toHaveBeenCalledTimes(1);
    expect(txFiltro.mock.invocationCallOrder[0]).toBeLessThan(count.mock.invocationCallOrder[0]!);
  });
  it('HECHA + vencidas produce vacío válido; hoy/no fecha/hecha no vencidas', async () => {
    filas = [fila('ayer', { fechaLimite: new Date(hoy.getTime() - 1) }),
      fila('hoy', { fechaLimite: new Date(hoy.getTime() + 1) }),
      fila('hecha', { estado: 'HECHA', fechaLimite: new Date(hoy.getTime() - 1) }), fila('sin')];
    const r = await tool.ejecutar({ proyectoId: 'p1' });
    expect(r.ok && r.datos.datos.filter(t => t.vencida).map(t => t.id)).toEqual(['ayer']);
    const vacio = await tool.ejecutar({ proyectoId: 'p1', estado: 'HECHA', vencidas: true });
    expect(vacio).toEqual({ ok: true, datos: { datos: [], meta: { pagina: 1, tamanoPagina: 20, total: 0, totalPaginas: 0 } } });
  });
  it.each([1, 2, 3, Number.MAX_VALUE])('página %s conserva total/cantidad autorizada y no skip gigante', async page => {
    const r = await tool.ejecutar({ proyectoId: 'p1', page, pageSize: 2 });
    expect(r.ok).toBe(true); if (!r.ok) throw new Error('inesperado');
    expect(r.datos.meta).toEqual({ pagina: page, tamanoPagina: 2, total: 4, totalPaginas: 2 });
    expect(r.datos.datos.map(t => t.id)).toEqual(page === 1 ? ['a', 'b'] : page === 2 ? ['z', 'n'] : []);
    expect(rootFilas.mock.calls[0][0].where.id.in.sort()).toEqual(['a', 'b', 'n', 'z']);
    if (page > 2) expect(txFilas).toHaveBeenCalledTimes(1);
  });
  it.each(['ex', 'cuenta-ajena', 'inexistente'])('filtro responsable %s indistinguible sin cuenta global ni count', async responsableId => {
    const r = await tool.ejecutar({ proyectoId: 'p1', responsableId });
    expect(r).toEqual({ ok: false, error: { tipo: 'NO_ENCONTRADO', mensaje: 'Recurso no encontrado' } });
    expect(count).not.toHaveBeenCalled(); expect(txFilas).not.toHaveBeenCalled(); expect(txMiembros).not.toHaveBeenCalled();
    expect(txFiltro.mock.calls[0][0]).toEqual({ where: { espacioId: 'e1', usuarioId: responsableId }, select: { usuarioId: true } });
  });
  it('miembro elegible sin tareas: éxito vacío, no directorio', async () => {
    miembros.push('sin-tareas');
    expect(await tool.ejecutar({ proyectoId: 'p1', responsableId: 'sin-tareas' })).toEqual({ ok: true,
      datos: { datos: [], meta: { pagina: 1, tamanoPagina: 20, total: 0, totalPaginas: 0 } } });
    expect(rootMiembros.mock.calls[0][0].where.usuarioId.in).toEqual(['sin-tareas']);
  });
  it.each(['invisible', 'membresia', 'flag'])('guarda inicial %s antes de count', async cambio => {
    if (cambio === 'invisible') actual.visible = false;
    if (cambio === 'membresia') miembros = [];
    if (cambio === 'flag') actual.flag = false;
    expect(await tool.ejecutar({ proyectoId: 'p1' })).toMatchObject({ ok: false, error: { tipo: cambio === 'flag' ? 'NO_PERMITIDO' : 'NO_ENCONTRADO' } });
    expect(transaction).not.toHaveBeenCalled(); expect(count).not.toHaveBeenCalled();
  });
  it.each(['scope', 'membresia', 'flag'])('cambio %s entre inicial y snapshot evita count', async cambio => {
    antesSnapshot = () => {
      if (cambio === 'scope') actual.espacioId = 'e2';
      if (cambio === 'membresia') miembros = [];
      if (cambio === 'flag') actual.flag = false;
    };
    expect(await tool.ejecutar({ proyectoId: 'p1' })).toMatchObject({ ok: false,
      error: { tipo: cambio === 'flag' ? 'NO_PERMITIDO' : 'NO_ENCONTRADO' } });
    expect(count).not.toHaveBeenCalled();
  });
  it('no lee/count tareas de otro proyecto; archivados/Bandeja sin exclusión', async () => {
    filas.push(fila('ajena', { proyectoId: 'p2', responsableId: 'ajeno' }));
    const r = await tool.ejecutar({ proyectoId: 'p1' });
    expect(r.ok && r.datos.meta.total).toBe(4);
    expect(JSON.stringify(r)).not.toContain('ajena');
    expect(txProyecto.mock.calls[0][0].where).not.toHaveProperty('archivado');
    expect(txProyecto.mock.calls[0][0].where).not.toHaveProperty('esBandejaDeEntrada');
    expect(txProyecto.mock.calls[0][0].where).not.toHaveProperty('miembros');
  });
  it.each(['padre-ajeno', 'padre-ausente'])('relación %s ya inconsistente en snapshot falla todo', async caso => {
    if (caso === 'padre-ajeno') filas[0]!.proyectoId = 'p2';
    else filas = filas.filter(t => t.id !== 'b');
    expect(await tool.ejecutar({ proyectoId: 'p1' })).toMatchObject({ ok: false, error: { tipo: 'NO_ENCONTRADO' } });
  });
  it.each(['tokenVersion', 'credencial', 'usuarioEliminado', 'membresia', 'flag', 'proyectoMovido', 'proyectoEliminado',
    'tareaMovida', 'tareaEliminada', 'padreMovido', 'padreCambiado'])('cambio ASÍNCRONO %s descarta página y meta', async cambio => {
    let liberar!: () => void;
    let empezar!: () => void;
    const espera = new Promise<void>(resolve => { liberar = resolve; });
    const iniciado = new Promise<void>(resolve => { empezar = resolve; });
    duranteLectura = async () => { empezar(); await espera; };
    const pendiente = tool.ejecutar({ proyectoId: 'p1', pageSize: 1 });
    await iniciado;
    if (cambio === 'tokenVersion') actual.version++;
    if (cambio === 'credencial') actual.token = false;
    if (cambio === 'usuarioEliminado') actual.existe = false;
    if (cambio === 'membresia') miembros = miembros.filter(id => id !== 'actor');
    if (cambio === 'flag') actual.flag = false;
    if (cambio === 'proyectoMovido') actual.espacioId = 'e2';
    if (cambio === 'proyectoEliminado') actual.visible = false;
    if (cambio === 'tareaMovida') filas.find(t => t.id === 'n')!.proyectoId = 'p2'; // fuera de página, contribuyó al total
    if (cambio === 'tareaEliminada') filas = filas.filter(t => t.id !== 'n');
    if (cambio === 'padreMovido') filas.find(t => t.id === 'b')!.proyectoId = 'p2';
    if (cambio === 'padreCambiado') filas.find(t => t.id === 'a')!.tareaPadreId = null;
    liberar();
    const r = await pendiente;
    const tipo = ['tokenVersion', 'credencial', 'usuarioEliminado'].includes(cambio) ? 'NO_AUTENTICADO' : cambio === 'flag' ? 'NO_PERMITIDO' : 'NO_ENCONTRADO';
    expect(r).toMatchObject({ ok: false, error: { tipo } }); expect(r).not.toHaveProperty('datos');
  });
  it.each(['membresia', 'asignacion'])('responsable expuesto revocado/cambiado %s durante consulta: no fuga nombre', async cambio => {
    filas.find(t => t.id === 'a')!.responsableId = 'm1';
    duranteLectura = async () => {
      await Promise.resolve();
      if (cambio === 'membresia') miembros = miembros.filter(id => id !== 'm1');
      else filas.find(t => t.id === 'a')!.responsableId = null;
    };
    const r = await tool.ejecutar({ proyectoId: 'p1', pageSize: 1 });
    expect(r).toEqual({ ok: false, error: { tipo: 'NO_ENCONTRADO', mensaje: 'Recurso no encontrado' } });
    expect(JSON.stringify(r)).not.toContain('Nombre');
  });
  it('revocación del filtro responsable incluso en página más allá del final', async () => {
    duranteLectura = async () => { await Promise.resolve(); miembros = miembros.filter(id => id !== 'm1'); };
    const r = await tool.ejecutar({ proyectoId: 'p1', responsableId: 'm1', page: 100 });
    expect(r).toMatchObject({ ok: false, error: { tipo: 'NO_ENCONTRADO' } }); expect(r).not.toHaveProperty('datos');
  });
  it('movimiento fuera del proyecto de fila contada descarta incluso página vacía', async () => {
    duranteLectura = async () => { await Promise.resolve(); filas[0]!.proyectoId = 'p2'; };
    expect(await tool.ejecutar({ proyectoId: 'p1', page: 100 })).toMatchObject({ ok: false, error: { tipo: 'NO_ENCONTRADO' } });
  });
  it('padre referenciado que no coincide con filtro también revalidado', async () => {
    duranteLectura = async () => { await Promise.resolve(); filas.find(t => t.id === 'b')!.proyectoId = 'p2'; };
    expect(await tool.ejecutar({ proyectoId: 'p1', estado: 'EN_CURSO' })).toMatchObject({ ok: false, error: { tipo: 'NO_ENCONTRADO' } });
    expect(rootFilas.mock.calls[0][0].where.id.in).toEqual(['a']);
    expect(rootFilas.mock.calls[0][0].select.tareaPadre).toEqual({ select: { id: true, proyectoId: true, tareaPadreId: true } });
  });
  it.each(['snapshot', 'actual'])('conserva regla existente de un nivel, padre pasa a subtarea (%s)', async etapa => {
    const cambiar = () => { filas.find(t => t.id === 'b')!.tareaPadreId = 'n'; };
    if (etapa === 'snapshot') cambiar();
    else duranteLectura = async () => { await Promise.resolve(); cambiar(); };
    expect(await tool.ejecutar({ proyectoId: 'p1', estado: 'EN_CURSO' })).toMatchObject({ ok: false, error: { tipo: 'NO_ENCONTRADO' } });
  });
  it('asignación filtrada de fila fuera de página cambió: descarta también meta', async () => {
    filas.find(t => t.id === 'a')!.responsableId = 'm1';
    duranteLectura = async () => { await Promise.resolve(); filas.find(t => t.id === 'b')!.responsableId = null; };
    expect(await tool.ejecutar({ proyectoId: 'p1', responsableId: 'm1', pageSize: 1 })).toMatchObject({ ok: false, error: { tipo: 'NO_ENCONTRADO' } });
  });
  it('invisible con flag desactivado no enumera restricción', async () => {
    actual.visible = false; actual.flag = false;
    expect(await tool.ejecutar({ proyectoId: 'p1' })).toEqual({ ok: false, error: { tipo: 'NO_ENCONTRADO', mensaje: 'Recurso no encontrado' } });
    expect(transaction).not.toHaveBeenCalled();
  });
  it('membresía solo cambia de espacio mientras se lee: no se expone nombre anterior', async () => {
    filas.find(t => t.id === 'a')!.responsableId = 'm1';
    duranteLectura = async () => { await Promise.resolve(); miembros = miembros.filter(id => id !== 'm1'); };
    const r = await tool.ejecutar({ proyectoId: 'p1' });
    expect(r).toMatchObject({ ok: false, error: { tipo: 'NO_ENCONTRADO' } });
    expect(JSON.stringify(r)).not.toContain('Nombre m1');
  });
  it.each(['count', 'página', 'miembros', 'finalFilas', 'finalMiembros', 'reloj'])('fallo BD %s no se disfraza como null/[]/total0', async etapa => {
    const error = new Prisma.PrismaClientKnownRequestError('SQL sensible', { code: 'P1001', clientVersion: 'doble' });
    if (etapa === 'count') count.mockRejectedValueOnce(error);
    if (etapa === 'página') txFilas.mockResolvedValueOnce(filas.map(t => ({ id: t.id, proyectoId: 'p1', tareaPadreId: null, tareaPadre: null }))).mockRejectedValueOnce(error);
    if (etapa === 'miembros') txMiembros.mockRejectedValueOnce(error);
    if (etapa === 'finalFilas') rootFilas.mockRejectedValueOnce(error);
    if (etapa === 'finalMiembros') rootMiembros.mockRejectedValueOnce(error);
    if (etapa === 'reloj') reloj.mockRejectedValueOnce(error);
    expect(await tool.ejecutar({ proyectoId: 'p1' })).toEqual({ ok: false, error: { tipo: 'NO_DISPONIBLE', mensaje: 'Servicio no disponible' } });
  });
  it('fallo inesperado y falta de reloj no filtran detalles', async () => {
    reloj.mockResolvedValueOnce([]);
    expect(await tool.ejecutar({ proyectoId: 'p1' })).toEqual({ ok: false, error: { tipo: 'INTERNO', mensaje: 'No se pudo completar la solicitud' } });
  });
  it('conteo discrepante falla cerrado en vez de meta parcial', async () => {
    count.mockResolvedValueOnce(20);
    expect(await tool.ejecutar({ proyectoId: 'p1' })).toMatchObject({ ok: false, error: { tipo: 'NO_ENCONTRADO' } });
  });
  it('puerto solo lectura: ningún modelo ofrece escrituras ni se necesitan contadores/historial/métricas', async () => {
    const args: ArgumentosListarTareas = { proyectoId: 'p1', page: 1, pageSize: 20 };
    const snapshot = await repo.leerPagina(args, 'actor', 'e1');
    expect(snapshot).not.toBeNull();
    expect(await repo.verificarRelacionesActuales(args, snapshot!)).toBe(true);
    expect(Object.keys(db).sort()).toEqual(['$transaction', 'membresia', 'proyecto', 'tarea'].sort());
  });
});
