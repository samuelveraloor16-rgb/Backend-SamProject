import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { obtenerMedidorGroqLocal, medirEntradaGroqLocal, type MedicionGroqLocal } from './tokenizer-groq-local';
import { ProveedorGroqChat } from './proveedor-groq-chat';
import { codificarArgumentosB3 } from './codec-argumentos-b3';
import { schemas17A } from '../../aplicacion/asistente/schemas-17a';
import type { EntradaProveedor17A } from '../../dominio/puertos/proveedor-ia-17a.port';
import { validarLimitesLocal } from '../../aplicacion/asistente/politica-local-consumo';
import { leerConfigGroq } from './config-groq';
const envGroqFixture = () => ({ AI_PROVIDER: 'groq', AI_BASE_URL: 'https://api.groq.com/openai/v1',
  AI_MODEL: 'openai/gpt-oss-20b', AI_API_KEY: 'inert', AI_FREE_ACCOUNT_APPROVED: 'true', AI_PRIVACY_APPROVED: 'true',
  AI_NOTICE_ACCEPTED: 'true', AI_RATE_LIMITS_APPROVED: 'true', AI_GROQ_RPM: '30', AI_GROQ_RPD: '1000',
  AI_GROQ_TPM: '8000', AI_GROQ_TPD: '200000', AI_GROQ_MAX_CONCURRENCY: '1' });

const date = '2026-12-07T00:00:00.000Z';
const pages = (size: number) => ({ datos: Array.from({ length: size }, (_, i) => ({ id: `synthetic-${i}`,
  titulo: 'Solo sintético '.repeat(100), estado: 'PENDIENTE', prioridad: 'ALTA', fechaLimite: date,
  proyectoId: 'synthetic', tareaPadreId: null, responsable: { id: `persona-${i}`, nombre: 'Nombre sintético '.repeat(100) }, vencida: true })),
  meta: { pagina: 1, tamanoPagina: size || 20, total: size, totalPaginas: size ? 1 : 0 } });
async function scenario(size: number, rounds = 3, cap = 130000) {
  const measures: MedicionGroqLocal[] = []; const wires: Record<string, unknown>[] = []; const comparisons: unknown[] = [];
  const measure = obtenerMedidorGroqLocal(m => measures.push(m));
  const p = new ProveedorGroqChat({ proyectoId: 'synthetic', maxRoundtrips: rounds, deadlineMs: 15000,
    maxInputTokens: cap, maxOutputTokens: 500, medirEntradaExacta: measure, registrarUso: () => {},
    observarUso: u => comparisons.push(u), frontera: { enviar: async r => {
      const wire = JSON.parse(r.cuerpo) as Record<string, unknown>; wires.push(wire);
      const final = wires.length === rounds;
      const input = measures.at(-1)!.harmonyLocal + 7; // Explicit local DOUBLE, not Groq usage evidence.
      return { estado: 200, cabeceras: { 'content-type': 'application/json' }, cuerpo: JSON.stringify({ id: `chat-${wires.length}`,
        object: 'chat.completion', created: 1, model: 'openai/gpt-oss-20b',
        usage: { prompt_tokens: input, completion_tokens: 10, total_tokens: input + 10,
          prompt_tokens_details: { cached_tokens: 5 }, completion_tokens_details: { reasoning_tokens: 3 } },
        choices: [{ index: 0, finish_reason: final ? 'stop' : 'tool_calls', message: final ? { role: 'assistant',
          content: JSON.stringify({ tipo: 'final', referencias: [{ resultado: 0, ruta: [] }] }) } : {
          role: 'assistant', content: null, tool_calls: [{ id: `call-${wires.length}`, type: 'function', function: {
            name: 'listar_tareas', arguments: JSON.stringify(codificarArgumentosB3('listar_tareas',
              { proyectoId: 'proyecto:actual' }, 'proyecto:actual')) } }] } }] }) };
    } } });
  const e: EntradaProveedor17A = { pregunta: 'Lista las tareas del proyecto actual sin calcular cifras.', herramientas: schemas17A, resultados: [] };
  let rejected = false;
  for (let i = 0; i < rounds; i++) {
    try { await p.responder(e); }
    catch { rejected = true; break; }
    if (i < rounds - 1) e.resultados.push({ nombre: 'listar_tareas', datos: pages(size) });
  }
  return { size, rounds, measures, wires, comparisons, rejected };
}

