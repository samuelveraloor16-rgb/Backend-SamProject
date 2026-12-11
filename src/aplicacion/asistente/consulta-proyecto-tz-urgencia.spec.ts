import { fechaConsultaEspanol, periodoConsultaProyecto, validarZonaConsulta, ZONA_CONSULTA_POR_DEFECTO } from '../../dominio/asistente/consulta-fechas-proyecto';
import { ordenarUrgenciaConsulta } from '../../dominio/asistente/urgencia-consulta-proyecto';
import { catalogarConsultaProyecto } from './catalogo-consulta-proyecto';
import { prepararConsultaProyecto } from './preparar-consulta-proyecto';
import { RegistroHerramientasAsistente } from './registro-herramientas-17a';
import type { TareaListadoAsistente } from '../../dominio/puertos/listar-tareas-asistente.port';

describe('Fechas españolas y períodos civiles de usuario, sin TZ persistida inventada', () => {
  const corte = new Date('2026-12-31T03:00:00Z'), zona = ZONA_CONSULTA_POR_DEFECTO;
  test.each([
    ['10/12/2026', '2026-12-10'], ['10-12-2026', '2026-12-10'], ['10 de diciembre de 2026', '2026-12-10'],
    ['10 de diciembre 2026', '2026-12-10'], ['10 de diciembre', '2026-12-10'], ['10/12', '2026-12-10'], ['2027-01-02', '2027-01-02'],
  ])('%s se interpreta día/mes y año local actual si ausente', (s, iso) => expect(fechaConsultaEspanol(s, corte, zona)).toBe(iso));
  test.each(['31/02/2026', '12/31/2026', '29 de febrero de 2027', '10', '2026-13-01', '01/01/26'])('inválido/ambiguo no adivina: %s', s => expect(() => fechaConsultaEspanol(s, corte, zona)).toThrow());
  test('hoy Guayaquil difiere de UTC alrededor de medianoche y mañana cruza año', () => {
    expect(periodoConsultaProyecto('HOY', corte, zona)).toEqual({ desde: new Date('2026-12-30T05:00:00Z'), hastaExclusivo: new Date('2026-12-31T05:00:00Z') });
    expect(periodoConsultaProyecto('MANANA', new Date('2027-01-01T03:00:00Z'), zona)).toEqual({ desde: new Date('2027-01-01T05:00:00Z'), hastaExclusivo: new Date('2027-01-02T05:00:00Z') });
  });
  test('año omitido usa año del usuario, no año UTC', () => expect(fechaConsultaEspanol('10/12', new Date('2027-01-01T02:00:00Z'), zona)).toBe('2026-12-10'));
  test('DST Nueva York: días de23 y25 horas sin sumar24h al instante', () => {
    const primavera = periodoConsultaProyecto('HOY', new Date('2027-03-14T12:00:00Z'), 'America/New_York');
    expect(+primavera.hastaExclusivo - +primavera.desde).toBe(23 * 3600000);
    const otono = periodoConsultaProyecto('HOY', new Date('2027-11-07T12:00:00Z'), 'America/New_York');
    expect(+otono.hastaExclusivo - +otono.desde).toBe(25 * 3600000);
  });
  test('mes bisiesto, semana lunes y rango español compacto ambos días incluidos', () => {
    expect(periodoConsultaProyecto('MES', new Date('2028-02-15T12:00:00Z'), zona)).toEqual({ desde: new Date('2028-02-01T05:00:00Z'), hastaExclusivo: new Date('2028-03-01T05:00:00Z') });
    expect(periodoConsultaProyecto('SEMANA', new Date('2027-01-03T12:00:00Z'), zona).desde).toEqual(new Date('2026-12-28T05:00:00Z'));
    expect(periodoConsultaProyecto({ desde: '10', hasta: '15 de diciembre de 2027' }, corte, zona)).toEqual({ desde: new Date('2027-12-10T05:00:00Z'), hastaExclusivo: new Date('2027-12-16T05:00:00Z') });
  });
  test('rango invertido no supone siguiente año y TZ inválida/offset no es IANA', () => {
    expect(() => periodoConsultaProyecto({ desde: '31/12', hasta: '02/01' }, corte, zona)).toThrow();
    for (const v of ['No/Zone', '+05:00', 'America/Guayaquil\n']) expect(() => validarZonaConsulta(v)).toThrow();
  });
  test.each(['tareas del 10 al 15 de diciembre de 2026', 'tareas desde 10/12/2026 hasta 15/12/2026',
    'tareas que vencen el 10-12-2026', 'tareas que vencen el 10 de diciembre'])('catálogo consume período completo: %s', p => {
    expect(catalogarConsultaProyecto(p)).toEqual([expect.objectContaining({ tipo: 'tareas', filtros: { periodo: expect.any(Object) } })]);
  });
});

