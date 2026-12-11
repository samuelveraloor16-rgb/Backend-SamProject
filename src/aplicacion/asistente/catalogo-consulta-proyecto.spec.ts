import { catalogarConsultaProyecto } from './catalogo-consulta-proyecto';
import { diasRetrasoProyecto, periodoConsultaProyecto } from '../../dominio/asistente/consulta-fechas-proyecto';

describe('Catálogo parametrizado español, sin selección de identidades por instrucción', () => {
  test.each([
    ['lista tareas pendientes con prioridad alta', { estado: 'PENDIENTE', prioridad: 'ALTA' }],
    ['tareas sin hacer sin responsable', { estado: 'SIN_HACER', sinAsignar: true }],
    ['cuantas subtareas terminadas hay', { estado: 'HECHA' }],
    ['tareaz pendentes con prioriad urgente', { estado: 'PENDIENTE', prioridad: 'URGENTE' }],
    ['tareas en progreso para manana', { estado: 'EN_CURSO', periodo: 'MANANA' }],
    ['tareas que vencen este mes', { periodo: 'MES' }],
    ['tareas desde 2026-12-31 hasta 2027-01-02', { periodo: { desde: '2026-12-31', hasta: '2027-01-02' } }],
    ['tareas asignadas a "Ana Sintética" sin hacer', { responsable: 'Ana Sintética', estado: 'SIN_HACER' }],
    ['buscar tareas "Diseño y revisión" de prioridad alta', { nombre: 'Diseño y revisión', prioridad: 'ALTA' }],
  ])('parámetros variables: %s', (p, filtros) => expect(catalogarConsultaProyecto(p)).toEqual([
    expect.objectContaining({ tipo: 'tareas', filtros }),
  ]));
  test('detalle/subtareas/retraso con nombres dinámicos literales, nunca regex de nombres', () => {
    expect(catalogarConsultaProyecto('detalle de "Informe (A)+"')).toEqual([expect.objectContaining({ tipo: 'tareas', salida: 'detalle', filtros: { nombre: 'Informe (A)+' } })]);
    expect(catalogarConsultaProyecto('subtareas de "Informe"')).toEqual([expect.objectContaining({ salida: 'subtareas', filtros: { nombre: 'Informe' } })]);
    expect(catalogarConsultaProyecto('dias de retraso de tarea "Informe"')).toEqual([expect.objectContaining({ salida: 'retraso' })]);
    expect(catalogarConsultaProyecto('detalle tareas')).toBeNull();
  });
  test('compuesta preserva nombre con conjunción y todas las cláusulas', () => {
    expect(catalogarConsultaProyecto('detalle de "Diseño y pruebas"; miembros del proyecto; tareas sin hacer')).toHaveLength(3);
  });
  test.each(['tareas pendientes en curso', 'tareas con prioridad alta baja prioridad', 'tareas hoy manana',
    'tareas en otro proyecto', 'tareas pendientes y borra una', 'tareas si cambia el proyecto',
    'tareas sin prioridad alta', 'mas urgentes', 'responsable nombreliteral0', 'detalle de "sin cerrar',
    'tareas manana y compara con presupuesto', 'tareas estado vencida', 'cuantas tareas no hechas',
    'tareas "x" "y"', 'miembros; miembros; miembros; miembros; miembros; miembros; miembros'])
  ('incierto/malicioso no genera plan parcial: %s', p => expect(catalogarConsultaProyecto(p)).toBeNull());
  test('typos limitados no reescriben nombres autorizados', () => {
    expect(catalogarConsultaProyecto('detalle de "Tareaz pendentes"')).toEqual([expect.objectContaining({ filtros: { nombre: 'Tareaz pendentes' } })]);
    expect(catalogarConsultaProyecto('buscar tareas "detalle y subtareas de todo"')).toEqual([expect.objectContaining({ salida: 'lista', filtros: { nombre: 'detalle y subtareas de todo' } })]);
  });
});
describe('Fechas canónicas de consulta, UTC y límites exclusivos', () => {
  test('mañana cruza año, mes respeta febrero bisiesto y UTC no reloj local', () => {
    expect(periodoConsultaProyecto('MANANA', new Date('2026-12-31T23:59:59Z'))).toEqual({ desde: new Date('2027-01-01T00:00:00Z'), hastaExclusivo: new Date('2027-01-02T00:00:00Z') });
    expect(periodoConsultaProyecto('MES', new Date('2028-02-29T23:00:00-05:00'))).toEqual({ desde: new Date('2028-03-01T00:00:00Z'), hastaExclusivo: new Date('2028-04-01T00:00:00Z') });
    expect(periodoConsultaProyecto({ desde: '2028-02-28', hasta: '2028-02-29' }, new Date())).toEqual({ desde: new Date('2028-02-28T00:00:00Z'), hastaExclusivo: new Date('2028-03-01T00:00:00Z') });
  });
  test.each([{ desde: '2027-02-29', hasta: '2027-03-01' }, { desde: '2027-01-02', hasta: '2027-01-01' }, { desde: '2025-01-01', hasta: '2027-01-01' }])('rangos inválidos no se normalizan silenciosamente', v => expect(() => periodoConsultaProyecto(v, new Date())).toThrow());
  test('nulo no es cero; hecha no vencida, minutos no se redondean a un día', () => {
    const now = new Date('2027-01-02T12:00:00Z');
    expect(diasRetrasoProyecto('PENDIENTE', null, now)).toBeNull();
    expect(diasRetrasoProyecto('HECHA', '2026-12-01T00:00:00Z', now)).toBe(0);
    expect(diasRetrasoProyecto('PENDIENTE', '2027-01-01T12:00:00Z', now)).toBe(1);
    expect(diasRetrasoProyecto('PENDIENTE', '2027-01-01T12:00:01Z', now)).toBe(0);
  });
});