describe('Tokenizador real offline + Harmony fijado, no inferencia', () => {
  const report: unknown[] = [];
  afterAll(() => writeFileSync('.artifacts/groq-tokenizer/scenarios.json', JSON.stringify(report, null, 2)));
  test('manifest oficial SHA256/tamaños y revisión40; no main como identidad', () => {
    const manifest = JSON.parse(readFileSync('resources/groq-tokenizer/manifest.json', 'utf8')) as { file: string; revision: string; sha256: string; bytes: number }[];
    for (const m of manifest) {
      const b = readFileSync(`resources/groq-tokenizer/${m.file}`);
      expect(createHash('sha256').update(b).digest('hex')).toBe(m.sha256); expect(b.length).toBe(m.bytes);
      if (!m.file.startsWith('wheels/')) expect(m.revision).toMatch(/^[a-f0-9]{40}$/);
    }
    expect(typeof obtenerMedidorGroqLocal()).toBe('function');
  });
  test('texto unicode/special tokens reales y framing: no caracteres=tokens', async () => {
    const body = JSON.stringify({ messages: [{ role: 'user', content: '<|start|> Hola 👋 '.repeat(100) }] });
    const m = await medirEntradaGroqLocal(body);
    expect(m.wireLocal).toBeLessThan(body.length); expect(m.harmonyLocal).toBeGreaterThan(100);
    expect(m.reservaEntrada).toBe(Math.ceil(1.25 * Math.max(m.harmonyLocal, m.wireLocal)) + 512);
  });
  test.each([0, 20, 100])('escenario página%s: tools5/history/toolresponses/schema final íntegros', async size => {
    const r = await scenario(size); expect(r.rejected).toBe(false); expect(r.measures).toHaveLength(3);
    if (size === 0) expect(r.measures.every(m => m.reservaEntrada <= 2150)).toBe(true);
    expect(r.wires[0]!.tools).toHaveLength(5);
    expect((r.wires[1]!.messages as { role: string }[]).map(m => m.role)).toEqual(['system', 'user', 'assistant', 'tool']);
    expect(r.wires[2]!.response_format).toBeDefined(); expect(r.wires[2]!.tools).toBeUndefined();
    expect(JSON.stringify(r.wires)).not.toContain('Nombre sintético');
    const toolMessage = (r.wires[1]!.messages as { content: string }[]).at(-1)!;
    expect(JSON.parse(toolMessage.content).datos.datos).toHaveLength(size);
    for (const [i, u] of r.comparisons.entries()) expect(u).toMatchObject({ inputProveedor: r.measures[i]!.harmonyLocal + 7,
      outputProveedor: 10, cache: 5, razonamiento: 3, reservaEntrada: r.measures[i]!.reservaEntrada });
    report.push({ size, rounds: 3, mediciones: r.measures, caps: { old: 1000, new: 2150, output: 500 }, reserva: 7950 });
  }, 20000);
  test('dos turnos vacíos caben; cap1000 rechaza primer envío sin truncar', async () => {
    const ok = await scenario(0, 2, 2150); expect(ok.rejected).toBe(false); expect(ok.wires).toHaveLength(2);
    const old = await scenario(0, 2, 1000); expect(old.rejected).toBe(true); expect(old.wires).toHaveLength(0);
    report.push({ size: 0, rounds: 2, mediciones: ok.measures, reserva: 7950 });
  }, 15000);
  test.each([20, 100])('oversize página%s rechazada antes del segundo envío, no truncamiento', async size => {
    const r = await scenario(size, 3, 2150); expect(r.rejected).toBe(true); expect(r.wires).toHaveLength(1);
    expect(r.measures[1]!.reservaEntrada).toBeGreaterThan(2150);
  }, 15000);
  test('hard bound wire local', async () => { await expect(medirEntradaGroqLocal('x'.repeat(262145))).rejects.toThrow('TOKENIZER_OVERSIZE'); });
  test('reserva7950 compatible20k/150k y TPM8000: dos slots no tres, consultas10 solo techo', () => {
    const c = leerConfigGroq(envGroqFixture()); if (c.provider !== 'groq') throw new Error();
    expect(validarLimitesLocal(c.limites)).toBe(7950);
    expect(Math.floor(c.limites.tokensUsuarioDia / 7950)).toBe(2);
    expect(() => leerConfigGroq({ ...envGroqFixture(), AI_USER_DAILY_TOKENS: '7949' })).toThrow();
  });
});
