import { validarLimitesLocal, type LimitesConsumoLocal } from '../../aplicacion/asistente/politica-local-consumo';

export const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';
export const GROQ_MODEL = 'openai/gpt-oss-20b';
/** Cambiar SOLO tras autorización posterior; ningún env/clave registra o activa el proveedor. */
export const EGRESO_GROQ_AUTORIZADO = false;
export interface LimitesCuentaGroq {
  rpm: number; rpd: number; tpm: number; tpd: number; maxConcurrency: number;
  itpm?: number; otpm?: number;
}
export interface ConfigGroqPreparada {
  provider: 'groq'; baseUrl: typeof GROQ_BASE_URL; model: typeof GROQ_MODEL;
  limites: LimitesConsumoLocal; maxRoundtrips: number; timeoutMs: number;
  premiumDailyQueries: number; rateLimits: LimitesCuentaGroq;
}
export class ConfigGroqInvalida extends Error {
  constructor() { super('Configuración IA inválida'); this.name = 'ConfigGroqInvalida'; }
}
const fallar = (): never => { throw new ConfigGroqInvalida(); };
const gates = ['AI_FREE_ACCOUNT_APPROVED', 'AI_PRIVACY_APPROVED', 'AI_NOTICE_ACCEPTED', 'AI_RATE_LIMITS_APPROVED'];
const keys = ['AI_PROVIDER', 'AI_BASE_URL', 'AI_MODEL', 'AI_API_KEY', 'AI_TIMEOUT_MS',
  'AI_FREE_DAILY_QUERIES', 'AI_PREMIUM_DAILY_QUERIES', 'AI_USER_DAILY_TOKENS', 'AI_GLOBAL_DAILY_TOKENS',
  'AI_MAX_INPUT_TOKENS', 'AI_MAX_OUTPUT_TOKENS', 'AI_MAX_ROUNDTRIPS', 'AI_GROQ_RPM', 'AI_GROQ_RPD',
  'AI_GROQ_TPM', 'AI_GROQ_TPD', 'AI_GROQ_MAX_CONCURRENCY', 'AI_GROQ_ITPM', 'AI_GROQ_OTPM', ...gates];
/** Puro, no carga .env ni lee la clave. El llamador servidor suministra env después de autorización. */
export function leerConfigGroq(env: Readonly<Record<string, string | undefined>>): { provider: 'off' } | ConfigGroqPreparada {
  try {
    for (const k of Object.keys(env)) {
      if (k.startsWith('IA_') || ['ASISTENTE_MAX_ITERACIONES', 'ASISTENTE_DEADLINE_TOTAL_MS', 'ASISTENTE_LIMITE_DIARIO'].includes(k)) fallar();
      if (k.startsWith('AI_') && !keys.includes(k)) fallar();
    }
    const leer = (k: string): string | undefined => {
      const d = Object.getOwnPropertyDescriptor(env, k);
      if (d && !Object.hasOwn(d, 'value')) fallar();
      return d?.value as string | undefined;
    };
    const provider = leer('AI_PROVIDER') ?? 'off';
    if (provider === 'off') {
      // Incluso AI_API_KEY presente impide esconder configuración parcial. No se lee su valor.
      if (Object.keys(env).some(k => k.startsWith('AI_') && k !== 'AI_PROVIDER')) fallar();
      return { provider: 'off' };
    }
    if (provider !== 'groq' || leer('AI_BASE_URL') !== GROQ_BASE_URL || leer('AI_MODEL') !== GROQ_MODEL) fallar();
    if (gates.some(k => leer(k) !== 'true')) fallar();
    // Presencia sin inspeccionar/leer el valor del secreto. Su validez se verifica solo tras gate de egreso.
    if (!Object.hasOwn(env, 'AI_API_KEY')) fallar();
    const n = (k: string, fallback: number | undefined, max: number): number => {
      const s = leer(k); if (s === undefined) return fallback === undefined ? fallar() : fallback;
      if (!/^[1-9]\d*$/.test(s)) fallar();
      const v = Number(s); if (!Number.isSafeInteger(v) || v > max) fallar(); return v;
    };
    const limites = Object.freeze({ consultasDia: n('AI_FREE_DAILY_QUERIES', 10, 10),
      tokensUsuarioDia: n('AI_USER_DAILY_TOKENS', 20000, 20000), tokensGlobalDia: n('AI_GLOBAL_DAILY_TOKENS', 150000, 150000),
      inputPorLlamada: n('AI_MAX_INPUT_TOKENS', 2150, 5000), outputPorLlamada: n('AI_MAX_OUTPUT_TOKENS', 500, 1000) });
    validarLimitesLocal(limites); // Valida cota3caps; reserva legacy o por-llamada la decide el compositor.
    const rateLimits: LimitesCuentaGroq = { rpm: n('AI_GROQ_RPM', undefined, 1000000),
      rpd: n('AI_GROQ_RPD', undefined, 100000000), tpm: n('AI_GROQ_TPM', undefined, 100000000),
      tpd: n('AI_GROQ_TPD', undefined, 1000000000), maxConcurrency: n('AI_GROQ_MAX_CONCURRENCY', undefined, 1000) };
    if ((leer('AI_GROQ_ITPM') === undefined) !== (leer('AI_GROQ_OTPM') === undefined)) fallar();
    if (leer('AI_GROQ_ITPM') !== undefined) {
      rateLimits.itpm = n('AI_GROQ_ITPM', undefined, 100000000); rateLimits.otpm = n('AI_GROQ_OTPM', undefined, 100000000);
    }
    return Object.freeze({ provider: 'groq', baseUrl: GROQ_BASE_URL, model: GROQ_MODEL, limites,
      maxRoundtrips: n('AI_MAX_ROUNDTRIPS', 3, 3), timeoutMs: n('AI_TIMEOUT_MS', 15000, 15000),
      premiumDailyQueries: n('AI_PREMIUM_DAILY_QUERIES', 10, 20), rateLimits: Object.freeze(rateLimits) });
  } catch { return fallar(); }
}
/** Lector diferido servidor. No usa dotenv, no imprime, no acepta argumentos de CLI/cliente. */
export function lectorClaveGroq(env: Readonly<Record<string, string | undefined>>): () => string {
  return () => {
    if (!EGRESO_GROQ_AUTORIZADO) return fallar();
    const d = Object.getOwnPropertyDescriptor(env, 'AI_API_KEY');
    if (!d || !Object.hasOwn(d, 'value') || typeof d.value !== 'string' || !/^[A-Za-z0-9_-]{20,256}$/.test(d.value)) return fallar();
    return d.value as string;
  };
}
