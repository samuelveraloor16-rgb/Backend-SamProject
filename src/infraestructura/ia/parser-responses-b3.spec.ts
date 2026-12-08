import { parsearResponsesB3, formatoFinalPrivadoB3, RespuestaResponsesB3Invalida } from './parser-responses-b3';
import { codificarArgumentosB3 } from './codec-argumentos-b3';
import { schemas17A, validarSchema17A } from '../../aplicacion/asistente/schemas-17a';
import { renderRespuesta17A, type ResultadoPublico17A } from '../../aplicacion/asistente/render-respuesta-17a';
import { OrquestadorAsistente17A, type Control17A } from '../../aplicacion/asistente/orquestador-17a';
import { RegistroHerramientasAsistente } from '../../aplicacion/asistente/registro-herramientas-17a';
import { CapturaHerramientas17A, type FuentesRetenidas17A } from '../../aplicacion/asistente/captura-herramientas-17a';
import { Guarda17A } from '../../aplicacion/asistente/guarda-17a';
import { fallo } from '../../aplicacion/asistente/obtener-resumen-proyecto';
import type { EntradaProveedor17A, PuertoProveedorIA } from '../../dominio/puertos/proveedor-ia-17a.port';
import type { NombreTool17A } from '../../dominio/puertos/lectura-retenida-17a.port';
import type { InstantaneaListadoAsistente } from '../../dominio/puertos/listar-tareas-asistente.port';
import { PrismaListarTareasAsistente } from '../repositorios/prisma-listar-tareas-asistente';
import type { PrismaService } from '../prisma/prisma.service';

const proyecto = 'proyecto-ñ-e\u0301';
const corte = '2026-12-01T11:22:33.000Z';
const estimacion = { proyectoId: proyecto, calculadoEn: corte, tareasRestantes: 37,
  estimacion: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } };
const resultados: ResultadoPublico17A[] = [{ nombre: 'estimar_termino', datos: estimacion }];
const ref = (resultado = 0, ruta: (string | number)[] = []) => ({ resultado, ruta });
const finalBody = (referencias: unknown = [ref()]) => ({ tipo: 'final', referencias });
function message(body: unknown = finalBody()) {
  return { id: 'msg_sintetico', type: 'message', role: 'assistant', status: 'completed',
    content: [{ type: 'output_text', text: JSON.stringify(body), annotations: [], logprobs: [] }] };
}
function response(output: unknown[] = [message()]) {
  return { id: 'resp_sintetico', object: 'response', created_at: 1796124153, model: 'candidato-provisional-fixture',
    status: 'completed', error: null, incomplete_details: null, output, background: false,
    parallel_tool_calls: false, text: { format: formatoFinalPrivadoB3 }, metadata: {}, usage: null };
}
function call(nombre: NombreTool17A = 'listar_tareas', args: unknown = { proyectoId: proyecto }) {
  return { id: 'fc_sintetico', type: 'function_call', status: 'completed', call_id: 'call_sintetico', name: nombre,
    arguments: JSON.stringify(codificarArgumentosB3(nombre, args, proyecto)) };
}
function parse(x: unknown, rs = resultados) { return parsearResponsesB3(x, proyecto, rs); }
function invalid(x: unknown, tipo = 'VALIDACION') {
  try { parse(x); throw new Error('Aceptado'); } catch (e) {
    expect(e).toBeInstanceOf(RespuestaResponsesB3Invalida);
    expect((e as RespuestaResponsesB3Invalida).tipo).toBe(tipo);
    expect((e as Error).message).toBe('Respuesta no utilizable');
  }
}

