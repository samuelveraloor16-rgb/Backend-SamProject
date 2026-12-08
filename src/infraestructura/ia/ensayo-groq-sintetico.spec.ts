import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Código CJS propio, jamás archivo/entorno con secretos.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { sanearReporte } = require('../../../scripts/asistente-groq-smoke.cjs') as {
  sanearReporte(r: unknown, preflight?: boolean): Record<string, unknown>;
};
describe('Primer ensayo: entrada externa, informes whitelist y preflight sin egreso', () => {
  test('PowerShell parsea; key solo child-env, no parametros secretos/parentenv/transcript', () => {
    const script = readFileSync('scripts/ensayo-groq-sintetico.ps1', 'utf8');
    const parse = spawnSync('powershell.exe', ['-NoProfile', '-Command',
      '$t=$null; $e=$null; [void][System.Management.Automation.Language.Parser]::ParseFile((Join-Path (Get-Location) "scripts/ensayo-groq-sintetico.ps1"),[ref]$t,[ref]$e); if($e.Count){exit 1}'],
    { encoding: 'utf8', timeout: 10000 });
    expect(parse.status).toBe(0);
    expect(script).toContain("Read-Host 'Clave Groq (solo child-env; no chat)' -AsSecureString");
    expect(script).toContain('ZeroFreeBSTR'); expect(script).toContain('finally');
    expect(script).toContain('$psi.EnvironmentVariables.Clear()');
    expect(script).not.toMatch(/\$env:|SetEnvironmentVariable|Start-Transcript|Get-ChildItem\s+env:|GetEnvironmentVariables\(/i);
    expect(script).toContain("AI_GROQ_MAX_CONCURRENCY='1'");
    expect(script).toContain("AI_MAX_ROUNDTRIPS='2'");
  });
  test('whitelist nunca persiste secretos/PII/errores/config/headers/prompt ni duplica cache/reasoning', () => {
    const sensitive = 'DATO_NO_PERSISTIR';
    const r = sanearReporte({ ok: true, input: 40, output: 20, llamadas: 2,
      liquidacion: { estado: 'FINALIZADA', reservados: 7950, input: 40, output: 20, id: sensitive },
      comparaciones: [{ inputProveedor: 20, outputProveedor: 10, cache: 5, razonamiento: 3, fin: 'tool_calls', secret: sensitive }],
      herramientas: ['estimar_termino', sensitive], prompt: sensitive, key: sensitive, config: sensitive,
      error: { message: sensitive }, respuestas: [{ estado: 200, limites: { tokensLimit: 8000, authorization: sensitive } }] });
    expect(JSON.stringify(r)).not.toContain(sensitive);
    expect(r.reembolsoConfirmado).toBe(7890); expect(r.consumoRealTotal).toBe(60);
    expect((r.comparaciones as Record<string, unknown>[])[0]!.totalProveedor).toBe(30);
    expect(r.herramientas).toEqual(['estimar_termino']);
  });
  test('missing/uncertain no consumo cero ni refund; detalles ausentes quedan null', () => {
    const r = sanearReporte({ ok: false, comparaciones: [{ inputProveedor: 20, outputProveedor: 10,
      cache: 0, razonamiento: 0, cacheInformada: false, razonamientoInformado: false }] });
    expect(r.consumoRealTotal).toBeNull(); expect(r.reembolsoConfirmado).toBeNull();
    expect((r.comparaciones as Record<string, unknown>[])[0]).toMatchObject({ cache: null, razonamiento: null });
    expect(sanearReporte({ ok: true }, true)).toMatchObject({ datosEnviados: false, consumoRealTotal: null });
  });
  test.each(['preflight', 'fixture', 'rate', 'excess', 'missing', 'length'])('%s compiled: tokenizer real, SQL real, HTTPS doble, cuotas intactas', mode => {
    const r = spawnSync(process.execPath, ['harness/groq-launcher-fixture.cjs', resolve('.artifacts/groq-tokenizer/src'), mode],
      { encoding: 'utf8', timeout: 25000 });
    expect(r.error).toBeUndefined(); expect(r.stderr).toBe(''); expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout)).toMatchObject({ mode, ok: true });
  }, 30000);
});
