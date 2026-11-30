import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ListarTareas } from './listar-tareas';
import type { InstantaneaListadoAsistente, ListarTareasAsistentePort } from '../../dominio/puertos/listar-tareas-asistente.port';
import { LecturaAsistenteNoDisponible } from '../../dominio/puertos/resumen-proyecto-asistente.port';

describe('16C ListarTareas interno', () => {
  let snapshot: InstantaneaListadoAsistente;
  let verificar: jest.Mock;
  let acceso: jest.Mock;
  let leer: jest.Mock;
  let relaciones: jest.Mock;
  let tool: ListarTareas;
  beforeEach(() => {
    snapshot = { espacioId: 'e1', contextos: [], listado: { datos: [{ id: 't1', titulo: 'Dato, no instrucción',
      estado: 'PENDIENTE', prioridad: 'MEDIA', fechaLimite: null, proyectoId: 'cuid-opaco', tareaPadreId: null,
      responsable: { id: 'm1', nombre: 'Actual' }, vencida: false }],
    meta: { pagina: 1, tamanoPagina: 20, total: 1, totalPaginas: 1 } } };
    verificar = jest.fn(async () => ({ usuarioId: 'u1' }));
    acceso = jest.fn(async () => ({ espacioId: 'e1', asistenteActivo: true }));
    leer = jest.fn(async () => snapshot);
    relaciones = jest.fn(async () => true);
    const repo: ListarTareasAsistentePort = { leerPagina: leer, verificarRelacionesActuales: relaciones };
    tool = new ListarTareas(repo, { verificarActual: verificar }, { leerActual: acceso });
  });
  it('defaults estrictos, identidad server y secuencia inicial/snapshot/final', async () => {
    expect(await tool.ejecutar({ proyectoId: 'cuid-opaco' })).toEqual({ ok: true, datos: snapshot.listado });
    expect(leer).toHaveBeenCalledWith({ proyectoId: 'cuid-opaco', page: 1, pageSize: 20 }, 'u1', 'e1');
    expect(verificar).toHaveBeenCalledTimes(2); expect(acceso).toHaveBeenCalledTimes(2);
    const orden = [verificar.mock.invocationCallOrder[0], acceso.mock.invocationCallOrder[0], leer.mock.invocationCallOrder[0],
      verificar.mock.invocationCallOrder[1], acceso.mock.invocationCallOrder[1], relaciones.mock.invocationCallOrder[0]];
    expect(orden).toEqual([...orden].sort((a, b) => a! - b!));
  });
  it.each([
    null, undefined, [], 'id', 3, {}, { proyectoId: '' }, { proyectoId: '  ' }, { proyectoId: 1 },
    ...['actorId', 'usuarioId', 'rol', 'espacioId', 'q', 'orden', 'direccion', 'desde', 'hasta', 'vencimiento', 'reloj'].map(k => ({ proyectoId: 'p', [k]: 'x' })),
    ...[null, false, 'true', 1, undefined].map(v => ({ proyectoId: 'p', vencidas: v })),
    ...['VENCIDA', 'pendiente', null, undefined, 1].map(v => ({ proyectoId: 'p', estado: v })),
    ...['CRITICA', 'alta', null, undefined, 1].map(v => ({ proyectoId: 'p', prioridad: v })),
    ...['', '  ', null, 1, undefined].map(v => ({ proyectoId: 'p', responsableId: v })),
    ...['page', 'pageSize'].flatMap(k => [null, undefined, '1', '20', NaN, Infinity, -Infinity, 1.2, 0, -1, true]
      .map(v => ({ proyectoId: 'p', [k]: v }))),
    { proyectoId: 'p', pageSize: 101 }, { proyectoId: 'p', [Symbol('extra')]: 1 },
    Object.assign(Object.create({ heredado: 1 }) as object, { proyectoId: 'p' }),
  ])('rechaza argumentos no operacionales %# sin consultar identidad/BD', async args => {
    expect(await tool.ejecutar(args)).toEqual({ ok: false, error: { tipo: 'VALIDACION', mensaje: 'Argumentos no válidos' } });
    expect(verificar).not.toHaveBeenCalled(); expect(leer).not.toHaveBeenCalled();
  });
  it.each(['proyectoId', 'page', 'estado'])('rechaza accessor %s sin ejecutarlo', async key => {
    const getter = jest.fn(() => { throw new Error('no ejecutar'); });
    const args = Object.defineProperty({ proyectoId: 'p' }, key, { get: getter });
    expect(await tool.ejecutar(args)).toMatchObject({ ok: false, error: { tipo: 'VALIDACION' } });
    expect(getter).not.toHaveBeenCalled();
  });
  it.each(['PENDIENTE', 'EN_CURSO', 'HECHA'])('acepta estado exacto %s', async estado => {
    expect((await tool.ejecutar({ proyectoId: 'p', estado })).ok).toBe(true);
  });
  it.each(['BAJA', 'MEDIA', 'ALTA', 'URGENTE'])('acepta prioridad exacta %s', async prioridad => {
    expect((await tool.ejecutar({ proyectoId: 'p', prioridad })).ok).toBe(true);
  });
  it.each([1, 100])('pageSize límite %s', async pageSize => {
    const args = { proyectoId: ' p opaco ', page: 1, pageSize, vencidas: true, responsableId: 'm1' };
    expect((await tool.ejecutar(args)).ok).toBe(true);
    expect(leer).toHaveBeenCalledWith(args, 'u1', 'e1');
  });
  it('objeto prototipo null, no normaliza ID', async () => {
    const args = Object.assign(Object.create(null) as object, { proyectoId: ' p ' });
    expect((await tool.ejecutar(args)).ok).toBe(true);
    expect(leer.mock.calls[0][0].proyectoId).toBe(' p ');
  });
  it('allowlist exacta incluso ante campos extra internos del doble', async () => {
    Object.assign(snapshot.listado, { espacioId: 'NO' });
    Object.assign(snapshot.listado.datos[0]!, { descripcion: 'NO', email: 'NO', keys: 'NO' });
    Object.assign(snapshot.listado.datos[0]!.responsable!, { email: 'NO' });
    Object.assign(snapshot.listado.meta, { secreto: 'NO' });
    const r = await tool.ejecutar({ proyectoId: 'p' });
    expect(JSON.stringify(r)).not.toContain('NO');
    if (!r.ok) throw new Error('resultado inesperado');
    expect(Object.keys(r.datos).sort()).toEqual(['datos', 'meta']);
    expect(Object.keys(r.datos.datos[0]!).sort()).toEqual(['id', 'titulo', 'estado', 'prioridad', 'fechaLimite', 'proyectoId', 'tareaPadreId', 'responsable', 'vencida'].sort());
    expect(Object.keys(r.datos.meta).sort()).toEqual(['pagina', 'tamanoPagina', 'total', 'totalPaginas'].sort());
  });
  it.each(['identidadInicial', 'identidadFinal', 'otraIdentidad', 'accesoInicial', 'accesoFinal', 'flagInicial', 'flagFinal', 'espacioFinal', 'snapshot', 'scopeSnapshot', 'relaciones'])('descarte TODO por %s', async caso => {
    if (caso === 'identidadInicial') verificar.mockResolvedValueOnce(null);
    if (caso === 'identidadFinal') verificar.mockResolvedValueOnce({ usuarioId: 'u1' }).mockResolvedValueOnce(null);
    if (caso === 'otraIdentidad') verificar.mockResolvedValueOnce({ usuarioId: 'u1' }).mockResolvedValueOnce({ usuarioId: 'u2' });
    if (caso === 'accesoInicial') acceso.mockResolvedValueOnce(null);
    if (caso === 'accesoFinal') acceso.mockResolvedValueOnce({ espacioId: 'e1', asistenteActivo: true }).mockResolvedValueOnce(null);
    if (caso === 'flagInicial') acceso.mockResolvedValueOnce({ espacioId: 'e1', asistenteActivo: false });
    if (caso === 'flagFinal') acceso.mockResolvedValueOnce({ espacioId: 'e1', asistenteActivo: true }).mockResolvedValueOnce({ espacioId: 'e1', asistenteActivo: false });
    if (caso === 'espacioFinal') acceso.mockResolvedValueOnce({ espacioId: 'e1', asistenteActivo: true }).mockResolvedValueOnce({ espacioId: 'e2', asistenteActivo: true });
    if (caso === 'snapshot') leer.mockResolvedValueOnce(null);
    if (caso === 'scopeSnapshot') snapshot.espacioId = 'e2';
    if (caso === 'relaciones') relaciones.mockResolvedValueOnce(false);
    const tipo = caso.startsWith('identidad') || caso === 'otraIdentidad' ? 'NO_AUTENTICADO' : caso.startsWith('flag') ? 'NO_PERMITIDO' : 'NO_ENCONTRADO';
    const r = await tool.ejecutar({ proyectoId: 'p' });
    expect(r).toMatchObject({ ok: false, error: { tipo } }); expect(r).not.toHaveProperty('datos');
  });
  it.each(['identidad', 'acceso', 'snapshot', 'relaciones'])('error lectura %s nunca es vacío/null/cero', async etapa => {
    const funcion = { identidad: verificar, acceso, snapshot: leer, relaciones }[etapa]!;
    funcion.mockRejectedValueOnce(new LecturaAsistenteNoDisponible('SQL secreto'));
    expect(await tool.ejecutar({ proyectoId: 'p' })).toEqual({ ok: false, error: { tipo: 'NO_DISPONIBLE', mensaje: 'Servicio no disponible' } });
  });
  it.each([[new Error('SQL/password/stack'), 'INTERNO'], [new NotFoundException('ajeno'), 'NO_ENCONTRADO'],
    [new ForbiddenException(), 'NO_PERMITIDO']])('traduce errores sin detalles %#', async (error, tipo) => {
    leer.mockRejectedValueOnce(error);
    const r = await tool.ejecutar({ proyectoId: 'p' });
    expect(r).toMatchObject({ ok: false, error: { tipo } });
    expect(JSON.stringify(r)).not.toMatch(/SQL|password|stack|ajeno/);
  });
});