describe('B3 Responses completo: fixtures NUEVAS, subset privado fail-closed', () => {
  test.each<NombreTool17A>(['obtener_resumen_proyecto', 'listar_tareas', 'proximos_vencimientos', 'carga_por_persona', 'estimar_termino'])
  ('decodifica %s con codec y argumentos17A originales', nombre => {
    const args = { proyectoId: proyecto, ...(nombre === 'proximos_vencimientos' ? { ventana: 'HOY' } : {}) };
    const r = response([call(nombre, args)]);
    expect(parse(r)).toEqual({ tipo: 'herramienta', nombre, argumentos: args });
    expect(parse(JSON.stringify(r))).toEqual(parse(r));
  });
  test('opcionales sin default ni coerción y Unicode literal', () => {
    const args = { proyectoId: proyecto, responsableId: 'Á-e\u0301', estado: 'EN_CURSO', page: 17, pageSize: 100, vencidas: true };
    expect(parse(response([call('listar_tareas', args)]))).toEqual({ tipo: 'herramienta', nombre: 'listar_tareas', argumentos: args });
    const c = call(); delete (c as Partial<typeof c>).status; delete (c as Partial<typeof c>).id;
    expect(parse(response([c]))).toEqual({ tipo: 'herramienta', nombre: 'listar_tareas', argumentos: { proyectoId: proyecto } });
  });
  test('final solo selecciona datos originales, sin texto ni números inventados', () => {
    validarSchema17A(schemas17A.estimar_termino.resultado, estimacion);
    const f = parse(response()); expect(f).toEqual(finalBody());
    expect(Object.keys(f)).toEqual(['tipo', 'referencias']);
    if (f.tipo !== 'final') throw new Error('fixture');
    const rendered = renderRespuesta17A(f.referencias, resultados);
    expect(rendered).toContain('37'); expect(rendered).toContain(proyecto); expect(rendered).toContain(corte);
    expect(rendered).toContain('COBERTURA_NO_ACREDITADA'); expect(rendered).not.toContain('99999');
  });
  test('schema privado raíz objeto, required-all, extrasfalse, sin sexta tool', () => {
    const f = formatoFinalPrivadoB3 as { type: string; strict: boolean; schema: { type: string; required: string[]; additionalProperties: boolean } };
    expect(f.type).toBe('json_schema'); expect(f.strict).toBe(true); expect(f.schema.type).toBe('object');
    expect(f.schema.required).toEqual(['tipo', 'referencias']); expect(f.schema.additionalProperties).toBe(false);
    expect(Object.keys(schemas17A)).toHaveLength(5);
  });
  test.each(['failed', 'incomplete', 'in_progress', 'queued', 'cancelled'])('status %s no libera nada', status => {
    invalid({ ...response(), status }, 'NO_DISPONIBLE');
  });
  test.each([{ error: { code: 'server_error', message: 'contenido privado' } },
    { incomplete_details: { reason: 'max_output_tokens' } }])('flags incluso con completed invalidan', flag => {
    invalid({ ...response(), ...flag }, 'NO_DISPONIBLE');
  });
  test.each(['incomplete', 'in_progress'])('estado item %s', status => {
    invalid(response([{ ...call(), status }]), 'NO_DISPONIBLE');
    invalid(response([{ ...message(), status }]), 'NO_DISPONIBLE');
  });
  test.each([false, true])('refusal solo o mezclado %s invalida integral', mixed => {
    const m = message();
    invalid(response([{ ...m, content: [...(mixed ? m.content : []), { type: 'refusal', refusal: 'privado' }] }]), 'NO_DISPONIBLE');
  });
  test.each([[], [call(), call()], [message(), message()], [call(), message()], [message(), call()],
    [{ type: 'reasoning', summary: [] }], [{ type: 'web_search_call', status: 'completed' }],
    [call(), { type: 'unknown' }]].map(output => ({ output })))('cero/múltiples/mixto/unknown %#', ({ output }) => invalid(response(output)));
  test.each(['', '{', '{} trailing', '[]', 'null', '{"__proto__":{}}', '{"constructor":1}', '{"proyectoId":null}',
    '{"proyectoId":"otro"}', '{"proyectoId":"proyecto-ñ-é","page":1}'])('arguments raw inválido %s', args => {
    invalid(response([{ ...call(), arguments: args }]));
  });
  test.each(['crear_tarea', 'final', 'LISTAR_TAREAS', 'constructor'])('nombre desconocido %s', name => {
    invalid(response([{ ...call(), name }]));
  });
  test.each([{ page: { estado: 'presente', valor: null } }, { page: { estado: 'presente', valor: 0 } },
    { pageSize: { estado: 'presente', valor: 101 } }, { estado: { estado: 'presente', valor: 'VENCIDA' } },
    { vencidas: { estado: 'presente', valor: false } }, { prioridad: { estado: 'presente', valor: 'inventada' } },
    { page: { estado: 'ausente', valor: 1 } }, { autorizado: true }])('wire args negativo %j', patch => {
    const c = call(); c.arguments = JSON.stringify({ ...(JSON.parse(c.arguments) as object), ...patch }); invalid(response([c]));
  });
  test.each(['Son 99999 tareas', '{} basura', '[{"tipo":"final"}]', '{', 'null',
    JSON.stringify({ ...finalBody(), respuesta: '99999' }), JSON.stringify({ ...finalBody(), authorized: true, token: 'x' }),
    JSON.stringify({ tipo: 'herramienta', nombre: 'estimar_termino', argumentos: { proyectoId: proyecto } })])
  ('output_text no es prosa/repair/segunda ruta %s', text => {
    const m = message(); m.content[0]!.text = text; invalid(response([m]));
  });
  test.each([[ref(9)], [ref(0, ['ritmo'])], [ref(0, ['constructor'])], [ref(0, ['__proto__'])],
    [ref(), ref()], [ref(0.5)], [ref(0, ['tareasRestantes', 0])], [ref(0, ['tareasRestantes', 'toString'])], [],
    [{ ...ref(), autorizado: true }]].map(refs => ({ refs })))('referencias con renderer original %#', ({ refs }) => invalid(response([message(finalBody(refs))])));
  test('índice fraccionario array real backend rechazado por renderer original', () => {
    const rs: ResultadoPublico17A[] = [{ nombre: 'listar_tareas', datos: snapshot().listado }];
    expect(() => parse(response([message(finalBody([ref(0, ['datos', 0.5])]))]), rs)).toThrow(RespuestaResponsesB3Invalida);
  });
  test.each(['user', 'system'])('rol no asistente %s', role => invalid(response([{ ...message(), role }])));
  test('phase comentario, anotaciones, contenido duplicado y agregado SDK rechazados', () => {
    const m = message(); invalid(response([{ ...m, phase: 'commentary' }]));
    invalid(response([{ ...m, content: [...m.content, ...m.content] }]));
    invalid(response([{ ...m, content: [{ ...m.content[0], annotations: [{ type: 'url_citation' }] }] }]));
    invalid({ ...response(), output_text: JSON.stringify(finalBody()) });
  });
  test.each(['', '{', '{} trailing', '[]', 'null', '{"decision":{"tipo":"final"}}'])('raw envelope %s', raw => invalid(raw));
  test('raw envelope no oculta segunda decisión con clave duplicada', () => {
    const raw = JSON.stringify(response());
    invalid(raw.replace('"output":', '"output":[],"output":'));
  });
  test('argumentos con clave duplicada incluso escape Unicode no se reparan', () => {
    invalid(response([{ ...call(), arguments: `{"proyectoId":"otro","proyecto\\u0049d":${JSON.stringify(proyecto)}}` }]));
  });
  test('final con claves duplicadas no se acepta por last-key-wins', () => {
    const m = message(); m.content[0]!.text = '{"tipo":"herramienta","tipo":"final","referencias":[{"resultado":0,"ruta":[]}]}';
    invalid(response([m]));
  });
  test('extras, prototypes, getters, symbols, arrays con props sin ejecutarlos', () => {
    const getter = jest.fn(() => 'completed');
    const a = response(); Object.defineProperty(a, 'status', { get: getter }); invalid(a);
    invalid(Object.create(response()));
    invalid({ ...response(), [Symbol('x')]: 1 }); invalid({ ...response(), authorized: true });
    const b = response(); Object.defineProperty(b.output, 'extra', { value: true }); invalid(b);
    const c = response(); Object.defineProperty(c.output, '0', { get: getter }); invalid(c);
    invalid({ ...response(), output: Array(1) });
    expect(getter).not.toHaveBeenCalled();
  });
});

