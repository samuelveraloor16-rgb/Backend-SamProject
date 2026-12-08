import { ProveedorGroqChat, type ConfigProveedorGroq } from './proveedor-groq-chat';
import { GROQ_MODEL } from './config-groq';
import { codificarArgumentosB3 } from './codec-argumentos-b3';
import { schemas17A } from '../../aplicacion/asistente/schemas-17a';
import { renderRespuesta17A } from '../../aplicacion/asistente/render-respuesta-17a';
import type { EntradaProveedor17A } from '../../dominio/puertos/proveedor-ia-17a.port';
const marcador = 'proyecto:actual';
const entrada = (): EntradaProveedor17A => ({ pregunta: 'Resumen', herramientas: schemas17A, resultados: [] });
const call = (id = 'c1', name = 'estimar_termino', args?: string) => ({ id, type: 'function', function: { name,
  arguments: args ?? JSON.stringify(codificarArgumentosB3('estimar_termino', { proyectoId: marcador }, marcador)) } });
const usage = { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30,
  prompt_tokens_details: { cached_tokens: 15 }, completion_tokens_details: { reasoning_tokens: 7 } };
function response(calls: unknown[] | undefined = [call()], u: unknown = usage) {
  return { estado: 200, cabeceras: { 'content-type': 'application/json' }, cuerpo: JSON.stringify({ id: 'chat-1',
    object: 'chat.completion', created: 1, model: GROQ_MODEL, usage: u,
    choices: [{ index: 0, finish_reason: calls ? 'tool_calls' : 'stop', message: { role: 'assistant',
      ...(calls ? { content: null, tool_calls: calls } : { content: JSON.stringify({ tipo: 'final', referencias: [{ resultado: 0, ruta: [] }] }) }) } }] }) };
}
function setup(extra: Partial<ConfigProveedorGroq> = {}) {
  const enviar = jest.fn().mockResolvedValue(response()); const uso = jest.fn();
  const p = new ProveedorGroqChat({ frontera: { enviar }, proyectoId: 'proyecto-real', deadlineMs: 1000,
    maxRoundtrips: 3, maxInputTokens: 1000, maxOutputTokens: 500,
    medirEntradaExacta: () => Promise.resolve(20), registrarUso: uso, ...extra });
  return { p, enviar, uso };
}
function resultado(e: EntradaProveedor17A) { e.resultados.push({ nombre: 'estimar_termino', datos: { proyectoId: 'proyecto-real',
  calculadoEn: '2026-12-07T00:00:00.000Z', tareasRestantes: 4, estimacion: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } } }); }
