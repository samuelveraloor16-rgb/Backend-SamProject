import { Prisma, type EstadoTarea, type PrioridadTarea } from '@prisma/client';
import { JwtService } from '@nestjs/jwt';
import { ProximosVencimientos } from '../../aplicacion/asistente/proximos-vencimientos';
import type { UsuarioEntity } from '../../dominio/puertos/usuario.repository';
import { esVencida, inicioDelDia } from '../../dominio/metricas/progreso';
import { PrismaService } from '../prisma/prisma.service';
import { JwtIdentidadAsistente } from '../seguridad/jwt-identidad-asistente';
import { PrismaAccesoResumenProyecto } from './prisma-acceso-resumen-proyecto';
import { PrismaProximosVencimientosAsistente } from './prisma-proximos-vencimientos-asistente';

type Fila = { id: string; titulo: string; estado: EstadoTarea; prioridad: PrioridadTarea;
  proyectoId: string; tareaPadreId: string | null; responsableId: string | null; fechaLimite: Date | null };
const fila = (id: string, extras: Partial<Fila> = {}): Fila => ({ id, titulo: `Título ${id}`, estado: 'PENDIENTE', prioridad: 'MEDIA',
  proyectoId: 'p1', tareaPadreId: null, responsableId: null, fechaLimite: new Date('2026-11-29T01:00:00Z'), ...extras });

