import { NotFoundException } from '@nestjs/common';
import { MetricasService } from '../metricas/metricas.service';
import type { MetricasRepository } from '../../dominio/puertos/metricas.repository';
import { LecturaAsistenteNoDisponible } from '../../dominio/puertos/resumen-proyecto-asistente.port';
import { ObtenerResumenProyecto } from './obtener-resumen-proyecto';
import { ReportesService } from '../reportes/reportes.service';

const corte = new Date('2026-11-28T10:00:00.000Z');
const proyectoId = 'cmabc123opaque'; // opaco, no UUID obligatorio
type Instantanea = NonNullable<Awaited<ReturnType<MetricasRepository['leerInstantaneaVisible']>>>;
const instantanea = (): Instantanea => ({
  proyecto: { id: proyectoId, nombre: 'No publicar' }, calculadoEn: corte,
  contables: [{ estado: 'HECHA', fechaLimite: null }, { estado: 'EN_CURSO', fechaLimite: new Date('2026-01-01') },
    { estado: 'PENDIENTE', fechaLimite: null }],
  fisicos: { tareasPrincipales: 3, subtareas: 0 },
  historial: { desde: null, coberturaAcreditada: false, grupos: [] },
  resumenProyecto: { espacioId: 'e1', fechas: { fechaInicio: null, fechaFin: new Date('2026-12-31T00:00:00Z') },
    miembros: [{ id: 'u2', nombre: 'Actual' }] },
});

