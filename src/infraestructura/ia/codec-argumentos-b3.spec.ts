import { argumentos17A, schemas17A, validarSchema17A } from '../../aplicacion/asistente/schemas-17a';
import { CodecArgumentosB3Invalido, codificarArgumentosB3 as encode,
  decodificarArgumentosB3 as decode, funcionesStrictB3, SchemaStrictB3 } from './codec-argumentos-b3';

const proyecto = 'proyecto-ñ-🧪-e\u0301';
const base = { proyectoId: proyecto };
const filtros = { estado: 'EN_CURSO', responsableId: 'persona-漢字', prioridad: 'URGENTE',
  vencidas: true, page: 123456789, pageSize: 100 };
const tools = funcionesStrictB3();

/** Comprobación local independiente del subset emitido, no aceptación OpenAI. */
function validarWire(s: SchemaStrictB3, v: unknown): void {
  if ('anyOf' in s) {
    if (!s.anyOf.some(r => { try { validarWire(r, v); return true; } catch { return false; } })) throw Error();
    return;
  }
  if (s.type === 'object') {
    expect(v).not.toBeNull(); expect(typeof v).toBe('object'); expect(Array.isArray(v)).toBe(false);
    const o = v as Record<string, unknown>;
    expect(Object.keys(o).sort()).toEqual([...s.required].sort());
    for (const k of s.required) validarWire(s.properties[k]!, o[k]);
  } else if (s.type === 'integer') {
    expect(typeof v).toBe('number'); expect(Number.isInteger(v)).toBe(true);
    if (s.minimum !== undefined) expect(v as number).toBeGreaterThanOrEqual(s.minimum);
    if (s.maximum !== undefined) expect(v as number).toBeLessThanOrEqual(s.maximum);
  } else {
    expect(typeof v).toBe(s.type);
    if (s.enum) expect(s.enum).toContain(v);
  }
}
function verificarSubset(s: SchemaStrictB3, profundidad = 1): void {
  expect(profundidad).toBeLessThanOrEqual(10);
  if ('anyOf' in s) { s.anyOf.forEach(r => verificarSubset(r, profundidad)); return; }
  expect(Object.hasOwn(s, 'default')).toBe(false);
  expect(Object.hasOwn(s, 'tuple')).toBe(false);
  if (s.type === 'object') {
    expect(s.additionalProperties).toBe(false);
    expect([...s.required].sort()).toEqual(Object.keys(s.properties).sort());
    Object.values(s.properties).forEach(r => verificarSubset(r, profundidad + 1));
  }
}
function roundtrip(nombre: string, a: Record<string, unknown>): void {
  const antes = JSON.stringify(a);
  const w = encode(nombre, a, proyecto);
  validarWire(tools.find(t => t.name === nombre)!.parameters, w);
  const serializado = JSON.parse(JSON.stringify(w)) as unknown;
  expect(decode(nombre, serializado, proyecto)).toEqual(a);
  expect(encode(nombre, decode(nombre, w, proyecto), proyecto)).toEqual(w);
  expect(JSON.stringify(a)).toBe(antes);
}