const tarea = (id: string, prioridad: TareaListadoAsistente['prioridad'], limite: string | null, estado: TareaListadoAsistente['estado'] = 'PENDIENTE'): TareaListadoAsistente => ({
  id, titulo: `Sintética ${id}`, prioridad, estado, fechaLimite: limite, proyectoId: 'p-ram', tareaPadreId: null, responsable: null, vencida: false,
});
describe('Urgencia canónica: prioridad, atraso y vencimiento sin score oculto', () => {
  test('excluye hechas, prioriza prioridad, vencidas/fecha y null al final; desempate determinista', () => {
    const tareas = [tarea('alta', 'ALTA', '2026-01-01T00:00:00Z'), tarea('sinfecha', 'URGENTE', null),
      tarea('proxima', 'URGENTE', '2026-12-31T13:00:00Z'), tarea('vieja', 'URGENTE', '2026-12-01T00:00:00Z'),
      tarea('reciente', 'URGENTE', '2026-12-30T00:00:00Z'), tarea('hecha', 'URGENTE', '2026-01-01T00:00:00Z', 'HECHA'),
      tarea('a', 'BAJA', null), tarea('b', 'BAJA', null)];
    expect(ordenarUrgenciaConsulta(tareas, new Date('2026-12-31T12:00:00Z')).map(t => t.id))
      .toEqual(['vieja', 'reciente', 'proxima', 'sinfecha', 'alta', 'a', 'b']);
    expect(tareas).toHaveLength(8); // No modifica origen ni estados.
  });
  test('sin hacer no es pendiente estricto, conserva EN_CURSO', () => {
    expect(ordenarUrgenciaConsulta([tarea('curso', 'MEDIA', null, 'EN_CURSO')], new Date())).toHaveLength(1);
    expect(catalogarConsultaProyecto('muestrame las tareas mas urgentes')).toEqual([expect.objectContaining({ urgencia: true })]);
  });
});

describe('Finalización real por caso de uso autorizado, no fecha creada ni fin previsto', () => {
  function caso() {
    const t = tarea('hecha', 'MEDIA', null, 'HECHA'); t.titulo = 'Entrega sintética';
    const r = { proyectoId: 'p-ram', calculadoEn: '2026-12-31T12:00:00.000Z', metricas: { proyectoId: 'p-ram', calculadoEn: '2026-12-31T12:00:00.000Z',
      total: 1, hechas: 1, pendientes: 0, enCurso: 0, trabajoPendiente: 0, vencidas: 0, progreso: 100, ritmo: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } },
      fechas: { fechaInicio: null, fechaFin: null }, miembros: [] };
    const datos = { datos: [t], meta: { pagina: 1, tamanoPagina: 100, total: 1, totalPaginas: 1 } };
    const verificar = async () => ({ ok: true as const, datos: true as const });
    const registro = new RegistroHerramientasAsistente({ ejecutar: async n => ({ ok: true as const,
      datos: { datos: JSON.parse(JSON.stringify(n === 'obtener_resumen_proyecto' ? r : datos)) as unknown, verificarActual: verificar } }) }, 'p-ram');
    let final: Date | null = new Date('2026-12-30T17:00:00Z');
    const leer = jest.fn(async () => ({ proyectoId: 'p-ram', fechaFinalizacion: final }));
    const preparar = () => prepararConsultaProyecto('finalizacion real de tarea "Entrega sintética"; tareas del 10 al 15 de diciembre', 'p-ram', registro, { verificarActual: verificar }, { comprobar() {} }, { zona: 'America/Guayaquil', leerFechasReales: leer });
    return { preparar, leer, retirar: () => { final = null; } };
  }
  test('muestra finalización existente en zona local y ausencia de inicio real', async () => {
    const c = caso(), p = await c.preparar(); expect('ejecutar' in p).toBe(true); if (!('ejecutar' in p)) return;
    const r = await p.ejecutar(); expect(JSON.stringify(r)).toContain('30/12/26, 12:00');
    expect(JSON.stringify(r)).toContain('no registra inicio real'); expect(JSON.stringify(r)).not.toContain('creadoEn');
  });
  test('nulo se informa como no registrado y cambio posterior descarta respuesta', async () => {
    const c = caso(); c.retirar(); const p = await c.preparar(); expect('ejecutar' in p && JSON.stringify(await p.ejecutar())).toContain('sin fecha registrada');
    const d = caso(); const r = await d.preparar(); d.retirar(); expect('ejecutar' in r && (await r.ejecutar()).ok).toBe(false);
  });
});