describe('16D Prisma/composición con DOBLES, NO PostgreSQL real', () => {
  let corte: Date; let filas: Fila[]; let miembros: string[];
  let actual: { espacioId: string; visible: boolean; flag: boolean; version: number; existe: boolean; token: boolean };
  let duranteLectura: () => Promise<void>; let antesSnapshot: () => void;
  let txProyecto: jest.Mock; let txMiembros: jest.Mock; let count: jest.Mock; let txFilas: jest.Mock;
  let rootProyecto: jest.Mock; let rootFilas: jest.Mock; let rootMiembros: jest.Mock; let reloj: jest.Mock;
  let transaction: jest.Mock; let db: PrismaService; let tool: ProximosVencimientos;
  const args = { proyectoId: 'p1', ventana: 'HOY' };
  beforeEach(() => {
    corte = new Date('2026-11-29T15:00:00Z');
    filas = [fila('b', { responsableId: 'm1' }), fila('a', { tareaPadreId: 'b', estado: 'EN_CURSO' }),
      fila('z', { responsableId: 'ex', fechaLimite: new Date('2026-11-29T23:59:59.999Z') }),
      fila('hecha', { estado: 'HECHA' }), fila('sin', { fechaLimite: null }),
      fila('antes', { fechaLimite: new Date('2026-11-28T23:59:59.999Z') }),
      fila('despues', { fechaLimite: new Date('2026-11-30T00:00:00Z') })];
    miembros = ['actor', 'm1'];
    actual = { espacioId: 'e1', visible: true, flag: true, version: 0, existe: true, token: true };
    duranteLectura = async () => {}; antesSnapshot = () => {};
    let snapFilas: Fila[] = []; let snapMiembros: string[] = []; let snapActual = { ...actual };
    const contexto = (t: Fila, datos: Fila[]) => ({ id: t.id, proyectoId: t.proyectoId, tareaPadreId: t.tareaPadreId,
      tareaPadre: t.tareaPadreId === null ? null : (() => {
        const p = datos.find(p => p.id === t.tareaPadreId);
        return p ? { id: p.id, proyectoId: p.proyectoId, tareaPadreId: p.tareaPadreId } : null;
      })() });
    const proyecto = (state: typeof actual, ms: string[], where: Record<string, unknown>) =>
      state.visible && ms.includes('actor') && where.id === 'p1' && (!where.espacioId || where.espacioId === state.espacioId) ?
        { espacioId: state.espacioId, espacio: { asistenteActivo: state.flag } } : null;
    rootProyecto = jest.fn(async ({ where }) => proyecto(actual, miembros, where));
    txProyecto = jest.fn(async ({ where }) => proyecto(snapActual, snapMiembros, where));
    txMiembros = jest.fn(async ({ where }) => snapMiembros.filter(id => where.usuarioId.in.includes(id))
      .map(id => ({ usuario: { id, nombre: `Nombre ${id}` } })));
    rootMiembros = jest.fn(async ({ where }) => miembros.filter(id => where.usuarioId.in.includes(id) && where.espacioId === actual.espacioId)
      .map(usuarioId => ({ usuarioId })));
    // Interpreta intención de predicados; no simula garantías físicas/joins SQL.
    const seleccionar = (where: { proyectoId: string; estado: { not: string }; fechaLimite: { gte: Date; lt: Date } }) =>
      snapFilas.filter(t => t.proyectoId === where.proyectoId && t.estado !== where.estado.not && t.fechaLimite !== null &&
        t.fechaLimite >= where.fechaLimite.gte && t.fechaLimite < where.fechaLimite.lt);
    count = jest.fn(async ({ where }) => seleccionar(where).length);
    txFilas = jest.fn(async ({ where, select, orderBy, skip, take }) => {
      const seleccionadas = seleccionar(where);
      if (!select.titulo) return seleccionadas.map(t => contexto(t, snapFilas));
      expect(orderBy).toEqual([{ fechaLimite: 'asc' }, { id: 'asc' }]);
      return [...seleccionadas].sort((a, b) => a.fechaLimite!.getTime() - b.fechaLimite!.getTime() || a.id.localeCompare(b.id))
        .slice(skip, skip + take);
    });
    rootFilas = jest.fn(async ({ where }) => filas.filter(t => where.id.in.includes(t.id))
      .map(t => ({ ...contexto(t, filas), responsableId: t.responsableId })));
    reloj = jest.fn(async () => [{ corte }]);
    const tx = { proyecto: { findFirst: txProyecto }, membresia: { findMany: txMiembros },
      tarea: { count, findMany: txFilas }, $queryRaw: reloj };
    transaction = jest.fn(async fn => {
      antesSnapshot(); snapFilas = structuredClone(filas); snapMiembros = [...miembros]; snapActual = { ...actual };
      const r = await fn(tx); await duranteLectura(); return r;
    });
    db = { $transaction: transaction, proyecto: { findFirst: rootProyecto }, tarea: { findMany: rootFilas },
      membresia: { findMany: rootMiembros } } as unknown as PrismaService;
    const jwt = new JwtService({ secret: 'solo-doble-offline-16d' });
    const token = jwt.sign({ sub: 'actor', tokenVersion: 0 }, { expiresIn: 120 });
    const identidad = new JwtIdentidadAsistente(jwt, { buscarPorId: async () => actual.existe ?
      { id: 'actor', tokenVersion: actual.version } as UsuarioEntity : null }, () => actual.token ? token : undefined);
    tool = new ProximosVencimientos(new PrismaProximosVencimientosAsistente(db), identidad, new PrismaAccesoResumenProyecto(db));
  });

  it('predicado en count/testigos/página, orden, población y proyección autorizada', async () => {
    const r = await tool.ejecutar(args); expect(r.ok).toBe(true); if (!r.ok) throw new Error('inesperado');
    expect(r.datos.datos.map(t => t.id)).toEqual(['a', 'b', 'z']);
    expect(r.datos.meta).toEqual({ pagina: 1, tamanoPagina: 20, total: 3, totalPaginas: 1 });
    expect(r.datos.datos[0]!.tareaPadreId).toBe('b');
    expect(r.datos.datos[1]!.responsable).toEqual({ id: 'm1', nombre: 'Nombre m1' });
    expect(r.datos.datos[0]!.responsable).toBeNull(); expect(r.datos.datos[2]!.responsable).toBeNull();
    expect(JSON.stringify(r)).not.toMatch(/Nombre ex|responsableId|contextos|espacioId|email|descripcion/);
    const where = count.mock.calls[0][0].where;
    expect(where).toEqual({ proyectoId: 'p1', estado: { not: 'HECHA' }, fechaLimite: {
      not: null, gte: new Date('2026-11-29T00:00:00Z'), lt: new Date('2026-11-30T00:00:00Z') } });
    expect(txFilas.mock.calls.every(([arg]) => arg.where === where)).toBe(true);
    expect(transaction.mock.calls[0][1]).toEqual({ isolationLevel: 'RepeatableRead' });
    expect(txProyecto.mock.calls[0][0]).toEqual({ where: { id: 'p1', espacioId: 'e1', eliminadoEn: null,
      espacio: { membresias: { some: { usuarioId: 'actor' } } } },
    select: { espacioId: true, espacio: { select: { asistenteActivo: true } } } });
    expect(count.mock.invocationCallOrder[0]).toBeGreaterThan(txProyecto.mock.invocationCallOrder[0]!);
    expect(rootProyecto).toHaveBeenCalledTimes(2); expect(rootFilas).toHaveBeenCalledTimes(1);
    expect(rootFilas.mock.invocationCallOrder[0]).toBeGreaterThan(transaction.mock.invocationCallOrder[0]!);
    expect(reloj).toHaveBeenCalledTimes(1); expect(r.datos.calculadoEn).toBe(corte.toISOString());
    expect(txMiembros.mock.calls[0][0]).toEqual({ where: { espacioId: 'e1', usuarioId: { in: ['m1', 'ex'] } },
      select: { usuario: { select: { id: true, nombre: true } } } });
  });
  it.each(['HOY', 'ESTA_SEMANA', 'PROXIMOS_14_DIAS'])('límites exactos [desde,hasta) antes del count para %s', async ventana => {
    const limites = ventana === 'HOY' ? ['2026-11-29', '2026-11-30'] : ventana === 'ESTA_SEMANA' ?
      ['2026-11-23', '2026-11-30'] : ['2026-11-29', '2026-12-13'];
    const desde = new Date(`${limites[0]}T00:00:00Z`); const hasta = new Date(`${limites[1]}T00:00:00Z`);
    filas = [fila('antes', { fechaLimite: new Date(+desde - 1) }), fila('inicio', { fechaLimite: desde }),
      fila('ultimo', { fechaLimite: new Date(+hasta - 1) }), fila('fin', { fechaLimite: hasta }),
      fila('hecha', { estado: 'HECHA', fechaLimite: desde }), fila('sin', { fechaLimite: null })];
    const r = await tool.ejecutar({ ...args, ventana });
    expect(r.ok && r.datos.datos.map(t => t.id)).toEqual(['inicio', 'ultimo']);
    expect(r.ok && r.datos.meta.total).toBe(2);
    expect(r.ok && r.datos.ventana).toEqual({ tipo: ventana, zonaHoraria: 'UTC', desde: desde.toISOString(), hastaExclusivo: hasta.toISOString() });
  });
  it('RF15 local con mismo C: ventana UTC independiente; no comparar contra ahora ni forzar falso', async () => {
    corte = new Date('2026-11-29T15:00:00Z');
    const local = inicioDelDia(corte);
    if (process.env.TZ === 'America/New_York') expect(local.toISOString()).toBe('2026-11-29T05:00:00.000Z');
    filas = [fila('anterior', { fechaLimite: new Date(+local - 1) }), fila('local', { fechaLimite: local }),
      fila('horasAntesC', { fechaLimite: new Date(+corte - 1) })];
    const r = await tool.ejecutar(args); if (!r.ok) throw new Error('inesperado');
    for (const t of r.datos.datos) {
      expect(t.vencida).toBe(esVencida({ fechaLimite: new Date(t.fechaLimite), estado: t.estado }, corte));
      expect(new Date(t.fechaLimite) >= new Date('2026-11-29T00:00:00Z')).toBe(true);
    }
    expect(r.datos.datos.find(t => t.id === 'horasAntesC')!.vencida).toBe(false);
    if (+local !== +new Date('2026-11-29T00:00:00Z')) {
      expect(r.datos.datos.find(t => t.id === 'anterior')!.vencida).toBe(true);
      expect(r.datos.datos.find(t => t.id === 'local')!.vencida).toBe(false);
    }
    expect(r.datos.ventana.desde).toBe('2026-11-29T00:00:00.000Z'); expect(reloj).toHaveBeenCalledTimes(1);
  });
  it('semana incluye vencidas solo si su fecha está dentro, sin excluir padres por RF11', async () => {
    filas = [fila('vieja', { fechaLimite: new Date('2026-11-22T12:00:00Z') }),
      fila('padre', { fechaLimite: new Date('2026-11-23T12:00:00Z') }),
      fila('hija', { tareaPadreId: 'padre', fechaLimite: new Date('2026-11-24T12:00:00Z') })];
    const r = await tool.ejecutar({ ...args, ventana: 'ESTA_SEMANA' });
    expect(r.ok && r.datos.datos.map(t => [t.id, t.vencida])).toEqual([['padre', true], ['hija', true]]);
    expect(r.ok && r.datos.meta.total).toBe(2);
  });
  it('subtarea usa fecha/estado propios, padre HECHA fuera de ventana no la excluye', async () => {
    filas = [fila('padre', { estado: 'HECHA', fechaLimite: null }),
      fila('hija', { tareaPadreId: 'padre', estado: 'EN_CURSO' })];
    const r = await tool.ejecutar(args);
    expect(r.ok && r.datos.datos.map(t => [t.id, t.estado])).toEqual([['hija', 'EN_CURSO']]);
    expect(r.ok && r.datos.meta.total).toBe(1);
  });
  it.each([1, 2, 3, Number.MAX_VALUE])('página %s sin skip gigante conserva total y testigos fuera de página', async page => {
    const r = await tool.ejecutar({ ...args, page, pageSize: 2 }); if (!r.ok) throw new Error('inesperado');
    expect(r.datos.meta).toEqual({ pagina: page, tamanoPagina: 2, total: 3, totalPaginas: 2 });
    expect(r.datos.datos.map(t => t.id)).toEqual(page === 1 ? ['a', 'b'] : page === 2 ? ['z'] : []);
    expect(rootFilas.mock.calls[0][0].where.id.in.sort()).toEqual(['a', 'b', 'z']);
    if (page > 2) expect(txFilas).toHaveBeenCalledTimes(1);
  });
  it('vacío acreditado mantiene ventana y corte reales, no es error', async () => {
    filas = []; const r = await tool.ejecutar(args); if (!r.ok) throw new Error('inesperado');
    expect(r.datos.datos).toEqual([]); expect(r.datos.meta.total).toBe(0); expect(r.datos.meta.totalPaginas).toBe(0);
    expect(r.datos.calculadoEn).toBe(corte.toISOString()); expect(r.datos.ventana.tipo).toBe('HOY');
  });
  it.each(['invisible', 'membresia', 'flag'])('guarda inicial %s antes del count', async cambio => {
    if (cambio === 'invisible') actual.visible = false;
    if (cambio === 'membresia') miembros = [];
    if (cambio === 'flag') actual.flag = false;
    expect(await tool.ejecutar(args)).toMatchObject({ ok: false, error: { tipo: cambio === 'flag' ? 'NO_PERMITIDO' : 'NO_ENCONTRADO' } });
    expect(transaction).not.toHaveBeenCalled(); expect(count).not.toHaveBeenCalled();
  });
  it.each(['scope', 'membresia', 'flag'])('cambio %s antes de snapshot impide contar', async cambio => {
    antesSnapshot = () => {
      if (cambio === 'scope') actual.espacioId = 'e2';
      if (cambio === 'membresia') miembros = [];
      if (cambio === 'flag') actual.flag = false;
    };
    expect(await tool.ejecutar(args)).toMatchObject({ ok: false, error: { tipo: cambio === 'flag' ? 'NO_PERMITIDO' : 'NO_ENCONTRADO' } });
    expect(count).not.toHaveBeenCalled();
  });
  it('otro proyecto/espacio no cuenta; archivados/Bandeja consultables por ID, sin ProyectoMiembro adicional', async () => {
    filas.push(fila('ajena', { proyectoId: 'p2', responsableId: 'ajeno' }));
    const r = await tool.ejecutar(args); expect(r.ok && r.datos.meta.total).toBe(3); expect(JSON.stringify(r)).not.toContain('ajena');
    expect(await tool.ejecutar({ ...args, proyectoId: 'p2' })).toMatchObject({ ok: false, error: { tipo: 'NO_ENCONTRADO' } });
    expect(txProyecto.mock.calls[0][0].where).not.toHaveProperty('archivado');
    expect(txProyecto.mock.calls[0][0].where).not.toHaveProperty('esBandejaDeEntrada');
    expect(txProyecto.mock.calls[0][0].where).not.toHaveProperty('miembros');
  });
  it.each(['padre-ajeno', 'padre-ausente', 'padre-subtarea'])('snapshot inconsistente %s falla cerrado', async caso => {
    if (caso === 'padre-ajeno') filas[0]!.proyectoId = 'p2';
    if (caso === 'padre-ausente') filas = filas.filter(t => t.id !== 'b');
    if (caso === 'padre-subtarea') filas[0]!.tareaPadreId = 'z';
    expect(await tool.ejecutar(args)).toMatchObject({ ok: false, error: { tipo: 'NO_ENCONTRADO' } });
  });
  it.each(['tokenVersion', 'credencial', 'usuarioEliminado', 'membresia', 'flag', 'proyectoMovido', 'proyectoEliminado',
    'tareaMovida', 'tareaEliminada', 'padreMovido', 'padreCambiado', 'padreSubtarea', 'responsableRevocado', 'responsableCambiado'])('revocación ASÍNCRONA %s descarta TODO', async cambio => {
    filas.find(t => t.id === 'a')!.responsableId = 'm1';
    let liberar!: () => void; let empezar!: () => void;
    const espera = new Promise<void>(r => { liberar = r; }); const iniciado = new Promise<void>(r => { empezar = r; });
    duranteLectura = async () => { empezar(); await espera; };
    const pendiente = tool.ejecutar({ ...args, pageSize: 1 }); await iniciado;
    if (cambio === 'tokenVersion') actual.version++;
    if (cambio === 'credencial') actual.token = false;
    if (cambio === 'usuarioEliminado') actual.existe = false;
    if (cambio === 'membresia') miembros = miembros.filter(id => id !== 'actor');
    if (cambio === 'flag') actual.flag = false;
    if (cambio === 'proyectoMovido') actual.espacioId = 'e2';
    if (cambio === 'proyectoEliminado') actual.visible = false;
    if (cambio === 'tareaMovida') filas.find(t => t.id === 'z')!.proyectoId = 'p2';
    if (cambio === 'tareaEliminada') filas = filas.filter(t => t.id !== 'z');
    if (cambio === 'padreMovido') filas.find(t => t.id === 'b')!.proyectoId = 'p2';
    if (cambio === 'padreCambiado') filas.find(t => t.id === 'a')!.tareaPadreId = null;
    if (cambio === 'padreSubtarea') filas.find(t => t.id === 'b')!.tareaPadreId = 'z';
    if (cambio === 'responsableRevocado') miembros = miembros.filter(id => id !== 'm1');
    if (cambio === 'responsableCambiado') filas.find(t => t.id === 'a')!.responsableId = null;
    liberar(); const r = await pendiente;
    const tipo = ['tokenVersion', 'credencial', 'usuarioEliminado'].includes(cambio) ? 'NO_AUTENTICADO' : cambio === 'flag' ? 'NO_PERMITIDO' : 'NO_ENCONTRADO';
    expect(r).toMatchObject({ ok: false, error: { tipo } }); expect(r).not.toHaveProperty('datos');
    expect(JSON.stringify(r)).not.toMatch(/Nombre|ventana|calculadoEn|total/);
  });
  it('padre fuera de ventana sigue revalidado por relación y no se añade al total', async () => {
    filas.find(t => t.id === 'b')!.fechaLimite = null;
    duranteLectura = async () => { await Promise.resolve(); filas.find(t => t.id === 'b')!.proyectoId = 'p2'; };
    expect(await tool.ejecutar(args)).toMatchObject({ ok: false, error: { tipo: 'NO_ENCONTRADO' } });
    expect(count.mock.results).toHaveLength(1);
    expect(rootFilas.mock.calls[0][0].where.id.in.sort()).toEqual(['a', 'z']);
    expect(rootFilas.mock.calls[0][0].select.tareaPadre).toEqual({ select: { id: true, proyectoId: true, tareaPadreId: true } });
  });
  it('movimiento contado fuera de página descarta incluso página vacía', async () => {
    duranteLectura = async () => { await Promise.resolve(); filas.find(t => t.id === 'z')!.proyectoId = 'p2'; };
    expect(await tool.ejecutar({ ...args, page: 100 })).toMatchObject({ ok: false, error: { tipo: 'NO_ENCONTRADO' } });
  });
  it('invisible y flag false no enumera restricción', async () => {
    actual.visible = false; actual.flag = false;
    expect(await tool.ejecutar(args)).toMatchObject({ ok: false, error: { tipo: 'NO_ENCONTRADO' } });
    expect(transaction).not.toHaveBeenCalled();
  });
  it.each(['count', 'testigos', 'página', 'miembros', 'finalFilas', 'finalMiembros', 'reloj'])('BD inaccesible %s no fabrica null/vacío/cero', async etapa => {
    const error = new Prisma.PrismaClientKnownRequestError('SQL sensible', { code: 'P1001', clientVersion: 'doble' });
    if (etapa === 'count') count.mockRejectedValueOnce(error);
    if (etapa === 'testigos') txFilas.mockRejectedValueOnce(error);
    if (etapa === 'página') txFilas.mockResolvedValueOnce(['a', 'b', 'z'].map(id => ({ id, proyectoId: 'p1', tareaPadreId: null, tareaPadre: null }))).mockRejectedValueOnce(error);
    if (etapa === 'miembros') txMiembros.mockRejectedValueOnce(error);
    if (etapa === 'finalFilas') rootFilas.mockRejectedValueOnce(error);
    if (etapa === 'finalMiembros') rootMiembros.mockRejectedValueOnce(error);
    if (etapa === 'reloj') reloj.mockRejectedValueOnce(error);
    expect(await tool.ejecutar(args)).toEqual({ ok: false, error: { tipo: 'NO_DISPONIBLE', mensaje: 'Servicio no disponible' } });
  });
  it.each([{ valor: [] }, { valor: [{ corte: new Date(NaN) }] }])('reloj ausente/inválido falla sin usar reloj alternativo %#', async ({ valor }) => {
    reloj.mockResolvedValueOnce(valor);
    expect(await tool.ejecutar(args)).toMatchObject({ ok: false, error: { tipo: 'INTERNO' } }); expect(count).not.toHaveBeenCalled();
  });
  it('count inconsistente falla cerrado', async () => {
    count.mockResolvedValueOnce(20);
    expect(await tool.ejecutar(args)).toMatchObject({ ok: false, error: { tipo: 'NO_ENCONTRADO' } });
  });
  it.each([{ fechaLimite: null }, { estado: 'HECHA' }])('fila imposible no se oculta después de paginar %#', async extras => {
    txFilas.mockResolvedValueOnce(['a', 'b', 'z'].map(id => ({ id, proyectoId: 'p1', tareaPadreId: null, tareaPadre: null })))
      .mockResolvedValueOnce([fila('erronea', extras as Partial<Fila>)]);
    expect(await tool.ejecutar(args)).toMatchObject({ ok: false, error: { tipo: 'INTERNO' } });
  });
  it('superficie BD solo lectura sin métricas/historial/contadores ni escrituras', async () => {
    expect((await tool.ejecutar(args)).ok).toBe(true);
    expect(Object.keys(db).sort()).toEqual(['$transaction', 'membresia', 'proyecto', 'tarea'].sort());
  });
});
