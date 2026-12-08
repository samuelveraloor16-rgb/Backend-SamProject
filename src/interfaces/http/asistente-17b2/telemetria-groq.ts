import { randomUUID } from 'node:crypto';
import { appendFileSync, lstatSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const etapas = ['INICIO','JWT_OK','JWT_RECHAZADO','JWT_ERROR','IDENTIDAD_OK','IDENTIDAD_RECHAZADA','IDENTIDAD_ERROR',
  'ACCESO_OK','ACCESO_RECHAZADO','ACCESO_ERROR','FLAG_OFF','CONSENTIMIENTO_AUSENTE','CONSENTIMIENTO_VIGENTE','CONSENTIMIENTO_ERROR',
  'CONFIG_EGRESO_OK','CONFIG_EGRESO_ERROR','CONFIG_EGRESO_NO_VERIFICADO','PRECONDICIONES_OK','CUOTA_OK','CUOTA_ERROR',
  'TOKENIZACION_INICIO','TOKENIZACION_OK','TOKENIZACION_ERROR','TOKENIZACION_ADMITIDA','TOKENIZACION_RECHAZADA',
  'EGRESO_CONTROL_INICIO','EGRESO_ERROR','AMPLIACION_TPM','AMPLIACION_TPD','AMPLIACION_OTRO_LIMITE','AMPLIACION_SALDO','ENVIO_INICIADO','HTTP_200','HTTP_400','HTTP_401','HTTP_403','HTTP_404','HTTP_429','HTTP_500','HTTP_503','HTTP_OTRO',
  'HTTP_POLITICA_RECHAZADA','TRANSPORTE_ERROR','RESPUESTA_JSON_OK','RESPUESTA_JSON_ERROR','USAGE_VALIDO','USAGE_INVALIDO','USAGE_EXCEDE','USAGE_REGISTRO_OK','USAGE_REGISTRO_ERROR',
  'RESPUESTA_ESTRUCTURA_OK','RESPUESTA_ESTRUCTURA_ERROR','FINAL_JSON_SCHEMA_ERROR','FINAL_REFERENCIA_ERROR','FINAL_RUTA_NO_OFRECIDA','FINAL_RUTA_RAIZ','FINAL_RUTA_METRICAS','FINAL_RUTA_MIEMBROS','FINAL_RUTA_OTRA','TOOL_ARGUMENTOS_ERROR','ESTRUCTURA_WIRE_ERROR','TOOL_RESUMEN','TOOL_LISTAR','TOOL_VENCIMIENTOS','TOOL_CARGA','TOOL_ESTIMAR','CONSULTA_OK','CONSULTA_503','CONSULTA_ERROR',
  'GROQ_ERROR_INVALID_REQUEST','GROQ_ERROR_TIPO_OTRO','GROQ_FAILED_GENERATION_PRESENTE','GROQ_ERROR_JSON_INVALIDO','GROQ_ERROR_LECTURA_NO_DISPONIBLE',
  'GROQ_PARAM_MODEL','GROQ_PARAM_MESSAGES','GROQ_PARAM_TOOLS','GROQ_PARAM_TOOL_CHOICE','GROQ_PARAM_RESPONSE_FORMAT',
  'GROQ_PARAM_MAX_COMPLETION_TOKENS','GROQ_PARAM_REASONING_EFFORT','GROQ_PARAM_INCLUDE_REASONING','GROQ_PARAM_PARALLEL_TOOL_CALLS','GROQ_PARAM_OTRO'] as const;
export type EtapaGroq = typeof etapas[number];
const permitidas=new Set<string>(etapas);
const solicitudes=new WeakMap<object,(etapa:EtapaGroq)=>void>();
export function telemetriaSolicitudGroq(req:object) {
  let emitir=solicitudes.get(req);
  if(!emitir){emitir=crearTelemetriaGroq();solicitudes.set(req,emitir);}
  return emitir;
}
/** Solo allowlist fija y correlación aleatoria efímera; nunca cuerpos, usuarios ni errores. */
export function crearTelemetriaGroq(): (etapa:EtapaGroq)=>void {
  const id=randomUUID();
  const archivo=join(process.cwd(),'private','groq-etapas.jsonl');
  return etapa=>{ try {
    if(!permitidas.has(etapa)) return;
    if (existsSync(archivo) && (lstatSync(archivo).isSymbolicLink() || lstatSync(archivo).size > 1024*1024)) return;
    appendFileSync(archivo,JSON.stringify({v:1,id,fecha:new Date().toISOString(),etapa})+'\n',{mode:0o600});
  } catch { /* Diagnóstico best-effort: su ausencia jamás prueba una etapa. */ } };
}
