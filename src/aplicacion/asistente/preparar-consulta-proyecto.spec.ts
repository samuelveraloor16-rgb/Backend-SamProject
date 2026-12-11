import { prepararConsultaProyecto } from './preparar-consulta-proyecto';
import { RegistroHerramientasAsistente } from './registro-herramientas-17a';
import type { TareaListadoAsistente } from '../../dominio/puertos/listar-tareas-asistente.port';
import { fallo } from './obtener-resumen-proyecto';

function fixture() {
  const p = 'proyecto-ram', cutoff = '2026-12-31T12:00:00.000Z'; let vigente = true;
  const task = (id: string, titulo: string, extra: Partial<TareaListadoAsistente> = {}): TareaListadoAsistente => ({ id, titulo, proyectoId: p, tareaPadreId: null,
    estado: 'PENDIENTE', prioridad: 'MEDIA', fechaLimite: null, responsable: null, vencida: false, ...extra });
  const tasks = [task('a', 'Informe', { fechaLimite: '2026-12-30T12:00:00.000Z', vencida: true, prioridad: 'ALTA', responsable: { id: 'u1', nombre: 'Alex QA' } }),
    task('b', 'Informe final', { estado: 'HECHA', fechaLimite: '2026-12-01T00:00:00.000Z' }),
    task('c', 'Revisión', { tareaPadreId: 'a', fechaLimite: '2027-01-01T00:00:00.000Z', prioridad: 'URGENTE', responsable: { id: 'u2', nombre: 'Alex QA' } }),
    task('d', 'Única'), task('e', 'Diciembre', { fechaLimite: '2026-12-31T23:59:59.999Z' })];
  const resumen = { proyectoId: p, calculadoEn: cutoff, metricas: { proyectoId: p, calculadoEn: cutoff,
    total: 4, hechas: 1, pendientes: 3, enCurso: 0, trabajoPendiente: 3, vencidas: 0, progreso: 25,
    ritmo: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } }, fechas: { fechaInicio: null, fechaFin: '2027-01-31T00:00:00.000Z' },
    miembros: [{ id: 'u1', nombre: 'Alex QA' }, { id: 'u2', nombre: 'Alex QA' }] };
  const verificar = jest.fn(async () => vigente ? { ok: true as const, datos: true as const } : fallo('NO_ENCONTRADO'));
  let maxTotal: number | undefined;
  const ejecutar = jest.fn(async (nombre: string, args: unknown) => {
    const a = args as { page: number; pageSize: number };
    const datos = nombre === 'obtener_resumen_proyecto' ? resumen : { datos: tasks.slice((a.page - 1) * a.pageSize, a.page * a.pageSize),
      meta: { pagina: a.page, tamanoPagina: a.pageSize, total: maxTotal ?? tasks.length, totalPaginas: Math.ceil((maxTotal ?? tasks.length) / a.pageSize) } };
    return { ok: true as const, datos: { datos: JSON.parse(JSON.stringify(datos)) as unknown, verificarActual: verificar } };
  });
  const registro = new RegistroHerramientasAsistente({ ejecutar }, p);
  const preparar = (q: string) => prepararConsultaProyecto(q, p, registro, { verificarActual: verificar }, { comprobar() {} });
  return { tasks, task, resumen, ejecutar, verificar, preparar, revocar: () => { vigente = false; }, incompleto: () => { maxTotal = 1000; } };
}
async function respuesta(q: string) { const e = fixture(); const r = await e.preparar(q);
  if ('ejecutar' in r) return r.ejecutar(); return r; }
