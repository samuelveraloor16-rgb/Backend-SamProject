import { ProveedorLocalResponses, MARCADOR_PROYECTO_LOCAL as marcador, type ConfigProveedorLocal } from './proveedor-local-responses';
import { schemas17A } from '../../aplicacion/asistente/schemas-17a';
import { codificarArgumentosB3 } from './codec-argumentos-b3';
import type { EntradaProveedor17A } from '../../dominio/puertos/proveedor-ia-17a.port';
const entrada = (): EntradaProveedor17A => ({ pregunta: 'Resumen', herramientas: schemas17A, resultados: [] });
const call = (id = 'call-1', name = 'estimar_termino') => ({ type: 'function_call', call_id: id, name,
  arguments: JSON.stringify(codificarArgumentosB3('estimar_termino', { proyectoId: marcador }, marcador)) });
const message = () => ({ type: 'message', id: 'msg', role: 'assistant', status: 'completed',
  content: [{ type: 'output_text', annotations: [], text: JSON.stringify({ tipo: 'final', referencias: [{ resultado: 0, ruta: [] }] }) }] });
function response(output: unknown = call(), usage: unknown = { input_tokens: 12, output_tokens: 8 }) {
  return { estado: 200, cabeceras: { 'content-type': 'application/json' }, cuerpo: JSON.stringify({ id: 'r', object: 'response',
    created_at: 1, model: 'fixture-local', status: 'completed', error: null, incomplete_details: null, output: [output], usage }) };
}
function setup(overrides: Partial<ConfigProveedorLocal> = {}) {
  const enviar = jest.fn().mockResolvedValue(response()); const uso = jest.fn();
  const config: ConfigProveedorLocal = { frontera: { enviar }, modelo: 'fixture-local', proyectoId: 'real-proyecto',
    deadlineMs: 1000, maxInputTokens: 100, maxOutputTokens: 100,
    medirEntradaExacta: () => Promise.resolve(20), registrarUso: uso, ...overrides };
  return { p: new ProveedorLocalResponses(config), enviar, uso };
}
function resultado(e: EntradaProveedor17A) { e.resultados.push({ nombre: 'estimar_termino', datos: {
  proyectoId: 'real-proyecto', calculadoEn: '2026-12-07T00:00:00.000Z', tareasRestantes: 0,
  estimacion: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } } }); }
describe('Responses local sin activación ni inferencia comercial', () => {
  test('bootstrap marcador, cinco tools y correlación call_id; final factual', async () => {
    const { p, enviar, uso } = setup(); const e = entrada();
    expect(await p.responder(e)).toEqual({ tipo: 'herramienta', nombre: 'estimar_termino', argumentos: { proyectoId: 'real-proyecto' } });
    const first = JSON.parse(enviar.mock.calls[0][0].cuerpo);
    expect(first.tools).toHaveLength(5); expect(first.store).toBe(false); expect(first.parallel_tool_calls).toBe(false);
    expect(JSON.stringify(first)).not.toContain('real-proyecto'); expect(first.instructions).toContain(marcador);
    resultado(e); enviar.mockResolvedValueOnce(response(message()));
    expect(await p.responder(e)).toMatchObject({ tipo: 'final' });
    const second = JSON.parse(enviar.mock.calls[1][0].cuerpo);
    expect(second.input[2]).toMatchObject({ type: 'function_call_output', call_id: 'call-1' });
    expect(uso).toHaveBeenCalledTimes(2); await expect(p.responder(e)).rejects.toThrow('Proveedor no disponible');
  });
  test.each([null, {}, { input_tokens: -1, output_tokens: 1 }, { input_tokens: 101, output_tokens: 0 }])('usage incierto/cap %p falla cerrado', async usage => {
    const { p, enviar } = setup(); enviar.mockResolvedValue(response(call(), usage));
    await expect(p.responder(entrada())).rejects.toThrow('Proveedor no disponible');
  });
  test('sin contador exacto utilizable no envía', async () => {
    const { p, enviar } = setup({ medirEntradaExacta: () => Promise.resolve(NaN) });
    await expect(p.responder(entrada())).rejects.toThrow(); expect(enviar).not.toHaveBeenCalled();
  });
  test('repetición call_id no permite segunda tool', async () => {
    const { p } = setup(); const e = entrada(); await p.responder(e); resultado(e);
    await expect(p.responder(e)).rejects.toThrow();
  });
  test('máximo tres roundtrips incluida final; tercera tool se rechaza', async () => {
    const { p, enviar } = setup(); const e = entrada(); await p.responder(e); resultado(e);
    enviar.mockResolvedValueOnce(response(call('call-2'))); await p.responder(e); resultado(e);
    enviar.mockResolvedValueOnce(response(call('call-3'))); await expect(p.responder(e)).rejects.toThrow();
    expect(JSON.parse(enviar.mock.calls[2][0].cuerpo).tool_choice).toBe('none');
    await expect(p.responder(e)).rejects.toThrow(); expect(enviar).toHaveBeenCalledTimes(3);
  });
  test('timeout aborta y no deja reintentar', async () => {
    const enviar = jest.fn(() => new Promise<never>(() => {}));
    const { p } = setup({ frontera: { enviar }, deadlineMs: 5 });
    await expect(p.responder(entrada())).rejects.toThrow(); await expect(p.responder(entrada())).rejects.toThrow();
    expect(enviar).toHaveBeenCalledTimes(1);
  });
  test('sexta tool se traduce a salida inválida, no se ejecuta', async () => {
    const { p, enviar } = setup(); enviar.mockResolvedValue(response(call('x', 'crear_tarea')));
    expect(await p.responder(entrada())).toMatchObject({ tipo: 'salida_invalida_b2' });
  });
  test('dos responder concurrentes cierran la operación sin segundo envío', async () => {
    const { p, enviar } = setup();
    const a = p.responder(entrada()); const b = p.responder(entrada());
    const r = await Promise.allSettled([a, b]);
    expect(r.every(x => x.status === 'rejected')).toBe(true);
    expect(enviar.mock.calls.length).toBeLessThanOrEqual(1);
  });
});
