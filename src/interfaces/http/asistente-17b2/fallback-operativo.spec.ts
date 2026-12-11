import fs from 'node:fs';
import { prepararRegistroGroqPrivado } from './registro-groq-privado';
import * as modulo from './asistente-groq-interno.module';
import * as tokenizer from '../../../infraestructura/ia/tokenizer-groq-local';
import { VERSION_AVISO_GROQ } from './aviso-groq';

describe('Fallback reversible por configuración operativa no secreta, sin proveedor/red', () => {
  afterEach(() => jest.restoreAllMocks());
  test('egreso false/true se relee por petición y falla cerrado si JSON no válido', () => {
    let archivo = JSON.stringify({ version: 'groq-lan-v1', habilitado: true, egreso: false });
    jest.spyOn(fs, 'existsSync').mockReturnValue(true);
    jest.spyOn(fs, 'readFileSync').mockImplementation(() => archivo);
    const medidor = jest.fn(async () => { throw new Error('NO_TOKENIZAR'); });
    jest.spyOn(tokenizer, 'obtenerMedidorGroqLocal').mockReturnValue(medidor);
    const capturar = jest.spyOn(modulo, 'prepararModuloGroqInterno').mockReturnValue({ module: class Fixture {} });
    prepararRegistroGroqPrivado({ SAM_GROQ_REGISTRO_APROBADO: 'true', SAM_GROQ_EGRESO_APROBADO: 'true', SAM_GROQ_DATOS_REALES_APROBADOS: 'true',
      SAM_GROQ_MEDICION_CONSERVADORA_APROBADA: 'true', SAM_GROQ_PREFLIGHT_APROBADO: 'true', SAM_GROQ_AVISO_VERSION: VERSION_AVISO_GROQ,
      AI_PROVIDER: 'groq', AI_BASE_URL: 'https://api.groq.com/openai/v1', AI_MODEL: 'openai/gpt-oss-20b', AI_API_KEY: undefined,
      AI_FREE_ACCOUNT_APPROVED: 'true', AI_PRIVACY_APPROVED: 'true', AI_NOTICE_ACCEPTED: 'true', AI_RATE_LIMITS_APPROVED: 'true',
      AI_GROQ_RPM: '30', AI_GROQ_RPD: '1000', AI_GROQ_TPM: '8000', AI_GROQ_TPD: '200000', AI_GROQ_MAX_CONCURRENCY: '1' }, 'C:/fixture-no-real');
    const o = capturar.mock.calls[0]![1]!;
    expect(o.fallbackAutomatico!()).toBe(false); expect(() => o.exigirEgresoPrivado!()).toThrow('EGRESO_GROQ_OFF');
    archivo = JSON.stringify({ version: 'groq-lan-v1', habilitado: true, egreso: true });
    expect(o.fallbackAutomatico!()).toBe(true); expect(() => o.exigirEgresoPrivado!()).not.toThrow();
    archivo = '{bad'; expect(o.fallbackAutomatico!()).toBe(false);
    archivo = JSON.stringify({ version: 'groq-lan-v1', habilitado: true, egreso: true, otro: true });
    expect(o.fallbackAutomatico!()).toBe(false); expect(medidor).not.toHaveBeenCalled();
  });
});
