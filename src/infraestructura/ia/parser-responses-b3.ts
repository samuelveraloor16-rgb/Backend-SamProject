import type { NombreTool17A } from '../../dominio/puertos/lectura-retenida-17a.port';
import type { Schema17A } from '../../dominio/puertos/proveedor-ia-17a.port';
import { array17A, claves17A, copiar17A, objeto17A } from '../../aplicacion/asistente/datos-seguros-17a';
import { validarSchema17A } from '../../aplicacion/asistente/schemas-17a';
import { renderRespuesta17A, type ResultadoPublico17A } from '../../aplicacion/asistente/render-respuesta-17a';
import { decodificarArgumentosB3 } from './codec-argumentos-b3';

/** Política PRIVADA de fixture para text.format; NO aceptación por una API. */
const schemaFinal: Schema17A = { type: 'object', properties: {
  tipo: { type: 'string', enum: ['final'] },
  referencias: { type: 'array', items: { type: 'object', properties: {
    resultado: { type: 'integer', minimum: 0 },
    ruta: { type: 'array', items: { anyOf: [{ type: 'string' }, { type: 'integer', minimum: 0 }] } },
  }, required: ['resultado', 'ruta'], additionalProperties: false } },
}, required: ['tipo', 'referencias'], additionalProperties: false };
export const formatoFinalPrivadoB3 = copiar17A({ type: 'json_schema', name: 'referencias_b3', strict: true, schema: schemaFinal });

/** Compatible con la salida consumida por17A; no amplía su puerto. */
export type SalidaProveedorB3 =
  | { readonly tipo: 'herramienta'; readonly nombre: NombreTool17A; readonly argumentos: unknown }
  | { readonly tipo: 'final'; readonly referencias: unknown };
export class RespuestaResponsesB3Invalida extends Error {
  constructor(readonly tipo: 'VALIDACION' | 'NO_DISPONIBLE') {
    super('Respuesta no utilizable'); this.name = 'RespuestaResponsesB3Invalida';
  }
}
function fallo(tipo: 'VALIDACION' | 'NO_DISPONIBLE' = 'VALIDACION'): never {
  throw new RespuestaResponsesB3Invalida(tipo);
}
function texto(x: unknown): asserts x is string { if (typeof x !== 'string' || !x.trim()) fallo(); }
function json(x: unknown): unknown {
  texto(x);
  const parsed: unknown = JSON.parse(x); // gramática completa, trailing/truncado sin repair
  // JSON.parse pierde claves repetidas: impedir decisiones ocultas por last-key-wins.
  // Solo recorrido lexical JSON ya válido; nunca evalúa instrucciones/plantillas.
  const tokens = x.match(/"(?:[^"\\]|\\.)*"|true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|[{}[\],:]/g) ?? [];
  let i = 0;
  const visitar = (): void => {
    const token = tokens[i++];
    if (token === '{') {
      const keys = new Set<string>();
      while (tokens[i] !== '}') {
        const key = JSON.parse(tokens[i++]!) as string;
        if (keys.has(key)) fallo(); keys.add(key);
        i++; visitar();
        if (tokens[i] !== ',') break; i++;
      }
      i++;
    } else if (token === '[') {
      while (tokens[i] !== ']') { visitar(); if (tokens[i] !== ',') break; i++; }
      i++;
    }
  };
  visitar(); if (i !== tokens.length) fallo();
  return copiar17A(parsed);
}
/** Misma gramática cerrada para el adaptador Chat Completions; no conversión de wire implícita. */
export { json as parsearJsonUnicoB3 };

/**
 * Responses COMPLETO, no SSE/SDK/output_text agregado/B2. Una decisión exacta.
 * proyectoId y resultados provienen del servidor, nunca de este cuerpo/modelo.
 * Renderer original acredita referencias, NO autorización: solo17A con sus
 * lecturas retenidas y guardas puede liberar la respuesta al usuario.
 */
