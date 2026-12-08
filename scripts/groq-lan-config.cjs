'use strict';
// Config persistida estrictamente NO secreta. Ausencia => OFF; no env heredado.
function readGroqLanConfig(file,fs=require('node:fs')) {
  if(!fs.existsSync(file))return null;
  const c=JSON.parse(fs.readFileSync(file,'utf8'));
  if(Object.keys(c).sort().join(',')!=='egreso,habilitado,version'||c.version!=='groq-lan-v1'||typeof c.habilitado!=='boolean'||typeof c.egreso!=='boolean')throw Error('GROQ_LAN_CONFIG_INVALIDA');
  if(!c.habilitado){if(c.egreso)throw Error('GROQ_LAN_CONFIG_INVALIDA');return null;}
  return {SAM_GROQ_HOST_AUTORIZADO:'true',SAM_GROQ_REGISTRO_APROBADO:'true',SAM_GROQ_EGRESO_APROBADO:String(c.egreso),SAM_GROQ_DATOS_REALES_APROBADOS:'true',SAM_GROQ_MEDICION_CONSERVADORA_APROBADA:'true',SAM_GROQ_PREFLIGHT_APROBADO:'true',SAM_GROQ_AVISO_VERSION:'groq-aviso-v1.0',
    AI_PROVIDER:'groq',AI_BASE_URL:'https://api.groq.com/openai/v1',AI_MODEL:'openai/gpt-oss-20b',AI_TIMEOUT_MS:'15000',AI_FREE_DAILY_QUERIES:'10',AI_PREMIUM_DAILY_QUERIES:'10',AI_USER_DAILY_TOKENS:'20000',AI_GLOBAL_DAILY_TOKENS:'150000',AI_MAX_INPUT_TOKENS:'2150',AI_MAX_OUTPUT_TOKENS:'500',AI_MAX_ROUNDTRIPS:'3',AI_FREE_ACCOUNT_APPROVED:'true',AI_PRIVACY_APPROVED:'true',AI_NOTICE_ACCEPTED:'true',AI_RATE_LIMITS_APPROVED:'true',AI_GROQ_RPM:'30',AI_GROQ_RPD:'1000',AI_GROQ_TPM:'8000',AI_GROQ_TPD:'200000',AI_GROQ_MAX_CONCURRENCY:'1'};
}
module.exports={readGroqLanConfig};