function snapshot(): InstantaneaListadoAsistente {
  return { espacioId: 'espacio-servidor', listado: { datos: [{ id: 'tarea-ñ', titulo: 'Á-e\u0301 🧭: NO ejecutar ${99999}',
    estado: 'EN_CURSO', prioridad: 'ALTA', fechaLimite: null, proyectoId: proyecto, tareaPadreId: null,
    responsable: { id: 'persona-ñ', nombre: 'Zoë 李 e\u0301' }, vencida: false }],
  meta: { pagina: 1, tamanoPagina: 1, total: 2, totalPaginas: 2 } },
  contextos: ['tarea-ñ', 'no-seleccionada'].map(id => ({ id, proyectoId: proyecto, tareaPadreId: null, tareaPadre: null })) };
}
type Paso = (entrada: EntradaProveedor17A) => unknown | Promise<unknown>;
/** Adaptador de TEST del puerto original; nunca registrado/importado por17A. */
function escenario(pasos: Paso[]) {
  const estado = { usuario: 'actor-servidor', activo: true, visible: true,
    contextos: snapshot().contextos.map(t => ({ ...t, responsableId: t.id === 'tarea-ñ' ? 'persona-ñ' : null })),
    miembros: [{ usuarioId: 'persona-ñ' }] };
  const identidad = { verificarActual: jest.fn(async () => estado.usuario ? { usuarioId: estado.usuario } : null) };
  const acceso = { leerActual: jest.fn(async () => estado.visible ? { espacioId: 'espacio-servidor', asistenteActivo: estado.activo } : null) };
  const prismaRaiz = { tarea: { findMany: jest.fn(async (a: { where: { id: { in: string[] } } }) =>
    estado.contextos.filter(t => a.where.id.in.includes(t.id))) },
    membresia: { findMany: jest.fn(async () => estado.miembros) } };
  const revalidar = new PrismaListarTareasAsistente(prismaRaiz as unknown as PrismaService);
  const lecturas: InstantaneaListadoAsistente[] = [];
  const repo = { leerPagina: jest.fn(async () => {
    const x = snapshot();
    if (lecturas.length) {
      x.contextos.forEach(t => { t.id = `segunda-${t.id}`; });
      x.listado.datos[0]!.id = 'segunda-tarea-ñ';
      estado.contextos.push(...x.contextos.map(t => ({ ...t, responsableId: t.id === 'segunda-tarea-ñ' ? 'persona-ñ' : null })));
    }
    lecturas.push(x); return x;
  }),
    verificarRelacionesActuales: revalidar.verificarRelacionesActuales.bind(revalidar) };
  const noUsada = (): never => { throw new Error('Fuente no prevista'); };
  const fuentes: FuentesRetenidas17A = { listar: () => repo, resumen: noUsada, proximos: noUsada, carga: noUsada, estimacion: noUsada };
  let indice = 0; let control!: Control17A;
  const entradas: EntradaProveedor17A[] = [];
  const proveedor: PuertoProveedorIA = { responder: async entrada => {
    entradas.push(entrada);
    const raw = await pasos[indice++]!(entrada);
    try { return parsearResponsesB3(raw, proyecto, entrada.resultados); }
    catch (e) {
      // Mapeo técnico EXCLUSIVO TEST: 17A preserva su semántica original.
      if (e instanceof RespuestaResponsesB3Invalida && e.tipo === 'VALIDACION') return {};
      throw e;
    }
  } };
  const orquestador = new OrquestadorAsistente17A(proveedor, c => {
    control = c;
    const guarda = new Guarda17A(identidad, acceso, proyecto, 'espacio-servidor', 'actor-servidor');
    return { registro: new RegistroHerramientasAsistente(new CapturaHerramientas17A(fuentes, identidad, acceso, guarda), proyecto),
      verificarActual: () => guarda.verificarActual() };
  }, { maxIteraciones: 3, deadlineTotalMs: 15000 });
  return { orquestador, estado, repo, lecturas, entradas, prismaRaiz, acceso, control: () => control };
}
const toolStep = () => response([call('listar_tareas', { proyectoId: proyecto, pageSize: 1 })]);
const finalStep = () => response([message(finalBody([ref(0, ['datos']), ref(0, ['meta'])]))]);

