import { doblesConsultas, espacioFila, fechaCorte, usuarioFila } from './dobles-consultas-global';

const corte = () => ({ limite: 2, corte: new Date(fechaCorte), despues: null, idExacto: null });
describe('Prisma consultas globales — SOLO dobles, sin BD', () => {
  it('stock con3 agregaciones RepeatableRead, reloj BD inyectado y particiones Bandeja separadas', async () => {
    const d = doblesConsultas();
    const t = await d.consultas.enInstantanea(tx => tx.resumen());
    expect(t).toEqual({ usuariosRegistrados: 9, espaciosExistentes: 5, espaciosPersonales: 2, espaciosEquipo: 3,
      proyectosActivos: 7, proyectosArchivados: 2, bandejasExistentes: 6, bandejasActivas: 5, bandejasArchivadas: 1 });
    expect(d.cliente.$transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: 'RepeatableRead' });
    expect(d.reloj.ahora).toHaveBeenCalledWith(d.tx);
    expect(d.tx.usuario.count).toHaveBeenCalledWith({ where: { creadoEn: { lte: fechaCorte } } });
    expect(d.tx.espacioDeTrabajo.groupBy).toHaveBeenCalledWith({ by: ['esPersonal'], where: { creadoEn: { lte: fechaCorte } }, _count: { _all: true } });
    expect(d.tx.proyecto.groupBy).toHaveBeenCalledWith({ by: ['archivado', 'esBandejaDeEntrada'],
      where: { eliminadoEn: null, creadoEn: { lte: fechaCorte } }, _count: { _all: true } });
    expect(d.tx.usuario.findMany).not.toHaveBeenCalled();
    expect(d.tx.espacioDeTrabajo.findMany).not.toHaveBeenCalled();
    expect(d.tx.$queryRaw).not.toHaveBeenCalled(); expect(d.tx.$executeRaw).not.toHaveBeenCalled();
    expect(d.tx.operadorGlobal.findMany).not.toHaveBeenCalled(); expect(d.tx.tarea.findMany).not.toHaveBeenCalled();
  });

  it('particiones vacías producen0 solo después de consultas exitosas', async () => {
    const d = doblesConsultas();
    d.tx.usuario.count.mockResolvedValue(0); d.tx.espacioDeTrabajo.groupBy.mockResolvedValue([]); d.tx.proyecto.groupBy.mockResolvedValue([]);
    expect(await d.consultas.enInstantanea(tx => tx.resumen())).toEqual({ usuariosRegistrados: 0, espaciosExistentes: 0,
      espaciosPersonales: 0, espaciosEquipo: 0, proyectosActivos: 0, proyectosArchivados: 0, bandejasExistentes: 0, bandejasActivas: 0, bandejasArchivadas: 0 });
  });

  it('usuarios select mínimo, paginación limit+1, orden fijo y mapping sin PII/spreads', async () => {
    const d = doblesConsultas();
    const p = await d.consultas.enInstantanea(tx => tx.usuarios(corte()));
    expect(d.tx.usuario.findMany).toHaveBeenCalledWith({ where: { creadoEn: { lte: fechaCorte } },
      orderBy: [{ creadoEn: 'asc' }, { id: 'asc' }], take: 3,
      select: { id: true, creadoEn: true, email: true, _count: { select: { membresias: true } } } });
    expect(p.datos).toEqual(['a', 'b'].map(id => ({ referencia: `ref-prueba-USUARIO-${id}`, emailMascarado: '***@***', totalEspacios: 3 })));
    expect(p.siguiente).toEqual({ id: 'b', creadoEn: usuarioFila('b').creadoEn });
    expect(d.minimizacion.emailMascarado).toHaveBeenCalledTimes(2); // centinela no procesado
    expect(JSON.stringify(p.datos)).not.toMatch(/sintetico.invalid|password|token|nombre|creadoEn|NO_EXPORTAR/);
  });

  it('keyset lexicográfico no depende de supervivencia del ancla; referencia indexable y corte obligatorio', async () => {
    const d = doblesConsultas();
    const despues = { id: 'b', creadoEn: usuarioFila('b').creadoEn };
    await d.consultas.enInstantanea(tx => tx.usuarios({ ...corte(), idExacto: 'x', despues }));
    expect(d.tx.usuario.findMany.mock.calls[0]?.[0]).toMatchObject({
      where: { id: 'x', creadoEn: { lte: fechaCorte }, OR: [
        { creadoEn: { gt: despues.creadoEn } }, { creadoEn: despues.creadoEn, id: { gt: 'b' } },
      ] }, orderBy: [{ creadoEn: 'asc' }, { id: 'asc' }], take: 3,
    });
    expect(d.tx.usuario.findMany.mock.calls[0]?.[0]).not.toHaveProperty('skip');
    expect(d.tx.usuario.findMany.mock.calls[0]?.[0]).not.toHaveProperty('cursor');
  });

  it('espacios: solo flags/conteos, filtro false preservado y una agregación por página, no N+1', async () => {
    const d = doblesConsultas();
    d.tx.proyecto.groupBy.mockResolvedValue([
      { archivado: false, esBandejaDeEntrada: false, espacioId: 'a', _count: { _all: 8 } },
      { archivado: false, esBandejaDeEntrada: true, espacioId: 'a', _count: { _all: 2 } },
    ]);
    const p = await d.consultas.enInstantanea(tx => tx.espacios(corte(), false));
    expect(d.tx.espacioDeTrabajo.findMany).toHaveBeenCalledWith({ where: { creadoEn: { lte: fechaCorte }, esPersonal: false },
      orderBy: [{ creadoEn: 'asc' }, { id: 'asc' }], take: 3,
      select: { id: true, creadoEn: true, esPersonal: true, _count: { select: { membresias: true } } } });
    expect(d.tx.proyecto.groupBy).toHaveBeenCalledTimes(1);
    expect(d.tx.proyecto.groupBy).toHaveBeenCalledWith({ by: ['espacioId', 'esBandejaDeEntrada'],
      where: { espacioId: { in: ['a', 'b'] }, eliminadoEn: null }, _count: { _all: true } });
    expect(p.datos).toEqual([
      { referencia: 'ref-prueba-ESPACIO-a', esPersonal: false, totalMiembros: 4, totalProyectosOrdinarios: 8, totalBandejas: 2 },
      { referencia: 'ref-prueba-ESPACIO-b', esPersonal: true, totalMiembros: 4, totalProyectosOrdinarios: 0, totalBandejas: 0 },
    ]);
    expect(JSON.stringify(p.datos)).not.toMatch(/nombre|email|creadoEn|NO_EXPORTAR/);
  });

  it('página vacía no consulta proyectos y página exacta no tiene continuación', async () => {
    const d = doblesConsultas(); d.tx.espacioDeTrabajo.findMany.mockResolvedValue([]);
    expect(await d.consultas.enInstantanea(tx => tx.espacios(corte(), null))).toEqual({ datos: [], siguiente: null });
    expect(d.tx.proyecto.groupBy).not.toHaveBeenCalled();
    d.tx.espacioDeTrabajo.findMany.mockResolvedValue([espacioFila('a'), espacioFila('b')]);
    expect((await d.consultas.enInstantanea(tx => tx.espacios(corte(), null))).siguiente).toBeNull();
  });

  it('página100 solo solicita101 filas y agrega sobre100 IDs como máximo', async () => {
    const d = doblesConsultas();
    d.tx.espacioDeTrabajo.findMany.mockResolvedValue(Array.from({ length: 101 }, (_, i) => espacioFila(`id-${i}`)));
    const p = await d.consultas.enInstantanea(tx => tx.espacios({ ...corte(), limite: 100 }, null));
    expect(p.datos).toHaveLength(100);
    expect(d.tx.espacioDeTrabajo.findMany.mock.calls[0]?.[0]).toMatchObject({ take: 101 });
    expect(d.tx.proyecto.groupBy.mock.calls[0]?.[0]).toMatchObject({ where: { espacioId: { in: Array.from({ length: 100 }, (_, i) => `id-${i}`) } } });
    expect(d.tx.proyecto.groupBy).toHaveBeenCalledTimes(1);
  });

  it.each([0, 101, 1.5])('rechaza límite inválido%s antes de findMany', async limite => {
    const d = doblesConsultas();
    await expect(d.consultas.enInstantanea(tx => tx.usuarios({ ...corte(), limite }))).rejects.toMatchObject({ codigo: 400 });
    expect(d.tx.usuario.findMany).not.toHaveBeenCalled();
  });

  it('errores Prisma/reloj no producen ceros, parciales o datos de proveedor', async () => {
    const d = doblesConsultas(); d.tx.proyecto.groupBy.mockRejectedValue(new Error('dsn/password@privado.invalid'));
    const error = await d.consultas.enInstantanea(tx => tx.resumen()).catch(e => e as Error);
    expect(error).toMatchObject({ codigo: 503 }); expect(String(error)).not.toMatch(/dsn|password|privado/);
    d.reloj.ahora.mockResolvedValue(new Date(NaN));
    await expect(d.consultas.enInstantanea(tx => tx.usuarios(corte()))).rejects.toMatchObject({ codigo: 503 });
    expect(d.tx.usuario.findMany).not.toHaveBeenCalled();
  });

  it('falla cerrado ante máscara identidad o referencia que exponga ID interno', async () => {
    const d = doblesConsultas(); d.minimizacion.emailMascarado.mockImplementation(async email => email);
    await expect(d.consultas.enInstantanea(tx => tx.usuarios(corte()))).rejects.toMatchObject({ codigo: 503 });
    d.minimizacion.emailMascarado.mockResolvedValue('***@***'); d.minimizacion.referencia.mockImplementation(async (_c, id) => id);
    await expect(d.consultas.enInstantanea(tx => tx.usuarios(corte()))).rejects.toMatchObject({ codigo: 503 });
  });
});
