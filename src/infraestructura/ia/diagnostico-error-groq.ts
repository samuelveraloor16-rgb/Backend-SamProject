import { parsearJsonUnicoB3 } from './parser-responses-b3';

// Solo literales fijos; ninguna cadena del proveedor cruza esta frontera.
export type DiagnosticoErrorGroq =
  | 'GROQ_ERROR_INVALID_REQUEST' | 'GROQ_ERROR_TIPO_OTRO'
  | 'GROQ_PARAM_MODEL' | 'GROQ_PARAM_MESSAGES' | 'GROQ_PARAM_TOOLS'
  | 'GROQ_PARAM_TOOL_CHOICE' | 'GROQ_PARAM_RESPONSE_FORMAT' | 'GROQ_PARAM_MAX_COMPLETION_TOKENS'
  | 'GROQ_PARAM_REASONING_EFFORT' | 'GROQ_PARAM_INCLUDE_REASONING' | 'GROQ_PARAM_PARALLEL_TOOL_CALLS'
  | 'GROQ_PARAM_OTRO' | 'GROQ_FAILED_GENERATION_PRESENTE' | 'GROQ_ERROR_JSON_INVALIDO' | 'GROQ_ERROR_LECTURA_NO_DISPONIBLE';

const parametros: Readonly<Record<string, DiagnosticoErrorGroq>> = Object.freeze({
  model: 'GROQ_PARAM_MODEL', messages: 'GROQ_PARAM_MESSAGES', tools: 'GROQ_PARAM_TOOLS',
  tool_choice: 'GROQ_PARAM_TOOL_CHOICE', response_format: 'GROQ_PARAM_RESPONSE_FORMAT',
  max_completion_tokens: 'GROQ_PARAM_MAX_COMPLETION_TOKENS', reasoning_effort: 'GROQ_PARAM_REASONING_EFFORT',
  include_reasoning: 'GROQ_PARAM_INCLUDE_REASONING', parallel_tool_calls: 'GROQ_PARAM_PARALLEL_TOOL_CALLS',
});

/** Entrada solo en RAM y acotada por transporte; ni mensajes ni campos desconocidos se retornan. */
export function clasificarErrorGroq(cuerpo: string): DiagnosticoErrorGroq[] {
  if (Buffer.byteLength(cuerpo, 'utf8') > 8192) return ['GROQ_ERROR_JSON_INVALIDO'];
  try {
    const valor: unknown = parsearJsonUnicoB3(cuerpo);
    if (!valor || typeof valor !== 'object' || Array.isArray(valor)) throw new Error();
    const error: unknown = (valor as Record<string, unknown>).error;
    if (!error || typeof error !== 'object' || Array.isArray(error)) throw new Error();
    const e = error as Record<string, unknown>;
    const resultado: DiagnosticoErrorGroq[] = [e.type === 'invalid_request_error' ? 'GROQ_ERROR_INVALID_REQUEST' : 'GROQ_ERROR_TIPO_OTRO'];
    if (Object.hasOwn(e, 'failed_generation')) resultado.push('GROQ_FAILED_GENERATION_PRESENTE');
    if (e.param !== null && e.param !== undefined) {
      resultado.push(typeof e.param === 'string' && Object.hasOwn(parametros, e.param) ? parametros[e.param]! : 'GROQ_PARAM_OTRO');
    }
    return resultado;
  } catch { return ['GROQ_ERROR_JSON_INVALIDO']; }
}
