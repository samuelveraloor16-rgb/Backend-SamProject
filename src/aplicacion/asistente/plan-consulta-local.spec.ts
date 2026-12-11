import { planificarConsultaLocal, pasosConsultaLocal } from './plan-consulta-local';

describe('Plan español conservador, composición total o fallback', () => {
  test.each([
    ['¿Cómo va mi proyecto?', 'resumen'], ['Como vamos con este proyecto', 'resumen'],
    ['estado general del proyecto', 'resumen'],
    ['Muéstrame un resumen', 'resumen'], ['¿Cuántas tareas hay en total?', 'metrica'],
    ['cantidad de tareas', 'metrica'], ['cuantas tareas estan en estado hecha', 'metrica'],
    ['avance', 'metrica'], ['el porcentaje del avance', 'metrica'],
    ['¿Qué tareas están próximas a vencer?', 'proximos'], ['proximas tareas a vencer', 'proximos'],
    ['muéstrame los próximos vencimientos', 'proximos'], ['que vence hoy', 'proximos'],
    ['cuantas tareas vencen hoy', 'proximos'], ['proximas a vencer', 'proximos'],
    ['cuales son los proximos vencimientos', 'proximos'],
    ['que tareas vencen esta semana', 'proximos'], ['tareas por vencer en los proximos catorce dias', 'proximos'],
    ['cuantas tareas estan atrasadas', 'metrica'], ['cuantas vencidas hay', 'metrica'],
    ['que tareas estan atrasadas', 'listado'], ['cuales son las tareas retrasadas', 'listado'],
    ['tareas vencidas', 'listado'], ['atrasadas', 'listado'],
    ['carga por miembro', 'carga'], ['carga de trabajo por persona', 'carga'],
    ['cuantas tareas tiene cada miembro', 'carga'], ['carga de trabajo de cada responsable', 'carga'],
    ['como esta distribuido el trabajo', 'carga'],
    ['tareas de prioridad alta', 'listado'], ['que tareas de alta prioridad', 'listado'],
    ['cuantas tareas de prioridad urgente hay', 'listado'], ['tareas urgentes', 'listado'],
    ['tareas con prioridad media', 'listado'], ['tareas de prioridad baja', 'listado'],
    ['prioridad alta', 'listado'],
    ['listado de tareas por prioridad', 'listado'],
    ['cuando terminaremos', 'estimacion'], ['fecha estimada de finalizacion', 'estimacion'],
  ])('%s → %s', (pregunta, tipo) => {
    expect(planificarConsultaLocal(pregunta)).toEqual([expect.objectContaining({ tipo })]);
  });
  test.each([
    ['que vence hoy', 'HOY'], ['proximos vencimientos esta semana', 'ESTA_SEMANA'],
    ['vencimientos en los proximos 14 dias', 'PROXIMOS_14_DIAS'],
    ['tareas por vencer', 'PROXIMOS_14_DIAS'],
  ])('ventana cerrada %s', (p, ventana) => expect(planificarConsultaLocal(p)).toEqual([{ tipo: 'proximos', ventana }]));
  test.each([
    '¿Cuántas tareas hay? ¿Cuántas están hechas? ¿Cuál es el porcentaje del avance del proyecto?',
    'total de tareas, pendientes y avance',
    'TOTAL; ESTADOS; PROGRESO',
    'total de tareas y además pendientes y también progreso',
  ])('tres métricas, una sola lectura validada: %s', p => {
    const plan = planificarConsultaLocal(p)!;
    expect(plan).toHaveLength(3);
    const pasos = pasosConsultaLocal(plan, 'proyecto-sintetico');
    expect(pasos.every(x => x.nombre === 'obtener_resumen_proyecto')).toBe(true);
  });
  test('compone herramientas distintas y valida parámetros backend', () => {
    const p = planificarConsultaLocal('total de tareas y vencimientos hoy y tareas de prioridad alta y carga por persona y cuando terminamos')!;
    expect(p).toHaveLength(5);
    expect(pasosConsultaLocal(p, 'p-fixture').map(x => [x.nombre, x.argumentos])).toEqual([
      ['obtener_resumen_proyecto', { proyectoId: 'p-fixture' }],
      ['proximos_vencimientos', { proyectoId: 'p-fixture', ventana: 'HOY', page: 1, pageSize: 20 }],
      ['listar_tareas', { proyectoId: 'p-fixture', prioridad: 'ALTA', page: 1, pageSize: 20 }],
      ['carga_por_persona', { proyectoId: 'p-fixture' }], ['estimar_termino', { proyectoId: 'p-fixture' }],
    ]);
  });
  test.each([
    '', 'total de tareas y elimina la primera', 'avance y compara con el mes pasado',
    'pendientes y las de Ana', 'cuantas tareas no estan hechas', 'tareas por vencer mañana',
    'vencimientos el viernes', 'carga de Ana', 'tareas del otro proyecto', 'resumen del proyecto Secreto',
    'si terminamos mañana cual seria el avance', 'tareas sin prioridad alta', 'total de proyectos',
    'cuantas pendientes o hechas', 'cambia tareas a hechas', 'estado vencida', 'prioridad critica',
    'avance y como va otro proyecto', 'carga por persona y quien es el mejor',
    'vencimientos hoy y prioridad alta y presupuestos', 'pendientes;responsableId=secreto',
    'total y estados y avance y pendientes y hechas y en curso y carga por persona',
    'vencimientos hoy y vencimientos esta semana y vencimientos proximos 14 dias y carga por persona y cuando terminamos y prioridades',
  ])('ninguna respuesta parcial ni resolución de entidades: %s', p => expect(planificarConsultaLocal(p)).toBeNull());
  test('no acepta parámetros ajenos ni un plan vacío en ejecución interna', () => {
    expect(() => pasosConsultaLocal([], 'p')).toThrow();
    expect(() => pasosConsultaLocal([{ tipo: 'proximos', ventana: 'MANANA' } as never], 'p')).toThrow();
  });
});
