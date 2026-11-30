import { RegistroHerramientasAsistente } from './registro-herramientas-17a';
import { argumentos17A, schemas17A } from './schemas-17a';
import { fallo } from './obtener-resumen-proyecto';
import type { NombreTool17A } from '../../dominio/puertos/lectura-retenida-17a.port';
import { copiar17A } from './datos-seguros-17a';

const names: NombreTool17A[] = ['obtener_resumen_proyecto', 'listar_tareas', 'proximos_vencimientos', 'carga_por_persona', 'estimar_termino'];
describe('17A registro/schema estricto', () => {
  test('allowlist exactamente cinco, sin heredadas ni escritura', () => expect(Object.keys(schemas17A)).toEqual(names));
  test.each(names)('%s acepta scope exacto y rechaza extra', n => {
    const a = { proyectoId: 'p', ...(n === 'proximos_vencimientos' ? { ventana: 'HOY' } : {}) };
    expect(argumentos17A(n, a, 'p').argumentos).toEqual(a);
    expect(() => argumentos17A(n, { ...a, usuarioId: 'otro' }, 'p')).toThrow();
    expect(() => argumentos17A(n, { ...a, proyectoId: ' p' }, 'p')).toThrow();
  });
  const malas: unknown[] = [null, [], 'x', Object.create({ proyectoId: 'p' }), { proyectoId: 'p', [Symbol('s')]: 1 },
    { proyectoId: 'p', page: '1' }, { proyectoId: 'p', page: null }, { proyectoId: 'p', page: 0 },
    { proyectoId: 'p', page: 1.5 }, { proyectoId: 'p', page: Infinity }, { proyectoId: 'p', pageSize: 101 },
    { proyectoId: 'p', vencidas: false }, { proyectoId: 'p', estado: 'VENCIDA' }, { proyectoId: 'p', responsableId: ' ' },
    { proyectoId: 'p', q: 'x' }, { proyectoId: 'p', orden: 'fechaLimite' }];
  test.each(malas.map((a, i) => [i, a] as const))('rechaza argumentos %i sin ejecutar fuente', async (_i, a) => {
    const fuente = { ejecutar: jest.fn() };
    expect(await new RegistroHerramientasAsistente(fuente, 'p').ejecutar('listar_tareas', a)).toEqual(fallo('VALIDACION'));
    expect(fuente.ejecutar).not.toHaveBeenCalled();
  });
  test.each(['toString', '__proto__', 'crear_tarea', 'constructor'])('rechaza nombre %s', n => {
    expect(() => argumentos17A(n, { proyectoId: 'p' }, 'p')).toThrow();
  });
  test('no ejecuta getter o toJSON ni coerción', () => {
    const getter = jest.fn(() => 'p'); const json = jest.fn();
    expect(() => argumentos17A('listar_tareas', Object.defineProperty({}, 'proyectoId', { get: getter }), 'p')).toThrow();
    expect(() => argumentos17A('listar_tareas', { proyectoId: 'p', toJSON: json }, 'p')).toThrow();
    expect(getter).not.toHaveBeenCalled(); expect(json).not.toHaveBeenCalled();
  });
  test('defaults solo informativos; los aplica el ejecutor existente, sin nuevo default de ventana', () => {
    expect(argumentos17A('listar_tareas', { proyectoId: 'p' }, 'p').argumentos).toEqual({ proyectoId: 'p' });
    expect(() => argumentos17A('proximos_vencimientos', { proyectoId: 'p' }, 'p')).toThrow();
    expect(argumentos17A('listar_tareas', { proyectoId: 'p', page: 1e20, pageSize: 100 }, 'p')).toBeDefined();
  });
  test('null prototype válido; clone inerte no comparte objetos', () => {
    const a = Object.assign(Object.create(null) as object, { proyectoId: 'p' });
    expect(argumentos17A('obtener_resumen_proyecto', a, 'p').argumentos).toEqual({ proyectoId: 'p' });
    const input = { a: [{ valor: 1 }] }; const out = copiar17A(input); input.a[0]!.valor = 2;
    expect(out).toEqual({ a: [{ valor: 1 }] });
  });
  test('no permite respuesta ampliada aunque fuente confiable falle su allowlist', async () => {
    const fuente = { ejecutar: jest.fn(async () => ({ ok: true as const, datos: {
      datos: { proyectoId: 'p', calculadoEn: '2026-11-30T00:00:00.000Z', tareasRestantes: 3,
        estimacion: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' }, ritmo: 0 },
      verificarActual: async () => ({ ok: true as const, datos: true as const }),
    } })) };
    expect(await new RegistroHerramientasAsistente(fuente, 'p').ejecutar('estimar_termino', { proyectoId: 'p' })).toEqual(fallo('NO_DISPONIBLE'));
  });
});
