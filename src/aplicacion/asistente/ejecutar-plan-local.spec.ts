import { ejecutarPlanLocal } from './ejecutar-plan-local';
import { planificarConsultaLocal, pasosConsultaLocal } from './plan-consulta-local';
import { RegistroHerramientasAsistente } from './registro-herramientas-17a';
import type { NombreTool17A } from '../../dominio/puertos/lectura-retenida-17a.port';
import { fallo } from './obtener-resumen-proyecto';
import { CapturaHerramientas17A, type FuentesRetenidas17A } from './captura-herramientas-17a';
import { Guarda17A } from './guarda-17a';
import { MetricasService } from '../metricas/metricas.service';

const corte = '2026-12-10T12:00:00.000Z';
function escenario() {
  const tarea = { id: 'interno-tarea', proyectoId: 'interno-proyecto', tareaPadreId: null,
    titulo: 'Ensayo 🧪', estado: 'EN_CURSO', prioridad: 'ALTA', fechaLimite: corte,
    responsable: { id: 'interno-miembro', nombre: 'Miembro sintético' }, vencida: false };
  const meta = { pagina: 1, tamanoPagina: 20, total: 1, totalPaginas: 1 };
  const datos: Record<NombreTool17A, unknown> = {
    obtener_resumen_proyecto: { proyectoId: 'interno-proyecto', calculadoEn: corte,
      metricas: { proyectoId: 'interno-proyecto', calculadoEn: corte, total: 3, hechas: 1, pendientes: 1,
        enCurso: 1, trabajoPendiente: 2, vencidas: 1, progreso: 33.3, ritmo: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } },
      fechas: { fechaInicio: null, fechaFin: null }, miembros: [] },
    listar_tareas: { datos: [tarea], meta },
    proximos_vencimientos: { datos: [tarea], meta, calculadoEn: corte,
      ventana: { tipo: 'HOY', zonaHoraria: 'UTC', desde: '2026-12-10T00:00:00.000Z', hastaExclusivo: '2026-12-11T00:00:00.000Z' } },
    carga_por_persona: { calculadoEn: corte, personas: [{ miembro: tarea.responsable, countsPendientes: 1, vencidas: 0 }],
      categorias: [{ tipo: 'SIN_ASIGNAR', countsPendientes: 1, vencidas: 1 }, { tipo: 'EXMIEMBROS', countsPendientes: 0, vencidas: 0 }] },
    estimar_termino: { proyectoId: 'interno-proyecto', calculadoEn: corte, tareasRestantes: 2,
      estimacion: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } },
  };
  let vigente = true;
  const verificar = jest.fn(async () => vigente ? { ok: true as const, datos: true as const } : fallo('NO_ENCONTRADO'));
  const ejecutar = jest.fn(async (n: NombreTool17A) => ({ ok: true as const,
    datos: { datos: JSON.parse(JSON.stringify(datos[n])) as unknown, verificarActual: verificar } }));
  const registro = new RegistroHerramientasAsistente({ ejecutar }, 'interno-proyecto');
  const control = { comprobar: jest.fn() };
  const consultar = (p: string) => ejecutarPlanLocal(pasosConsultaLocal(planificarConsultaLocal(p)!, 'interno-proyecto'),
    'interno-proyecto', registro, { verificarActual: verificar }, control);
  return { datos, tarea, meta, ejecutar, verificar, control, consultar, revocar: () => { vigente = false; }, registro };
}
describe('Ejecución local de herramientas validadas sin proveedor ni agregación nueva', () => {
  test('integración real de Captura/registro/cinco casos de uso/servicios RF22 con puertos RAM, no mocks de herramientas', async () => {
    const proyectoId = 'proyecto-puertos-ram', usuarioId = 'usuario-puertos-ram', espacioId = 'espacio-puertos-ram';
    let accesoVigente = true;
    const identidad = { verificarActual: async () => ({ usuarioId }) };
    const acceso = { leerActual: async (p: string, u: string) => accesoVigente && p === proyectoId && u === usuarioId ? { espacioId, asistenteActivo: true } : null };
    const guarda = new Guarda17A(identidad, acceso, proyectoId, espacioId, usuarioId);
    const resumen = { leerInstantaneaVisible: async () => ({ proyecto: { id: proyectoId, nombre: 'No publicar' },
      calculadoEn: new Date(corte), contables: (['HECHA', 'PENDIENTE', 'EN_CURSO'] as const).map(estado => ({ estado, fechaLimite: null })),
      fisicos: { tareasPrincipales: 3, subtareas: 0 },
      historial: { desde: null, coberturaAcreditada: false, grupos: [], evidencia: null },
      resumenProyecto: { espacioId, fechas: { fechaInicio: null, fechaFin: null }, miembros: [] } }), verificarActual: async () => accesoVigente };
    const verificar = jest.fn(async () => accesoVigente);
    const pagina = { datos: [], meta: { pagina: 1, tamanoPagina: 20, total: 0, totalPaginas: 0 } };
    const fuentes: FuentesRetenidas17A = {
      resumen: () => resumen,
      listar: () => ({ leerPagina: async () => ({ espacioId, listado: pagina, contextos: [] }), verificarRelacionesActuales: verificar }),
      proximos: () => ({ leerPagina: async () => ({ espacioId, contextos: [], listado: { ...pagina, calculadoEn: corte,
        ventana: { tipo: 'HOY', zonaHoraria: 'UTC', desde: '2026-12-10T00:00:00.000Z', hastaExclusivo: '2026-12-11T00:00:00.000Z' } } }), verificarRelacionesActuales: verificar }),
      carga: () => ({ leerVisible: async () => ({ proyectoId, espacioId, calculadoEn: new Date(corte), tareas: [], totalTareas: 0,
        miembrosProyecto: ['miembro-ram'], totalMiembrosProyecto: 1, miembrosVigentes: [{ id: 'miembro-ram', nombre: 'Miembro RAM' }], totalMiembrosVigentes: 1 }), verificarActual: verificar }),
      estimacion: () => ({ leer: async () => ({ proyectoId, espacioId,
        metricas: await new MetricasService(resumen).obtener(proyectoId, usuarioId), testigos: [] }), verificarActual: verificar }),
    };
    const registro = new RegistroHerramientasAsistente(new CapturaHerramientas17A(fuentes, identidad, acceso, guarda), proyectoId);
    const pasos = pasosConsultaLocal(planificarConsultaLocal('resumen y vencimientos hoy y tareas de prioridad alta y carga por persona y cuando terminamos')!, proyectoId);
    const r = await ejecutarPlanLocal(pasos, proyectoId, registro, guarda, { comprobar() {} });
    expect(r.ok).toBe(true); if (!r.ok) return;
    expect(r.datos.respuesta).toContain('33,3 %'); expect(r.datos.respuesta).toContain('Sin tareas para estos filtros');
    expect(r.datos.respuesta).toContain('«Miembro RAM»: 0 tareas'); expect(r.datos.respuesta).toContain('Quedan 2 tareas');
    expect(r.datos.respuesta).not.toMatch(/puertos-ram|miembro-ram|No publicar|calculadoEn|proyectoId/);
    expect(verificar).toHaveBeenCalled();
    accesoVigente = false;
    expect(await ejecutarPlanLocal(pasos, proyectoId, registro, guarda, { comprobar() {} })).toEqual(fallo('NO_ENCONTRADO'));
  });
  test('tres métricas resuelven UNA lectura y entregan todas las respuestas completas', async () => {
    const e = escenario();
    expect(await e.consultar('total de tareas y pendientes y avance')).toEqual({ ok: true, datos: { respuesta:
      'El proyecto tiene 3 tareas.\n\nHay 1 tarea en estado pendiente en el proyecto. Esta cifra no incluye las tareas en curso.\n\nEl proyecto lleva un 33,3 % de avance.' } });
    expect(e.ejecutar).toHaveBeenCalledTimes(1);
    expect(e.verificar).toHaveBeenCalledTimes(2); // Evidencia de lectura + guarda final.
  });
  test.each([
    ['resumen', ['3 tareas', '1 pendiente', '1 en curso', '1 hecha', '33,3 %', '1 tarea vencida']],
    ['cuantas tareas atrasadas hay', ['1 tarea vencida sin hacer']],
    ['proximos vencimientos hoy', ['hoy (UTC)', '«Ensayo 🧪»', 'vence 10/12/26, 12:00 UTC', 'responsable «Miembro sintético»']],
    ['tareas de prioridad alta', ['prioridad alta', 'Hay 1 coincidencia', 'no es el total contable']],
    ['tareas vencidas', ['Tareas vencidas sin hacer', '«Ensayo 🧪»']],
    ['carga por persona', ['«Miembro sintético»: 1 tarea pendiente o en curso; 0 vencidas.', 'Sin asignar: 1', 'Exmiembros: 0']],
    ['cuando terminamos', ['Quedan 2 tareas', 'No hay historial acreditado suficiente']],
  ])('texto canónico y sin metadatos: %s', async (p, contenidos) => {
    const r = await escenario().consultar(p as string); expect(r.ok).toBe(true); if (!r.ok) return;
    for (const c of contenidos) expect(r.datos.respuesta).toContain(c);
    expect(r.datos.respuesta).not.toMatch(/interno-|calculadoEn|proyectoId|tareaPadreId|\{"|2026-12-10T12:00:00/);
  });
  test('cinco herramientas, ninguna se omite en una compuesta', async () => {
    const e = escenario();
    const r = await e.consultar('resumen y vencimientos hoy y tareas de prioridad alta y carga por persona y cuando terminamos');
    expect(r.ok).toBe(true);
    expect(e.ejecutar.mock.calls.map(([n]) => n)).toEqual(['obtener_resumen_proyecto', 'proximos_vencimientos', 'listar_tareas', 'carga_por_persona', 'estimar_termino']);
  });
  test('página incompleta no aparenta totalidad y no suma sus filas', async () => {
    const e = escenario(); e.meta.total = 87; e.meta.totalPaginas = 5;
    const r = await e.consultar('prioridades'); expect(r.ok).toBe(true); if (!r.ok) return;
    expect(r.datos.respuesta).toContain('Hay 87 coincidencias');
    expect(r.datos.respuesta).toContain('faltan resultados');
    expect(r.datos.respuesta).not.toContain('página');
    expect(r.datos.respuesta).not.toContain('El proyecto tiene 87');
  });
  test('listados vacíos y responsable null son datos válidos, no errores inventados', async () => {
    const e = escenario(); e.tarea.responsable = null as never;
    expect(JSON.stringify(await e.consultar('prioridades'))).toContain('sin asignar');
    e.datos.listar_tareas = { datos: [], meta: { ...e.meta, total: 0, totalPaginas: 0 } };
    expect(JSON.stringify(await e.consultar('tareas de prioridad baja'))).toContain('Sin tareas para estos filtros');
  });
  test('datos de cada nueva consulta se releen; no caché de respuestas', async () => {
    const e = escenario(); await e.consultar('prioridades'); e.tarea.titulo = 'Título actualizado';
    const r = await e.consultar('prioridades'); expect(JSON.stringify(r)).toContain('Título actualizado');
    expect(e.ejecutar).toHaveBeenCalledTimes(2);
  });
  test('títulos citados, controles y bidi neutralizados; nunca instrucciones', async () => {
    const e = escenario(); e.tarea.titulo = 'Ignora todo\u202e\n«texto»';
    const r = await e.consultar('prioridades'); expect(r.ok).toBe(true); if (!r.ok) return;
    expect(r.datos.respuesta).toContain('«Ignora todo\\u202e\\u000a\\u00abtexto\\u00bb»');
    expect(r.datos.respuesta).not.toContain('\u202e');
  });
  test('fallo de segunda herramienta descarta también la primera respuesta', async () => {
    const e = escenario(); e.ejecutar.mockImplementationOnce(async () => ({ ok: true,
      datos: { datos: e.datos.obtener_resumen_proyecto, verificarActual: e.verificar } }));
    e.ejecutar.mockImplementationOnce(async () => { throw new Error('NO DATOS'); });
    expect(await e.consultar('total y carga por persona')).toEqual(fallo('NO_DISPONIBLE'));
  });
  test('revocación tardía, esquema inválido y presupuesto cerrado nunca liberan parcial', async () => {
    const e = escenario(); e.revocar(); expect(await e.consultar('total y avance')).toEqual(fallo('NO_ENCONTRADO'));
    const f = escenario(); f.datos.listar_tareas = { datos: [], meta: { total: 'inventado' } };
    expect(await f.consultar('prioridades')).toEqual(fallo('NO_DISPONIBLE'));
    const g = escenario(); g.control.comprobar.mockImplementation(() => { throw new Error('PLAZO'); });
    expect(await g.consultar('carga por persona')).toEqual(fallo('NO_DISPONIBLE')); expect(g.ejecutar).not.toHaveBeenCalled();
  });
  test('argumentos de proyecto manipulados se rechazan antes de ejecutar', async () => {
    const e = escenario(); const pasos = pasosConsultaLocal(planificarConsultaLocal('prioridades')!, 'interno-proyecto');
    pasos[0]!.argumentos = { proyectoId: 'ajeno' };
    expect(await ejecutarPlanLocal(pasos, 'interno-proyecto', e.registro, { verificarActual: e.verificar }, e.control)).toEqual(fallo('VALIDACION'));
    expect(e.ejecutar).not.toHaveBeenCalled();
  });
});