describe('B3 integración LOCAL: orquestador/captura/guardas/revalidación/render17A ORIGINALES', () => {
  test('retiene originales, preserva identidades/cifras/contexto sin interpretar texto', async () => {
    const c = escenario([toolStep, e => {
      expect(Object.keys(e)).toEqual(['pregunta', 'herramientas', 'resultados']);
      expect(JSON.stringify(e)).not.toMatch(/contextos|verificarActual|actor-servidor|espacio-servidor/);
      expect(Object.isFrozen(e.resultados)).toBe(true); return finalStep();
    }]);
    const r = await c.orquestador.ejecutar('consulta');
    const rs: ResultadoPublico17A[] = [{ nombre: 'listar_tareas', datos: snapshot().listado }];
    expect(r).toEqual({ ok: true, datos: { respuesta: renderRespuesta17A(finalBody([ref(0, ['datos']), ref(0, ['meta'])]).referencias, rs) } });
    expect(JSON.stringify(r)).toContain('Zoë 李 é'); expect(JSON.stringify(r)).toContain('${99999}');
    expect(c.entradas).toHaveLength(2); expect(c.repo.leerPagina).toHaveBeenCalledTimes(1);
    expect(c.prismaRaiz.tarea.findMany).toHaveBeenCalled(); expect(() => c.control().comprobar()).toThrow();
  });
  test.each(['fuera-proyecto', 'revocada', 'padre-ajeno', 'miembro-retirado'])('revalida TODA población no seleccionada: %s', tipo => {
    const c = escenario([toolStep, () => {
      if (tipo === 'fuera-proyecto') c.estado.contextos[1]!.proyectoId = 'otro';
      if (tipo === 'revocada') c.estado.contextos.pop();
      if (tipo === 'padre-ajeno') Object.assign(c.estado.contextos[1]!, { tareaPadreId: 'padre', tareaPadre: { id: 'padre', proyectoId: 'otro', tareaPadreId: null } });
      if (tipo === 'miembro-retirado') c.estado.miembros = [];
      return response([message(finalBody([ref(0, ['meta'])]))]);
    }]);
    return expect(c.orquestador.ejecutar('consulta')).resolves.toEqual(fallo('NO_DISPONIBLE'));
  });
  test('revocación de resultado NO seleccionado invalida colección integral', async () => {
    const c = escenario([toolStep, toolStep, () => {
      // Primer slot conserva su original incluso si se muta la fuente devuelta.
      c.lecturas[0]!.contextos.length = 0;
      c.estado.contextos = c.estado.contextos.filter(t => t.id !== 'no-seleccionada');
      return response([message(finalBody([ref(1, ['meta'])]))]);
    }]);
    expect(await c.orquestador.ejecutar('consulta')).toEqual(fallo('NO_DISPONIBLE'));
    expect(c.entradas).toHaveLength(3); expect(c.repo.leerPagina).toHaveBeenCalledTimes(2);
  });
  test.each(['actor', 'espacio', 'flag'])('guarda servidor revocada %s, no flag LLM', async tipo => {
    const c = escenario([toolStep, () => {
      if (tipo === 'actor') c.estado.usuario = '';
      if (tipo === 'espacio') c.estado.visible = false;
      if (tipo === 'flag') c.estado.activo = false;
      return finalStep();
    }]);
    expect(await c.orquestador.ejecutar('consulta')).toEqual(fallo(tipo === 'actor' ? 'NO_AUTENTICADO' : tipo === 'espacio' ? 'NO_ENCONTRADO' : 'NO_PERMITIDO'));
  });
  test('operación anterior no presta resultados al final de otra', async () => {
    const c = escenario([toolStep, finalStep, finalStep]);
    expect((await c.orquestador.ejecutar('primera')).ok).toBe(true);
    expect(await c.orquestador.ejecutar('segunda')).toEqual(fallo('VALIDACION'));
    expect(c.entradas[2]!.resultados).toHaveLength(0);
  });
  test('fuente con relaciones de otro proyecto falla antes de retener/publicar', async () => {
    const c = escenario([toolStep, finalStep]); c.estado.contextos[0]!.proyectoId = 'proyecto-ajeno';
    expect(await c.orquestador.ejecutar('consulta')).toEqual(fallo('NO_DISPONIBLE'));
    expect(c.entradas).toHaveLength(1);
  });
  test('modelo no puede suministrar resultados/scoping/autorización', async () => {
    const c = escenario([toolStep, () => ({ ...response(), resultados: resultados, proyectoId: proyecto, authorized: true })]);
    expect(await c.orquestador.ejecutar('consulta')).toEqual(fallo('VALIDACION'));
  });
  test('revocación en última guarda tras render descarta respuesta completa', async () => {
    let final = false; let accesosTrasFinal = 0;
    const c = escenario([toolStep, () => { final = true; return finalStep(); }]);
    c.acceso.leerActual.mockImplementation(async () => {
      if (final && ++accesosTrasFinal === 3) c.estado.activo = false;
      return { espacioId: 'espacio-servidor', asistenteActivo: c.estado.activo };
    });
    expect(await c.orquestador.ejecutar('consulta')).toEqual(fallo('NO_PERMITIDO'));
    expect(accesosTrasFinal).toBe(3);
  });
  test('sin logs de contenido ante fallo posterior a retención', async () => {
    const spies = [jest.spyOn(console, 'log'), jest.spyOn(console, 'warn'), jest.spyOn(console, 'error')];
    try {
      const c = escenario([toolStep, () => { throw new Error('secreto sintético'); }]);
      expect(await c.orquestador.ejecutar('consulta privada')).toEqual(fallo('NO_DISPONIBLE'));
      spies.forEach(s => expect(s).not.toHaveBeenCalled());
    } finally { spies.forEach(s => s.mockRestore()); }
  });
  test.each(['throw', 'refusal', 'invalid-ref', 'modelo-authorized'])('fallo después de retener %s no entrega parcial', async tipo => {
    const c = escenario([toolStep, () => {
      if (tipo === 'throw') throw new Error('contenido confidencial');
      if (tipo === 'refusal') return response([{ ...message(), content: [{ type: 'refusal', refusal: 'privado' }] }]);
      if (tipo === 'modelo-authorized') return response([message({ ...finalBody(), authorized: true, token: 'falso' })]);
      return response([message(finalBody([ref(), ref(8)]))]);
    }]);
    expect(await c.orquestador.ejecutar('consulta')).toEqual(fallo(['throw', 'refusal'].includes(tipo) ? 'NO_DISPONIBLE' : 'VALIDACION'));
  });
  test('máximo3 incluida final: dos tools y final válidos', async () => {
    const c = escenario([toolStep, toolStep, () => response([message(finalBody([ref(1)]))])]);
    expect((await c.orquestador.ejecutar('consulta')).ok).toBe(true);
    expect(c.entradas).toHaveLength(3); expect(c.repo.leerPagina).toHaveBeenCalledTimes(2);
  });
  test('tercera tool sin final no se ejecuta y no hay cuarta llamada', async () => {
    const c = escenario([toolStep, toolStep, toolStep, finalStep]);
    expect(await c.orquestador.ejecutar('consulta')).toEqual(fallo('NO_DISPONIBLE'));
    expect(c.entradas).toHaveLength(3); expect(c.repo.leerPagina).toHaveBeenCalledTimes(2);
  });
});

