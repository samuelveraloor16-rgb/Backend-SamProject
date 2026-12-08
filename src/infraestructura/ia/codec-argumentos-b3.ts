import type { NombreTool17A } from '../../dominio/puertos/lectura-retenida-17a.port';
import type { Schema17A } from '../../dominio/puertos/proveedor-ia-17a.port';
import { argumentos17A, schemas17A } from '../../aplicacion/asistente/schemas-17a';
import { copiar17A, objeto17A } from '../../aplicacion/asistente/datos-seguros-17a';

/** Codec puro de argumentos, NO adaptador del puerto ni parser de respuestas. */
const nombres: readonly NombreTool17A[] = Object.freeze([
  'obtener_resumen_proyecto', 'listar_tareas', 'proximos_vencimientos',
  'carga_por_persona', 'estimar_termino',
]);

export class CodecArgumentosB3Invalido extends Error {
  constructor() { super('Codec inválido'); this.name = 'CodecArgumentosB3Invalido'; }
}
function fallo(): never { throw new CodecArgumentosB3Invalido(); }
function cerrado<T>(operacion: () => T): T {
  try { return operacion(); } catch { return fallo(); }
}
function nombreCanonico(nombre: unknown): NombreTool17A {
  if (typeof nombre !== 'string' || !nombres.includes(nombre as NombreTool17A)) return fallo();
  return nombre as NombreTool17A;
}
function schemaObjeto(nombre: NombreTool17A) {
  const s = schemas17A[nombre].argumentos;
  if (!('type' in s) || s.type !== 'object') return fallo();
  return s;
}

/** Subconjunto exacto usado por los argumentos actuales; no compilador genérico. */
export type SchemaStrictB3 =
  | { type: 'string'; enum?: readonly string[] }
  | { type: 'integer'; minimum?: number; maximum?: number }
  | { type: 'boolean'; enum?: readonly boolean[] }
  | { type: 'object'; properties: Readonly<Record<string, SchemaStrictB3>>;
      required: readonly string[]; additionalProperties: false }
  | { anyOf: readonly SchemaStrictB3[] };

function objetoStrict(properties: Record<string, SchemaStrictB3>): SchemaStrictB3 {
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties: false };
}
function escalar(s: Schema17A): SchemaStrictB3 {
  if (!('type' in s)) return fallo();
  switch (s.type) {
    case 'string':
      if (s.format) return fallo();
      return s.enum ? { type: 'string', enum: [...s.enum] } : { type: 'string' };
    case 'integer': {
      // default es informativo17A: jamás se aplica ni se emite al proveedor.
      const out: SchemaStrictB3 = { type: 'integer' };
      if (s.minimum !== undefined) out.minimum = s.minimum;
      if (s.maximum !== undefined) out.maximum = s.maximum;
      return out;
    }
    case 'boolean': return s.const === undefined ? { type: 'boolean' } : { type: 'boolean', enum: [s.const] };
    default: return fallo(); // null/arrays/tuple/resultados no son inputs actuales.
  }
}
function parametros(nombre: NombreTool17A): SchemaStrictB3 {
  const s = schemaObjeto(nombre);
  const properties: Record<string, SchemaStrictB3> = {};
  for (const [k, v] of Object.entries(s.properties)) {
    const valor = escalar(v);
    properties[k] = s.required.includes(k) ? valor : { anyOf: [
      objetoStrict({ estado: { type: 'string', enum: ['ausente'] } }),
      objetoStrict({ estado: { type: 'string', enum: ['presente'] }, valor }),
    ] };
  }
  return objetoStrict(properties);
}

export interface FuncionStrictB3 {
  readonly type: 'function'; readonly name: NombreTool17A;
  readonly strict: true; readonly parameters: SchemaStrictB3;
}
/** Sin EntradaB2/schema externo: siempre lee la única definición canónica17A. */
export function funcionesStrictB3(): readonly FuncionStrictB3[] {
  return cerrado(() => copiar17A(nombres.map(name => ({
    type: 'function', name, strict: true, parameters: parametros(name),
  }))) as readonly FuncionStrictB3[]);
}

export function codificarArgumentosB3(nombre: unknown, argumentos: unknown, proyectoId: string): unknown {
  return cerrado(() => {
    const n = nombreCanonico(nombre);
    const a = objeto17A(argumentos17A(n, argumentos, proyectoId).argumentos);
    const s = schemaObjeto(n);
    const wire: Record<string, unknown> = {};
    for (const k of Object.keys(s.properties)) {
      wire[k] = s.required.includes(k) ? a[k] : Object.hasOwn(a, k)
        ? { estado: 'presente', valor: a[k] } : { estado: 'ausente' };
    }
    return copiar17A(wire);
  });
}

export function decodificarArgumentosB3(nombre: unknown, wire: unknown, proyectoId: string): unknown {
  return cerrado(() => {
    const n = nombreCanonico(nombre);
    const s = schemaObjeto(n);
    const w = objeto17A(wire);
    const keys = Object.keys(s.properties);
    if (Object.keys(w).length !== keys.length || keys.some(k => !Object.hasOwn(w, k))) return fallo();
    const a: Record<string, unknown> = {};
    for (const k of keys) {
      if (s.required.includes(k)) { a[k] = w[k]; continue; }
      const rama = objeto17A(w[k]);
      const presentes = Object.keys(rama);
      if (rama.estado === 'ausente' && presentes.length === 1) continue;
      if (rama.estado !== 'presente' || presentes.length !== 2 || !Object.hasOwn(rama, 'valor')) return fallo();
      a[k] = rama.valor;
    }
    // Autoridad original, incluyendo scope17A; solo retorna después de validar.
    return argumentos17A(n, a, proyectoId).argumentos;
  });
}