describe('Preparación completa previa a cuota: población autorizada, ambigüedades y nombres', () => {
  test.each(['detalle de "Informe"', 'tareas asignadas a "Alex QA"'])('no elige arbitrariamente nombres parecidos/duplicados: %s', async q => {
    const r = await fixture().preparar(q); expect(r).toEqual(expect.objectContaining({ aclaracion: expect.stringContaining('varias') }));
  });
  test('typo único se sugiere pero no se selecciona ni admite', async () => {
    const r = await fixture().preparar('detalle de "Únic"'); expect(r).toEqual(expect.objectContaining({ aclaracion: expect.stringContaining('¿Te refieres a «Única»?') }));
  });
  test('nombre inexistente no es total cero; nombre regex es solo literal', async () => {
    expect(await fixture().preparar('detalle de "No existe"')).toEqual(expect.objectContaining({ aclaracion: expect.stringContaining('No encontré') }));
    expect(await fixture().preparar('buscar tareas ".*"')).toEqual(expect.objectContaining({ aclaracion: expect.stringContaining('No encontré') }));
  });
  test('subtareas, estados, no asignadas y fechas se filtran conjuntamente sin recalcular progreso', async () => {
    const r = await respuesta('cuantas subtareas sin hacer con prioridad urgente hay');
    expect(r).toEqual({ ok: true, datos: { respuesta: expect.stringContaining('1 subtareas') } });
    expect(await respuesta('cuantas tareas sin hacer sin asignar hay')).toEqual({ ok: true, datos: { respuesta: expect.stringContaining('2 registros') } });
    expect(await respuesta('tareas que vencen manana')).toEqual({ ok: true, datos: { respuesta: expect.stringContaining('«Revisión»') } });
    const mes = await respuesta('tareas que vencen este mes'); expect(JSON.stringify(mes)).toContain('Diciembre'); expect(JSON.stringify(mes)).not.toContain('Informe final');
  });
  test('cantidad de trabajo restante usa RF22, no longitud de filas con padres', async () => {
    expect(await respuesta('cuantas tareas sin hacer hay')).toEqual({ ok: true, datos: { respuesta: expect.stringContaining('3 tareas contables') } });
    expect(await respuesta('trabajo restante')).toEqual({ ok: true, datos: { respuesta: expect.stringContaining('3 tareas contables') } });
  });
  test('detalle único, cero nulo y días de retraso backend canónico', async () => {
    const nulo = await respuesta('dias de retraso de tarea "Única"'); expect(JSON.stringify(nulo)).toContain('no tiene fecha límite');
    const e = fixture(); e.tasks[0]!.titulo = 'Atrasada única';
    const p = await e.preparar('dias de retraso de tarea "Atrasada única"'); expect('ejecutar' in p && JSON.stringify(await p.ejecutar())).toContain('1 días completos');
    const detalle = await respuesta('detalle de "Única"'); expect(JSON.stringify(detalle)).toContain('sin fecha registrada');
  });
  test('miembros y fechas sin identificadores ni fechas internas; todos los apartados', async () => {
    const r = await respuesta('miembros del proyecto; fechas del proyecto; tareas sin hacer');
    const s = JSON.stringify(r); expect(s).toContain('Miembros del proyecto'); expect(s).toContain('Inicio del proyecto: sin fecha registrada');
    expect(s).toContain('Fin previsto'); expect(s).toContain('Diciembre'); expect(s).not.toMatch(/u1|u2|proyecto-ram|calculadoEn|2026-12-31T12/);
  });
  test('ambigüedad en una parte descarta todas las demás sin ejecutar cuota', async () => {
    const r = await fixture().preparar('miembros del proyecto; detalle de "Informe"');
    expect(r).toEqual(expect.objectContaining({ aclaracion: expect.any(String) })); expect('ejecutar' in r).toBe(false);
    expect(JSON.stringify(r)).not.toContain('Alex QA');
  });
  test('rango inválido aclara antes de leer tareas; rango completo incluye último día', async () => {
    const e = fixture(); const r = await e.preparar('tareas desde 2027-02-29 hasta 2027-03-01');
    expect('aclaracion' in r).toBe(true); expect(e.ejecutar).toHaveBeenCalledTimes(1);
    const s = JSON.stringify(await respuesta('tareas desde 2026-12-31 hasta 2027-01-01'));
    expect(s).toContain('Diciembre'); expect(s).toContain('Revisión');
  });
  test('más de una página: carga completa acotada, muestra20 y avisa sin paginación técnica', async () => {
    const e = fixture(); for (let i = 0; i < 110; i++) e.tasks.push(e.task(`n${i}`, `Nueva ${i}`));
    const p = await e.preparar('tareas sin hacer'); expect('ejecutar' in p).toBe(true); if (!('ejecutar' in p)) return;
    const r = await p.ejecutar(); expect(JSON.stringify(r)).toContain('resultado está recortado'); expect(JSON.stringify(r)).not.toContain('página');
    expect(e.ejecutar.mock.calls.filter(([n]) => n === 'listar_tareas')).toHaveLength(2);
  });
  test('población incompleta nunca selecciona un nombre ni devuelve recuento parcial', async () => {
    const e = fixture(); e.incompleto(); expect(await e.preparar('detalle de "Única"')).toEqual(expect.objectContaining({ aclaracion: expect.stringContaining('demasiadas') }));
  });
  test('datos cambian entre consultas, revocación después de preparar impide liberar', async () => {
    const e = fixture(); const p = await e.preparar('detalle de "Única"'); e.revocar();
    expect('ejecutar' in p && await p.ejecutar()).toEqual(fallo('NO_DISPONIBLE'));
    const f = fixture(); f.tasks[3]!.titulo = 'Actualizada'; expect(JSON.stringify(await f.preparar('detalle de "Única"'))).toContain('No encontré');
  });
  test('fallo de herramienta/DB no se disfraza como inexistencia ni orientación', async () => {
    const e = fixture(); e.ejecutar.mockRejectedValueOnce(new Error('DB_DOWN'));
    await expect(e.preparar('miembros del proyecto')).rejects.toThrow();
  });
});
