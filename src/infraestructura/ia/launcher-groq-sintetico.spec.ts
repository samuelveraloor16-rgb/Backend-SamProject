import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';

// Build aislado explícito previo, nunca usa dist ni compila/reinicia el servicio.
const build = resolve('.artifacts/groq-tokenizer/src');
describe('CLI compilada tokenizer REAL/SQL sandbox, HTTPS doble sin DI del operador', () => {
  test.each(['deny', 'tokenizer', 'fixture', 'fixture3', 'excess', 'rate'])('%s: composición ejecutable/default deny/bloqueo preciso', mode => {
    expect(existsSync(resolve(build, 'infraestructura/ia/launcher-groq-sintetico.js'))).toBe(true);
    const r = spawnSync(process.execPath, ['harness/groq-launcher-fixture.cjs', build, mode],
      { cwd: process.cwd(), encoding: 'utf8', timeout: 15000, env: { ...process.env } });
    expect(r.error).toBeUndefined(); expect(r.stderr).toBe(''); expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout)).toMatchObject({ mode, ok: true, socketsDobles: mode === 'fixture3' ? 3 : mode === 'fixture' ? 2 : ['excess', 'rate'].includes(mode) ? 1 : 0 });
  }, 20000);
});