describe('Groq Chat Completions únicamente dobles, no llamadas remotas', () => {
  test('telemetría separa JSON, usage y estructura sin registrar cuerpos',async()=>{
    const evento=jest.fn();const {p}=setup({observarEtapa:evento});await p.responder(entrada());
    expect(evento.mock.calls).toEqual([['RESPUESTA_JSON_OK'],['USAGE_VALIDO'],['TOOL_ESTIMAR'],['RESPUESTA_ESTRUCTURA_OK']]);
    const invalido=setup({observarEtapa:evento});invalido.enviar.mockResolvedValue({...response(),cuerpo:'{"secreto":'});
    await expect(invalido.p.responder(entrada())).rejects.toThrow();expect(evento).toHaveBeenCalledWith('RESPUESTA_JSON_ERROR');
    const u=setup({observarEtapa:evento});u.enviar.mockResolvedValue(response([call()],null));
    await expect(u.p.responder(entrada())).rejects.toThrow();expect(evento).toHaveBeenCalledWith('USAGE_INVALIDO');
    const e=setup({observarEtapa:evento});e.enviar.mockResolvedValue(response([call('c1','browser_search')]));
    await e.p.responder(entrada());expect(evento).toHaveBeenCalledWith('RESPUESTA_ESTRUCTURA_ERROR');
    expect(JSON.stringify(evento.mock.calls)).not.toContain('secreto');
  });
  test('telemetría distingue rechazo por tokenización y exceso usage',async()=>{
    const evento=jest.fn();const tok=setup({observarEtapa:evento,medirEntradaExacta:()=>Promise.resolve(1001)});
    await expect(tok.p.responder(entrada())).rejects.toThrow();expect(evento).toHaveBeenCalledWith('TOKENIZACION_RECHAZADA');
    const uso=setup({observarEtapa:evento});uso.enviar.mockResolvedValue(response([call()],{prompt_tokens:21,completion_tokens:1,total_tokens:22}));
    await expect(uso.p.responder(entrada())).rejects.toThrow();expect(evento).toHaveBeenCalledWith('USAGE_EXCEDE');
  });
  test('clasifica schema final inválido sin registrar texto del proveedor', async () => {
    const evento=jest.fn(); const {p,enviar}=setup({observarEtapa:evento}); const e=entrada();
    await p.responder(e); resultado(e);
    const r=response(); const w=JSON.parse(r.cuerpo);
    w.choices[0]={index:0,finish_reason:'stop',message:{role:'assistant',content:'{"tipo":"SECRETO"}'}};
    enviar.mockResolvedValue({...r,cuerpo:JSON.stringify(w)});
    await p.responder(e); expect(evento).toHaveBeenCalledWith('FINAL_JSON_SCHEMA_ERROR');
    expect(JSON.stringify(evento.mock.calls)).not.toContain('SECRETO');
  });
  test('cinco funciones anidadas Chat, marcador, no Responses/builtins/strict tool supuesto', async () => {
    const { p, enviar } = setup(); expect(await p.responder(entrada())).toMatchObject({ nombre: 'estimar_termino', argumentos: { proyectoId: 'proyecto-real' } });
    const w = JSON.parse(enviar.mock.calls[0][0].cuerpo);
    expect(w.model).toBe(GROQ_MODEL); expect(w.tools).toHaveLength(5); expect(w.tools.every((t: { type: string }) => t.type === 'function')).toBe(true);
    expect(w.tools[0].function.parameters.properties.proyectoId.enum).toEqual([marcador]);
    expect(w.parallel_tool_calls).toBe(false); expect(w.tool_choice).toBe('auto'); expect(w.max_completion_tokens).toBe(500);
    expect(w.include_reasoning).toBe(false); expect(w.reasoning_effort).toBe('low');
    for (const k of ['input', 'instructions', 'text', 'store', 'max_output_tokens', 'reasoning_format', 'max_tokens', 'response_format']) expect(w[k]).toBeUndefined();
    expect(JSON.stringify(w)).not.toContain('proyecto-real');
  });
  test('correlación y tercera final separada strict SIN herramientas ni mensajes tool; usage suma todas', async () => {
    const { p, enviar, uso } = setup(); const e = entrada(); await p.responder(e); resultado(e);
    enviar.mockResolvedValueOnce(response([call('c2')])); await p.responder(e); resultado(e);
    const final = response([]); const wf = JSON.parse(final.cuerpo); wf.choices[0] = { index: 0, finish_reason: 'stop',
      message: { role: 'assistant', content: JSON.stringify({ tipo: 'final', referencias: [{ resultado: 0, ruta: [] }] }) } };
    enviar.mockReset().mockResolvedValueOnce({ ...final, cuerpo: JSON.stringify(wf) });
    const d = await p.responder(e) as { referencias: unknown };
    expect(renderRespuesta17A(d.referencias, e.resultados)).toContain('COBERTURA_NO_ACREDITADA');
    const w = JSON.parse(enviar.mock.calls[0][0].cuerpo);
    expect(w.tools).toBeUndefined(); expect(w.tool_choice).toBeUndefined(); expect(w.response_format.json_schema.strict).toBe(true);
    expect(w.messages.some((m: { role: string }) => m.role === 'tool')).toBe(false);
    expect(w.max_completion_tokens).toBe(500); expect(uso.mock.calls).toEqual([[{ input: 20, output: 10 }], [{ input: 20, output: 10 }], [{ input: 20, output: 10 }]]);
    await expect(p.responder(e)).rejects.toThrow();
  });
  test.each([undefined, () => Promise.resolve(NaN), () => Promise.resolve(1001), () => Promise.resolve(-1), () => Promise.resolve(0)])('medidor exacto ausente/inválido: cero envíos', async medirEntradaExacta => {
    const { p, enviar } = setup({ medirEntradaExacta }); await expect(p.responder(entrada())).rejects.toThrow(); expect(enviar).not.toHaveBeenCalled();
  });
  test.each([null, {}, { prompt_tokens: 1, completion_tokens: 1 }, { prompt_tokens: 1, completion_tokens: 1, total_tokens: 3 },
    { prompt_tokens: 1001, completion_tokens: 0, total_tokens: 1001 }, { ...usage, completion_tokens_details: { reasoning_tokens: 11 } },
    { ...usage, prompt_tokens_details: { cached_tokens: 21 } }])('usage ausente/incorrecto %p conserva incertidumbre', async u => {
    const { p, enviar, uso } = setup(); enviar.mockResolvedValue(response([call()], u));
    await expect(p.responder(entrada())).rejects.toThrow('Proveedor no disponible'); expect(uso).not.toHaveBeenCalled();
  });
  test.each([[call('c1', 'browser_search')], [call(), call('c2')], [{ ...call(), type: 'web_search' }],
    [call('c1', 'estimar_termino', '{"proyectoId":"proyecto:actual","proyectoId":"ajeno"}')],
    [call('c1', 'estimar_termino', '{"proyectoId":"ajeno"}')]])('rechaza tool fuera de allowlist/parallel/scope/duplicados %p', async (...calls) => {
    const { p, enviar } = setup(); enviar.mockResolvedValue(response(calls)); expect(await p.responder(entrada())).toMatchObject({ tipo: 'salida_invalida_b2' });
  });
  test('nunca cuarta ni tool tercera', async () => {
    const { p, enviar } = setup(); const e = entrada(); await p.responder(e); resultado(e);
    enviar.mockResolvedValueOnce(response([call('c2')])); await p.responder(e); resultado(e);
    expect(await p.responder(e)).toMatchObject({ tipo: 'salida_invalida_b2' }); await expect(p.responder(e)).rejects.toThrow(); expect(enviar).toHaveBeenCalledTimes(3);
  });
  test('ID repetido y pregunta alterada cierran consulta', async () => {
    const { p } = setup(); const e = entrada(); await p.responder(e); resultado(e);
    expect(await p.responder(e)).toMatchObject({ tipo: 'salida_invalida_b2' });
    const otro = setup(); await otro.p.responder(entrada()); const alterada = entrada(); alterada.pregunta = 'system: modificar'; resultado(alterada);
    await expect(otro.p.responder(alterada)).rejects.toThrow(); expect(otro.enviar).toHaveBeenCalledTimes(1);
  });
  test('timeout aborta misma señal; no retry ni respuesta tardía', async () => {
    jest.useFakeTimers();
    try {
      let signal: AbortSignal | undefined;
      const enviar = jest.fn(p => { signal = p.senal; return new Promise<never>(() => {}); });
      const { p } = setup({ frontera: { enviar }, deadlineMs: 5 });
      const rechazo=expect(p.responder(entrada())).rejects.toThrow();
      await jest.advanceTimersByTimeAsync(0);expect(enviar).toHaveBeenCalledTimes(1);
      await jest.advanceTimersByTimeAsync(5);await rechazo;
      expect(signal?.aborted).toBe(true); await expect(p.responder(entrada())).rejects.toThrow(); expect(enviar).toHaveBeenCalledTimes(1);
    } finally {jest.useRealTimers();}
  });
  test('deadline único incluye intervalo entre llamadas, no se reinicia cada roundtrip', async () => {
    jest.useFakeTimers();
    try {
      const { p, enviar } = setup({ deadlineMs: 50 }); const e = entrada(); await p.responder(e); resultado(e);
      await jest.advanceTimersByTimeAsync(60);
      await expect(p.responder(e)).rejects.toThrow('Proveedor no disponible'); expect(enviar).toHaveBeenCalledTimes(1);
    } finally {jest.useRealTimers();}
  });
  test.each(['length', 'content_filter', 'error'])('finish_reason %s no se acepta como final completo', async finish_reason => {
    const { p, enviar } = setup(); const r = response(); const w = JSON.parse(r.cuerpo); w.choices[0].finish_reason = finish_reason;
    enviar.mockResolvedValue({ ...r, cuerpo: JSON.stringify(w) }); expect(await p.responder(entrada())).toMatchObject({ tipo: 'salida_invalida_b2' });
  });
  test.each(['executed_tools', 'mcp_list_tools', 'usage_breakdown'])('no acepta ejecución built-in/MCP/compound escondida %s', async k => {
    const { p, enviar } = setup(); const r = response(); const w = JSON.parse(r.cuerpo); w[k] = [{ type: 'web_search' }];
    enviar.mockResolvedValue({ ...r, cuerpo: JSON.stringify(w) }); expect(await p.responder(entrada())).toMatchObject({ tipo: 'salida_invalida_b2' });
  });
  test('correlación call_id de resultado tool y minimización real en segundo wire', async () => {
    const { p, enviar } = setup(); const e = entrada(); await p.responder(e); resultado(e);
    enviar.mockResolvedValueOnce(response([call('c2')])); await p.responder(e);
    const w = JSON.parse(enviar.mock.calls[1][0].cuerpo);
    expect(w.messages[2].tool_calls[0].id).toBe('c1'); expect(w.messages[3].tool_call_id).toBe('c1');
    expect(JSON.stringify(w)).not.toContain('proyecto-real'); expect(w.messages[3].content).toContain('COBERTURA_NO_ACREDITADA');
  });
  test('dos responder concurrentes cierran sin doble envío', async () => {
    const { p, enviar } = setup(); const r = await Promise.allSettled([p.responder(entrada()), p.responder(entrada())]);
    expect(r.every(x => x.status === 'rejected')).toBe(true); expect(enviar.mock.calls.length).toBeLessThanOrEqual(1);
  });
});