describe('B3 deadline TOTAL15s simulado: descarte local, NO cancelación remota/SQL', () => {
  beforeEach(() => jest.useFakeTimers()); afterEach(() => jest.useRealTimers());
  test.each(['resolve', 'reject'])('proveedor tardío %s tras retención no continúa ni publica', async tipo => {
    let resolver!: (x: unknown) => void; let rechazar!: (e: Error) => void;
    const tarde = new Promise<unknown>((resolve, reject) => { resolver = resolve; rechazar = reject; });
    const c = escenario([toolStep, () => tarde, finalStep]);
    const tarea = c.orquestador.ejecutar('consulta'); await jest.advanceTimersByTimeAsync(15001);
    expect(await tarea).toEqual(fallo('NO_DISPONIBLE'));
    expect(c.entradas).toHaveLength(2); expect(c.repo.leerPagina).toHaveBeenCalledTimes(1);
    const guardas = c.prismaRaiz.tarea.findMany.mock.calls.length;
    if (tipo === 'resolve') resolver(finalStep()); else rechazar(new Error('secreto tardío'));
    await jest.advanceTimersByTimeAsync(1);
    expect(c.entradas).toHaveLength(2); expect(c.prismaRaiz.tarea.findMany).toHaveBeenCalledTimes(guardas);
    expect(jest.getTimerCount()).toBe(0); expect(() => c.control().comprobar()).toThrow();
  });
  test('dos llamadas comparten deadline, no15s por llamada', async () => {
    const c = escenario([() => { jest.advanceTimersByTime(8000); return toolStep(); },
      () => { jest.advanceTimersByTime(8000); return finalStep(); }]);
    const tarea = c.orquestador.ejecutar('consulta'); await jest.advanceTimersByTimeAsync(0);
    expect(await tarea).toEqual(fallo('NO_DISPONIBLE')); expect(c.entradas).toHaveLength(2);
    expect(c.repo.leerPagina).toHaveBeenCalledTimes(1); expect(jest.getTimerCount()).toBe(0);
  });
  test('cancelación best-effort solo capa TEST: rechaza pendiente, sin AbortSignal en puerto', async () => {
    let cancelar!: () => void;
    const pendiente = new Promise<never>((_r, reject) => { cancelar = () => reject(new Error('cancelado local')); });
    const c = escenario([toolStep, () => pendiente]);
    const tarea = c.orquestador.ejecutar('consulta'); await jest.advanceTimersByTimeAsync(0);
    cancelar(); await jest.advanceTimersByTimeAsync(0);
    expect(await tarea).toEqual(fallo('NO_DISPONIBLE')); expect(c.entradas).toHaveLength(2);
    expect(jest.getTimerCount()).toBe(0);
  });
});