export function parsearResponsesB3(crudo: unknown, proyectoId: string,
  resultados: ResultadoPublico17A[], observar?: (etapa: 'FINAL_JSON_SCHEMA_ERROR' | 'FINAL_REFERENCIA_ERROR' | 'TOOL_ARGUMENTOS_ERROR') => void): SalidaProveedorB3 {
  try {
    const r = objeto17A(typeof crudo === 'string' ? json(crudo) : copiar17A(crudo));
    claves17A(r, ['id', 'object', 'created_at', 'model', 'status', 'error', 'incomplete_details', 'output'],
      ['access_programs', 'instructions', 'metadata', 'parallel_tool_calls', 'temperature', 'tool_choice', 'tools',
        'top_p', 'background', 'completed_at', 'conversation', 'max_output_tokens', 'max_tool_calls',
        'previous_response_id', 'prompt', 'prompt_cache_key', 'reasoning', 'safety_identifier', 'service_tier',
        'store', 'text', 'top_logprobs', 'truncation', 'usage', 'user']);
    texto(r.id); texto(r.model); texto(proyectoId);
    if (r.object !== 'response' || typeof r.created_at !== 'number' || !Number.isFinite(r.created_at)) fallo();
    if (!['completed', 'failed', 'in_progress', 'cancelled', 'queued', 'incomplete'].includes(r.status as string)) fallo();
    if (r.status !== 'completed' || r.error !== null || r.incomplete_details !== null) fallo('NO_DISPONIBLE');
    const output = array17A(r.output);
    // No first-call-wins ni descarte silencioso de reasoning u otros tipos.
    if (output.length !== 1) fallo();
    const item = objeto17A(output[0]);
    if (item.type === 'function_call') {
      claves17A(item, ['type', 'call_id', 'name', 'arguments'], ['id', 'status']);
      texto(item.call_id); if (Object.hasOwn(item, 'id')) texto(item.id);
      if (Object.hasOwn(item, 'status') && item.status !== 'completed') fallo('NO_DISPONIBLE');
      let argumentos: unknown;
      try { argumentos = decodificarArgumentosB3(item.name, json(item.arguments), proyectoId); }
      catch (error) { observar?.('TOOL_ARGUMENTOS_ERROR'); throw error; }
      return copiar17A({ tipo: 'herramienta', nombre: item.name, argumentos }) as SalidaProveedorB3;
    }
    if (item.type !== 'message') fallo();
    claves17A(item, ['type', 'id', 'role', 'status', 'content'], ['phase']); texto(item.id);
    if (item.role !== 'assistant') fallo();
    if (item.status !== 'completed') fallo('NO_DISPONIBLE');
    if (Object.hasOwn(item, 'phase') && item.phase !== null && item.phase !== 'final_answer') fallo();
    const content = array17A(item.content);
    // Refusal anywhere invalida integralmente, incluso mezclado con texto.
    if (content.some(c => objeto17A(c).type === 'refusal')) fallo('NO_DISPONIBLE');
    if (content.length !== 1) fallo();
    const c = objeto17A(content[0]); claves17A(c, ['type', 'text', 'annotations'], ['logprobs']);
    if (c.type !== 'output_text' || array17A(c.annotations).length ||
      (Object.hasOwn(c, 'logprobs') && array17A(c.logprobs).length)) fallo();
    let final: unknown;
    try { final = json(c.text); validarSchema17A(schemaFinal, final); }
    catch (error) { observar?.('FINAL_JSON_SCHEMA_ERROR'); throw error; }
    const f = objeto17A(final);
    // ÚNICA autoridad de rutas/duplicados/índices/resultados17A, sin réplica.
    try { renderRespuesta17A(f.referencias, resultados); }
    catch (error) { observar?.('FINAL_REFERENCIA_ERROR'); throw error; }
    return copiar17A(final) as SalidaProveedorB3;
  } catch (error) {
    if (error instanceof RespuestaResponsesB3Invalida) throw error;
    return fallo();
  }
}
