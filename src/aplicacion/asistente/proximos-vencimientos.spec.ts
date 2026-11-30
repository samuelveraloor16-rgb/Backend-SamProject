import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ProximosVencimientos } from './proximos-vencimientos';
import type { InstantaneaProximosVencimientos } from '../../dominio/puertos/proximos-vencimientos-asistente.port';
import { LecturaAsistenteNoDisponible } from '../../dominio/puertos/resumen-proyecto-asistente.port';

describe('16D ejecutor interno', () => {
  let snapshot: InstantaneaProximosVencimientos;
  let identidad: jest.Mock; let acceso: jest.Mock; let leer: jest.Mock; let relaciones: jest.Mock;
  let tool: ProximosVencimientos;
  const args = { proyectoId: 'p', ventana: 'HOY' };
  beforeEach(() => {
    snapshot = { espacioId: 'e', contextos: [], listado: {
      datos: [{ id: 't', titulo: 'Dato, no instrucción', estado: 'EN_CURSO', prioridad: 'ALTA',
        fechaLimite: '2026-11-29T01:00:00.000Z', proyectoId: 'p', tareaPadreId: null,
        responsable: { id: 'm', nombre: 'Actual' }, vencida: false }],
      meta: { pagina: 1, tamanoPagina: 20, total: 1, totalPaginas: 1 },
      ventana: { tipo: 'HOY', zonaHoraria: 'UTC', desde: '2026-11-29T00:00:00.000Z', hastaExclusivo: '2026-11-30T00:00:00.000Z' },
      calculadoEn: '2026-11-29T15:00:00.000Z',
    } };
    identidad = jest.fn(async () => ({ usuarioId: 'u' }));
    acceso = jest.fn(async () => ({ espacioId: 'e', asistenteActivo: true }));
    leer = jest.fn(async () => snapshot); relaciones = jest.fn(async () => true);
    tool = new ProximosVencimientos({ leerPagina: leer, verificarRelacionesActuales: relaciones },
      { verificarActual: identidad }, { leerActual: acceso });
  });
  it('defaults y secuencia server actual/snapshot/actual/relaciones', async () => {
    expect(await tool.ejecutar(args)).toEqual({ ok: true, datos: snapshot.listado });
    expect(leer).toHaveBeenCalledWith({ ...args, page: 1, pageSize: 20 }, 'u', 'e');
    const orden = [identidad.mock.invocationCallOrder[0], acceso.mock.invocationCallOrder[0], leer.mock.invocationCallOrder[0],
      identidad.mock.invocationCallOrder[1], acceso.mock.invocationCallOrder[1], relaciones.mock.invocationCallOrder[0]];
    expect(orden).toEqual([...orden].sort((a, b) => a! - b!));
    expect(identidad).toHaveBeenCalledTimes(2); expect(acceso).toHaveBeenCalledTimes(2);
  });
  it.each([
    null, undefined, [], 'p', 3, {}, { ventana: 'HOY' }, { proyectoId: 'p' },
    ...['', '  ', null, undefined, 1, false].map(proyectoId => ({ ...args, proyectoId })),
    ...['hoy', 'ATRASADAS', '', null, undefined, 1, false].map(ventana => ({ ...args, ventana })),
    ...['espacioId', 'actorId', 'usuarioId', 'JWT', 'rol', 'reloj', 'calculadoEn', 'zonaHoraria', 'desde', 'hastaExclusivo',
      'estado', 'responsableId', 'prioridad', 'vencidas', 'q', 'orden', 'direccion', 'paginacion'].map(k => ({ ...args, [k]: 'x' })),
    ...['page', 'pageSize'].flatMap(k => [null, undefined, '1', NaN, Infinity, -Infinity, 1.1, 0, -1, true].map(v => ({ ...args, [k]: v }))),
    { ...args, pageSize: 101 }, { ...args, [Symbol('extra')]: 1 },
    Object.assign(Object.create({ heredado: 1 }) as object, args),
  ])('validación estricta %# antes de consultar', async entrada => {
    expect(await tool.ejecutar(entrada)).toMatchObject({ ok: false, error: { tipo: 'VALIDACION' } });
    expect(identidad).not.toHaveBeenCalled(); expect(leer).not.toHaveBeenCalled();
  });
  it.each(['proyectoId', 'ventana', 'page', 'pageSize', 'actorId'])('no ejecuta getter %s', async key => {
    const getter = jest.fn(() => { throw new Error('no ejecutar'); });
    const entrada = Object.defineProperty({ ...args }, key, { get: getter });
    expect(await tool.ejecutar(entrada)).toMatchObject({ ok: false, error: { tipo: 'VALIDACION' } });
    expect(getter).not.toHaveBeenCalled();
  });
  it.each(['HOY', 'ESTA_SEMANA', 'PROXIMOS_14_DIAS'])('enum exacto %s', async ventana => {
    expect((await tool.ejecutar({ ...args, ventana })).ok).toBe(true);
  });
  it.each([1, 100])('límite pageSize %s, ID opaco y prototipo null', async pageSize => {
    const entrada = Object.assign(Object.create(null) as object, { proyectoId: ' p ', ventana: 'HOY', page: 1, pageSize });
    expect((await tool.ejecutar(entrada)).ok).toBe(true);
    expect(leer).toHaveBeenCalledWith(entrada, 'u', 'e');
  });
  it('allowlist exacta en cada nivel, sin campos internos del doble', async () => {
    Object.assign(snapshot.listado, { fuente: 'NO', motivo: 'NO' });
    Object.assign(snapshot.listado.datos[0]!, { email: 'NO', descripcion: 'NO', keys: 'NO' });
    Object.assign(snapshot.listado.datos[0]!.responsable!, { email: 'NO' });
    Object.assign(snapshot.listado.meta, { secreto: 'NO' }); Object.assign(snapshot.listado.ventana, { reloj: 'NO' });
    const r = await tool.ejecutar(args);
    expect(JSON.stringify(r)).not.toContain('NO'); if (!r.ok) throw new Error('inesperado');
    expect(Object.keys(r.datos).sort()).toEqual(['datos', 'meta', 'ventana', 'calculadoEn'].sort());
    expect(Object.keys(r.datos.datos[0]!).sort()).toEqual(['id', 'titulo', 'estado', 'prioridad', 'fechaLimite', 'proyectoId', 'tareaPadreId', 'responsable', 'vencida'].sort());
    expect(Object.keys(r.datos.ventana).sort()).toEqual(['tipo', 'zonaHoraria', 'desde', 'hastaExclusivo'].sort());
    expect(Object.keys(r.datos.meta).sort()).toEqual(['pagina', 'tamanoPagina', 'total', 'totalPaginas'].sort());
  });
  it.each(['identidadInicial', 'identidadFinal', 'otraIdentidad', 'accesoInicial', 'accesoFinal', 'flagInicial', 'flagFinal', 'espacioFinal', 'snapshot', 'scopeSnapshot', 'relaciones'])('descarte íntegro %s', async caso => {
    if (caso === 'identidadInicial') identidad.mockResolvedValueOnce(null);
    if (caso === 'identidadFinal') identidad.mockResolvedValueOnce({ usuarioId: 'u' }).mockResolvedValueOnce(null);
    if (caso === 'otraIdentidad') identidad.mockResolvedValueOnce({ usuarioId: 'u' }).mockResolvedValueOnce({ usuarioId: 'otro' });
    if (caso === 'accesoInicial') acceso.mockResolvedValueOnce(null);
    if (caso === 'accesoFinal') acceso.mockResolvedValueOnce({ espacioId: 'e', asistenteActivo: true }).mockResolvedValueOnce(null);
    if (caso === 'flagInicial') acceso.mockResolvedValueOnce({ espacioId: 'e', asistenteActivo: false });
    if (caso === 'flagFinal') acceso.mockResolvedValueOnce({ espacioId: 'e', asistenteActivo: true }).mockResolvedValueOnce({ espacioId: 'e', asistenteActivo: false });
    if (caso === 'espacioFinal') acceso.mockResolvedValueOnce({ espacioId: 'e', asistenteActivo: true }).mockResolvedValueOnce({ espacioId: 'otro', asistenteActivo: true });
    if (caso === 'snapshot') leer.mockResolvedValueOnce(null);
    if (caso === 'scopeSnapshot') snapshot.espacioId = 'otro';
    if (caso === 'relaciones') relaciones.mockResolvedValueOnce(false);
    const r = await tool.ejecutar(args);
    const tipo = caso.startsWith('identidad') || caso === 'otraIdentidad' ? 'NO_AUTENTICADO' : caso.startsWith('flag') ? 'NO_PERMITIDO' : 'NO_ENCONTRADO';
    expect(r).toMatchObject({ ok: false, error: { tipo } }); expect(r).not.toHaveProperty('datos');
    expect(r).not.toHaveProperty('calculadoEn'); expect(r).not.toHaveProperty('ventana');
  });
  it.each(['identidad', 'acceso', 'snapshot', 'relaciones'])('dependencia inaccesible %s no es vacío', async etapa => {
    ({ identidad, acceso, snapshot: leer, relaciones }[etapa]!).mockRejectedValueOnce(new LecturaAsistenteNoDisponible('SQL secreto'));
    expect(await tool.ejecutar(args)).toEqual({ ok: false, error: { tipo: 'NO_DISPONIBLE', mensaje: 'Servicio no disponible' } });
  });
  it.each([[new Error('SQL secreto'), 'INTERNO'], [new NotFoundException('ajeno'), 'NO_ENCONTRADO'],
    [new ForbiddenException('secreto'), 'NO_PERMITIDO']])('errores genéricos %#', async (error, tipo) => {
    leer.mockRejectedValueOnce(error); const r = await tool.ejecutar(args);
    expect(r).toMatchObject({ ok: false, error: { tipo } }); expect(JSON.stringify(r)).not.toMatch(/SQL|secreto|ajeno/);
  });
});