describe('16B resumen interno (dobles, sin PostgreSQL)', () => {
  let leer: jest.Mock;
  let verificarActual: jest.Mock;
  let leerActual: jest.Mock;
  let service: MetricasService;
  let tool: ObtenerResumenProyecto;
  const args = { proyectoId };
  const error = (tipo: string, mensaje: string) => ({ ok: false, error: { tipo, mensaje } });
  beforeEach(() => {
    leer = jest.fn(async () => instantanea());
    verificarActual = jest.fn(async () => ({ usuarioId: 'servidor' }));
    leerActual = jest.fn(async () => ({ espacioId: 'e1', asistenteActivo: true }));
    service = new MetricasService({ leerInstantaneaVisible: leer });
    tool = new ObtenerResumenProyecto(service, { verificarActual }, { leerActual });
  });

  it('schema exacto, identidad del servidor, fechas reales, corte y semántica RF22', async () => {
    const r = await tool.ejecutar(args);
    expect(r).toEqual({ ok: true, datos: { proyectoId, calculadoEn: corte.toISOString(),
      metricas: { proyectoId, calculadoEn: corte.toISOString(), total: 3, hechas: 1, pendientes: 1,
        enCurso: 1, trabajoPendiente: 2, vencidas: 1, progreso: 33.3, tareasPrincipales: 3, subtareas: 0,
        ritmo: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } },
      fechas: { fechaInicio: null, fechaFin: '2026-12-31T00:00:00.000Z' }, miembros: [{ id: 'u2', nombre: 'Actual' }] } });
    expect(leer).toHaveBeenCalledTimes(1);
    expect(leer).toHaveBeenCalledWith(proyectoId, 'servidor', 'RESUMEN_ASISTENTE');
    expect(verificarActual).toHaveBeenCalledTimes(2);
    expect(leerActual.mock.calls).toEqual([[proyectoId, 'servidor'], [proyectoId, 'servidor']]);
  });

  it('transporta métricas originales literales, no recalcula a partir de otras cifras', async () => {
    const metricas = { ...(await service.obtener(proyectoId, 'servidor')), total: 991, progreso: 12.345, pendientes: 61, trabajoPendiente: 79 };
    jest.spyOn(service, 'obtenerResumenAsistente').mockResolvedValue({ ...instantanea().resumenProyecto!, metricas });
    leer.mockClear();
    const r = await tool.ejecutar(args);
    expect(r.ok && r.datos.metricas).toEqual({ ...metricas, calculadoEn: corte.toISOString() });
    expect(leer).not.toHaveBeenCalled();
  });

  it('minimiza miembros aun si un doble devuelve propiedades ajenas a la allowlist', async () => {
    const i = instantanea();
    i.resumenProyecto!.miembros = [{ id: 'u1', nombre: 'Actual', email: 'privado', rol: 'ADMINISTRADOR' } as { id: string; nombre: string }];
    leer.mockResolvedValue(i);
    const r = await tool.ejecutar(args);
    expect(r.ok && r.datos.miembros).toEqual([{ id: 'u1', nombre: 'Actual' }]);
  });
  it('null reales y conjunto acreditadamente vacío no son fallos', async () => {
    const i = instantanea(); i.resumenProyecto!.fechas.fechaFin = null; i.resumenProyecto!.miembros = [];
    leer.mockResolvedValue(i);
    const r = await tool.ejecutar(args);
    expect(r.ok && r.datos.fechas).toEqual({ fechaInicio: null, fechaFin: null });
    expect(r.ok && r.datos.miembros).toEqual([]);
  });

  it.each([null, undefined, [], {}, 'x', 1, { proyectoId: null }, { proyectoId: 1 }, { proyectoId: '' }, { proyectoId: '  ' },
    { proyectoId, actorId: 'otro' }, { proyectoId, usuarioId: 'otro' }, { proyectoId, rol: 'ADMINISTRADOR' },
    { proyectoId, calculadoEn: corte.toISOString() }, { proyectoId, filtro: null }, Object.create({ proyectoId }),
    { get proyectoId() { throw new Error('No ejecutar getter'); } }, { proyectoId, [Symbol('extra')]: 1 }])(
    'rechaza argumento inválido/extra caso %# antes de cualquier lectura', async valor => {
      expect(await tool.ejecutar(valor)).toEqual(error('VALIDACION', 'Argumentos no válidos'));
      expect(verificarActual).not.toHaveBeenCalled(); expect(leerActual).not.toHaveBeenCalled(); expect(leer).not.toHaveBeenCalled();
    });

  it('identidad inválida inicial no consulta recurso', async () => {
    verificarActual.mockResolvedValue(null);
    expect(await tool.ejecutar(args)).toEqual(error('NO_AUTENTICADO', 'Autenticación requerida'));
    expect(leerActual).not.toHaveBeenCalled(); expect(leer).not.toHaveBeenCalled();
  });
  it.each(['ajeno', 'inexistente', 'eliminado'])('%s indistinguible antes del flag/datos', async () => {
    leerActual.mockResolvedValue(null);
    expect(await tool.ejecutar(args)).toEqual(error('NO_ENCONTRADO', 'Recurso no encontrado'));
    expect(leer).not.toHaveBeenCalled();
  });
  it('asistente desactivado inicialmente solo después de visibilidad', async () => {
    leerActual.mockResolvedValue({ espacioId: 'e1', asistenteActivo: false });
    expect(await tool.ejecutar(args)).toEqual(error('NO_PERMITIDO', 'Asistente desactivado'));
    expect(leer).not.toHaveBeenCalled();
  });
  it.each(['identidad', 'usuarioEliminado', 'otroUsuario', 'acceso', 'proyectoEliminado', 'espacio', 'flag'])(
    'revocación asíncrona %s durante consulta descarta todo, sin usar snapshot final en caché', async caso => {
      let liberar!: () => void;
      const bloqueo = new Promise<void>(resolve => { liberar = resolve; });
      let entrando!: () => void;
      const dentro = new Promise<void>(resolve => { entrando = resolve; });
      leer.mockImplementationOnce(async () => { entrando(); await bloqueo; return instantanea(); });
      const pendiente = tool.ejecutar(args); await dentro;
      if (['identidad', 'usuarioEliminado'].includes(caso)) verificarActual.mockResolvedValue(null);
      if (caso === 'otroUsuario') verificarActual.mockResolvedValue({ usuarioId: 'otro' });
      if (['acceso', 'proyectoEliminado'].includes(caso)) leerActual.mockResolvedValue(null);
      if (caso === 'espacio') leerActual.mockResolvedValue({ espacioId: 'e2', asistenteActivo: true });
      if (caso === 'flag') leerActual.mockResolvedValue({ espacioId: 'e1', asistenteActivo: false });
      liberar();
      const r = await pendiente;
      expect(r).toEqual(caso === 'flag' ? error('NO_PERMITIDO', 'Asistente desactivado') :
        ['identidad', 'usuarioEliminado', 'otroUsuario'].includes(caso) ? error('NO_AUTENTICADO', 'Autenticación requerida') :
          error('NO_ENCONTRADO', 'Recurso no encontrado'));
      expect(r).not.toHaveProperty('datos'); expect(leer).toHaveBeenCalledTimes(1);
    });
  it('movimiento de espacio entre guarda inicial e instantánea falla cerrado', async () => {
    const i = instantanea(); i.resumenProyecto!.espacioId = 'e2'; leer.mockResolvedValue(i);
    expect(await tool.ejecutar(args)).toEqual(error('NO_ENCONTRADO', 'Recurso no encontrado'));
  });
  it('guarda final no modifica datos ni corte aunque cambie el presente', async () => {
    const orden: string[] = [];
    verificarActual.mockImplementation(async () => { orden.push('identidad'); return { usuarioId: 'servidor' }; });
    leerActual.mockImplementation(async () => { orden.push('acceso'); return { espacioId: 'e1', asistenteActivo: true }; });
    leer.mockImplementation(async () => { orden.push('snapshot'); return instantanea(); });
    const r = await tool.ejecutar(args);
    expect(orden).toEqual(['identidad', 'acceso', 'snapshot', 'identidad', 'acceso']);
    expect(r.ok && r.datos.calculadoEn).toBe(corte.toISOString()); expect(leer).toHaveBeenCalledTimes(1);
  });
  it.each(['inicial', 'snapshot', 'final'])('dependencia caída %s sin datos parciales ni falsos ceros', async punto => {
    const e = new LecturaAsistenteNoDisponible('SQL secreto');
    if (punto === 'inicial') verificarActual.mockRejectedValue(e);
    if (punto === 'snapshot') leer.mockRejectedValue(e);
    if (punto === 'final') leerActual.mockResolvedValueOnce({ espacioId: 'e1', asistenteActivo: true }).mockRejectedValueOnce(e);
    expect(await tool.ejecutar(args)).toEqual(error('NO_DISPONIBLE', 'Servicio no disponible'));
  });
  it('fallo inesperado no filtra SQL/stack ni simula vacío', async () => {
    leer.mockRejectedValue(new Error('SELECT secreto stack'));
    expect(await tool.ejecutar(args)).toEqual(error('INTERNO', 'No se pudo completar la solicitud'));
  });
  it('proyección ausente no sustituye por fechas null y lista vacía', async () => {
    const i = instantanea(); delete i.resumenProyecto; leer.mockResolvedValue(i);
    expect(await tool.ejecutar(args)).toEqual(error('INTERNO', 'No se pudo completar la solicitud'));
  });
  it('fecha faltante por proyección defectuosa falla, no se transforma en null', async () => {
    const i = instantanea();
    delete (i.resumenProyecto!.fechas as { fechaInicio?: Date | null }).fechaInicio;
    leer.mockResolvedValue(i);
    expect(await tool.ejecutar(args)).toEqual(error('INTERNO', 'No se pudo completar la solicitud'));
  });
  it('RF23 conserva identificación/cifras y no solicita la proyección RF25 (renderer doble)', async () => {
    const generar = jest.fn(async () => Buffer.from('reporte'));
    const reportes = new ReportesService(service, { generar });
    expect(await reportes.obtener(proyectoId, 'servidor', 'csv')).toEqual(Buffer.from('reporte'));
    expect(leer.mock.calls).toEqual([[proyectoId, 'servidor']]);
    expect(generar).toHaveBeenCalledWith({ proyecto: instantanea().proyecto,
      metricas: { proyectoId, calculadoEn: corte, total: 3, hechas: 1, pendientes: 1,
        enCurso: 1, trabajoPendiente: 2, vencidas: 1, progreso: 33.3, tareasPrincipales: 3, subtareas: 0,
        ritmo: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } } }, 'csv');
  });
  it('recurso desaparecido en snapshot equivale a ajeno', async () => {
    leer.mockResolvedValue(null);
    expect(await tool.ejecutar(args)).toEqual(error('NO_ENCONTRADO', 'Recurso no encontrado'));
    leer.mockRejectedValue(new NotFoundException('No revelar'));
    expect(await tool.ejecutar(args)).toEqual(error('NO_ENCONTRADO', 'Recurso no encontrado'));
  });
});
