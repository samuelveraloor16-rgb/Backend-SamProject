import { EGRESO_GROQ_AUTORIZADO, GROQ_BASE_URL, GROQ_MODEL, leerConfigGroq, lectorClaveGroq } from './config-groq';

export const envGroqFixture = (): Record<string, string> => ({ AI_PROVIDER: 'groq', AI_BASE_URL: GROQ_BASE_URL,
  AI_API_KEY: 'sintetica_sin_validez_0123456789',
  AI_MODEL: GROQ_MODEL, AI_FREE_ACCOUNT_APPROVED: 'true', AI_PRIVACY_APPROVED: 'true', AI_NOTICE_ACCEPTED: 'true',
  AI_RATE_LIMITS_APPROVED: 'true', AI_GROQ_RPM: '30', AI_GROQ_RPD: '1000', AI_GROQ_TPM: '8000', AI_GROQ_TPD: '200000', AI_GROQ_MAX_CONCURRENCY: '1' });
describe('Configuración Groq preparada, sin leer secretos/env real ni activar', () => {
  test('ausente/off; OFF independiente de env', () => {
    expect(leerConfigGroq({})).toEqual({ provider: 'off' });
    expect(leerConfigGroq({ AI_PROVIDER: 'off' })).toEqual({ provider: 'off' });
    expect(EGRESO_GROQ_AUTORIZADO).toBe(false);
  });
  test('10/20k/150k/3/15s defaults autorizados y sin clave en objeto', () => {
    const c = leerConfigGroq(envGroqFixture());
    expect(c).toMatchObject({ provider: 'groq', maxRoundtrips: 3, timeoutMs: 15000,
      limites: { consultasDia: 10, tokensUsuarioDia: 20000, tokensGlobalDia: 150000, inputPorLlamada: 2150, outputPorLlamada: 500 } });
    expect(JSON.stringify(c)).not.toContain('API_KEY');
    // Config válida solo PREPARA; transporte valida secreto diferido, nunca activa por clave.
  });
  test('no evalúa accessor del secreto ni lo retorna', () => {
    const env = envGroqFixture(); const get = jest.fn(() => { throw new Error('NO LEER'); });
    Object.defineProperty(env, 'AI_API_KEY', { enumerable: true, get });
    expect(leerConfigGroq(env)).toMatchObject({ provider: 'groq' }); expect(get).not.toHaveBeenCalled();
    expect(() => lectorClaveGroq(env)()).toThrow('Configuración IA inválida'); expect(get).not.toHaveBeenCalled();
  });
  test.each(['AI_PRIVACY_APPROVED', 'AI_FREE_ACCOUNT_APPROVED', 'AI_NOTICE_ACCEPTED', 'AI_RATE_LIMITS_APPROVED',
    'AI_BASE_URL', 'AI_MODEL', 'AI_API_KEY', 'AI_GROQ_RPM', 'AI_GROQ_RPD', 'AI_GROQ_TPM', 'AI_GROQ_TPD', 'AI_GROQ_MAX_CONCURRENCY'])('parcial %s falla genérico', k => {
    const env = envGroqFixture(); delete env[k]; expect(() => leerConfigGroq(env)).toThrow('Configuración IA inválida');
  });
  test.each(['http://api.groq.com/openai/v1', 'https://evil.test/openai/v1', 'https://api.groq.com:443/openai/v1',
    'https://api.groq.com/openai/v1/', 'https://user@api.groq.com/openai/v1', 'https://api.groq.com/openai/v1#x',
    'https://api.groq.com/openai/v1?x', 'https://127.0.0.1/openai/v1'])('URL exacta rechaza %s', AI_BASE_URL => {
    expect(() => leerConfigGroq({ ...envGroqFixture(), AI_BASE_URL })).toThrow('Configuración IA inválida');
  });
  test.each([['AI_MODEL', 'openai/gpt-oss-120b'], ['AI_PROVIDER', 'openai'], ['AI_TIMEOUT_MS', '15001'],
    ['AI_MAX_ROUNDTRIPS', '4'], ['AI_FREE_DAILY_QUERIES', '11'], ['AI_USER_DAILY_TOKENS', '20001'], ['AI_GLOBAL_DAILY_TOKENS', '150001'],
    ['AI_MAX_INPUT_TOKENS', '6000'], ['AI_MAX_OUTPUT_TOKENS', '1001'], ['AI_TIMEOUT_MS', '0'], ['AI_GROQ_RPM', '1e2'],
    ['AI_GROQ_RPD', ' 1000'], ['AI_GROQ_TPM', 'NaN'], ['AI_NOTICE_ACCEPTED', 'TRUE'], ['AI_GROQ_RPM', '01'],
    ['IA_PROVIDER', 'groq'], ['IA_API_KEY', 'nunca-usar'], ['ASISTENTE_MAX_ITERACIONES', '3'], ['AI_REMOTE_ACTIVATION', 'true'],
    ['AI_GROQ_ITPM', '8000']])('inválido/alias %s', (k, v) => {
    expect(() => leerConfigGroq({ ...envGroqFixture(), [k]: v })).toThrow('Configuración IA inválida');
  });
  test('off parcial nunca fallback; reserva máxima incompatible no se acepta', () => {
    expect(() => leerConfigGroq({ AI_API_KEY: 'nunca-usar' })).toThrow();
    expect(() => leerConfigGroq({ ...envGroqFixture(), AI_USER_DAILY_TOKENS: '4499' })).toThrow();
  });
});