describe('B3 codec aislado de argumentos canónicos', () => {
  it('emite solo las cinco funciones strict; schema JSON inerte y reversible', () => {
    expect(tools.map(t => t.name)).toEqual(Object.keys(schemas17A));
    expect(JSON.parse(JSON.stringify(tools))).toEqual(tools);
    for (const t of tools) {
      expect(Object.keys(t).sort()).toEqual(['name', 'parameters', 'strict', 'type']);
      expect(t.strict).toBe(true); expect(t.type).toBe('function');
      expect('anyOf' in t.parameters).toBe(false);
      verificarSubset(t.parameters);
    }
    expect(JSON.stringify(tools)).not.toMatch(/default|tuple|resultado|credentials|endpoint|model/);
  });
  it.each(tools.map(t => t.name))('roundtrip mínimo %s sin envolver required', nombre => {
    const a = nombre === 'proximos_vencimientos' ? { ...base, ventana: 'HOY' } : base;
    roundtrip(nombre, a);
    expect((encode(nombre, a, proyecto) as Record<string, unknown>).proyectoId).toBe(proyecto);
  });
  it.each(Array.from({ length: 64 }, (_, i) => i))('presencia exacta de los seis opcionales, máscara %i', mask => {
    const a: Record<string, unknown> = { ...base };
    Object.entries(filtros).forEach(([k, v], i) => { if (mask & (1 << i)) a[k] = v; });
    roundtrip('listar_tareas', a);
  });
  it.each(['HOY', 'ESTA_SEMANA', 'PROXIMOS_14_DIAS'])('ventana %s con cuatro combinaciones paginadas', ventana => {
    for (let mask = 0; mask < 4; mask++) {
      const a: Record<string, unknown> = { ...base, ventana };
      if (mask & 1) a.page = 1;
      if (mask & 2) a.pageSize = 20;
      roundtrip('proximos_vencimientos', a);
    }
  });
  it('preserva enums completos y cifras Number originales sin coerción ni safe-integer nuevo', () => {
    for (const estado of ['PENDIENTE', 'EN_CURSO', 'HECHA'])
      for (const prioridad of ['BAJA', 'MEDIA', 'ALTA', 'URGENTE']) roundtrip('listar_tareas', { ...base, estado, prioridad });
    for (const page of [1, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER + 1, Number.MAX_VALUE])
      roundtrip('listar_tareas', { ...base, page, pageSize: 1 });
    // No acepta textos numéricos ni promete recuperar precisión lexical ya perdida en JS.
  });
  it('ausencia no introduce defaults; presente conserva incluso strings vacíos permitidos por schema', () => {
    expect(decode('listar_tareas', encode('listar_tareas', base, proyecto), proyecto)).toEqual(base);
    roundtrip('listar_tareas', { ...base, page: 1, pageSize: 20 });
    expect(() => encode('listar_tareas', { ...base, responsableId: '' }, proyecto)).toThrow(CodecArgumentosB3Invalido);
  });
  it.each([
    ['page', 0], ['page', 1.5], ['page', '1'], ['page', Infinity], ['page', NaN],
    ['page', undefined], ['page', 1n], ['pageSize', 101], ['pageSize', -1],
    ['estado', 'VENCIDA'], ['prioridad', 'alta'], ['vencidas', false], ['vencidas', 1],
  ])('rechaza valor original inválido %s=%s en ambas direcciones', (k, v) => {
    expect(() => encode('listar_tareas', { ...base, [k]: v }, proyecto)).toThrow(CodecArgumentosB3Invalido);
    const w = { ...(encode('listar_tareas', base, proyecto) as object), [k]: { estado: 'presente', valor: v } };
    expect(() => decode('listar_tareas', w, proyecto)).toThrow(CodecArgumentosB3Invalido);
  });
  it('rechaza null en CADA argumento real; null legítimo pertenece a resultados, no al codec', () => {
    for (const t of tools) {
      const s = schemas17A[t.name].argumentos;
      if (!('type' in s) || s.type !== 'object') throw Error();
      const minimo = t.name === 'proximos_vencimientos' ? { ...base, ventana: 'HOY' } : base;
      for (const k of Object.keys(s.properties)) {
        expect(() => encode(t.name, { ...minimo, [k]: null }, proyecto)).toThrow(CodecArgumentosB3Invalido);
        const w = { ...(encode(t.name, minimo, proyecto) as object),
          [k]: s.required.includes(k) ? null : { estado: 'presente', valor: null } };
        expect(() => decode(t.name, w, proyecto)).toThrow(CodecArgumentosB3Invalido);
      }
    }
    const resultado = { datos: [{ id: 't', titulo: 'ñ🧪', estado: 'PENDIENTE', prioridad: 'BAJA',
      fechaLimite: null, proyectoId: proyecto, tareaPadreId: null, responsable: null, vencida: false }],
    meta: { pagina: 1, tamanoPagina: 20, total: 1, totalPaginas: 1 } };
    expect(() => validarSchema17A(schemas17A.listar_tareas.resultado, resultado)).not.toThrow();
    expect(() => encode('listar_tareas', resultado, proyecto)).toThrow(CodecArgumentosB3Invalido);
  });
  it.each([
    null, undefined, [], new Array(2), { estado: 'ausente', valor: null },
    { estado: 'presente' }, { estado: 'otro' }, { estado: 'ausente', extra: 1 },
    { estado: 'presente', valor: 1, extra: 1 }, { estado: 'presente', otro: 1 },
  ])('rechaza envoltorio inválido %# sin reparación', rama => {
    const w = { ...(encode('listar_tareas', base, proyecto) as object), page: rama };
    expect(() => decode('listar_tareas', w, proyecto)).toThrow(CodecArgumentosB3Invalido);
  });
  it('rechaza extras/omisión/nombres desconocidos/batches sin parser vendor ni final', () => {
    for (const nombre of ['escribir', '__proto__', 'constructor', '', ['listar_tareas'], null]) {
      expect(() => encode(nombre, base, proyecto)).toThrow(CodecArgumentosB3Invalido);
      expect(() => decode(nombre, base, proyecto)).toThrow(CodecArgumentosB3Invalido);
    }
    for (const a of [{}, { ...base, extra: 1 }, [base], [base, base], { tipo: 'final', referencias: [] }]) {
      expect(() => encode('obtener_resumen_proyecto', a, proyecto)).toThrow(CodecArgumentosB3Invalido);
      expect(() => decode('obtener_resumen_proyecto', a, proyecto)).toThrow(CodecArgumentosB3Invalido);
    }
    expect(() => decode('listar_tareas', base, proyecto)).toThrow(CodecArgumentosB3Invalido);
  });
  it('usa scope original17A después de desenvolver, sin corregir proyecto ni responsable', () => {
    const w = encode('listar_tareas', { ...base, responsableId: 'persona' }, proyecto);
    expect(() => decode('listar_tareas', w, 'otro-proyecto')).toThrow(CodecArgumentosB3Invalido);
    expect(() => argumentos17A('listar_tareas', { ...base, responsableId: ' ' }, proyecto)).toThrow();
    expect(() => decode('listar_tareas', { ...(w as object), responsableId: { estado: 'presente', valor: ' ' } }, proyecto))
      .toThrow(CodecArgumentosB3Invalido);
  });
  it('inspecciona descriptores sin getters, símbolos ni prototipos; soporta objeto null propio', () => {
    let leido = 0;
    const accessor = Object.defineProperty({}, 'proyectoId', { enumerable: true, get() { leido++; return proyecto; } });
    const simbolo = { ...base, [Symbol('extra')]: true };
    const heredado: unknown = Object.create(base);
    const proto: unknown = Object.create({ otro: 1 }, { proyectoId: { value: proyecto, enumerable: true } });
    const sparse = new Array(1) as unknown[];
    const arrayAccessor = Object.defineProperty([], '0', { get() { leido++; return base; } });
    for (const a of [accessor, simbolo, heredado, proto, sparse, arrayAccessor, new Date(), () => base,
      JSON.parse('{"proyectoId":"x","__proto__":{}}') as unknown]) {
      expect(() => encode('listar_tareas', a, proyecto)).toThrow(CodecArgumentosB3Invalido);
      expect(() => decode('listar_tareas', a, proyecto)).toThrow(CodecArgumentosB3Invalido);
    }
    const getterRama = Object.defineProperty({ estado: 'presente' }, 'valor', { get() { leido++; return 1; } });
    for (const rama of [getterRama, { estado: 'ausente', [Symbol()]: 1 }, Object.create({ estado: 'ausente' }) as unknown])
      expect(() => decode('listar_tareas', { ...(encode('listar_tareas', base, proyecto) as object), page: rama }, proyecto))
        .toThrow(CodecArgumentosB3Invalido);
    expect(leido).toBe(0);
    const nulo = Object.assign(Object.create(null) as Record<string, unknown>, base);
    roundtrip('listar_tareas', nulo);
  });
});
