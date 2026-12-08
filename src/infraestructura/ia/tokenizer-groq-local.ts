import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export interface MedicionGroqLocal {
  harmonyLocal: number; wireLocal: number; reservaEntrada: number; bytesWire: number; bytesHarmony: number;
}
const hashes: Record<string, string> = {
  'tokenizer.json': '0614fe83cadab421296e664e1f48f4261fa8fef6e03e63bb75c20f38e37d07d3',
  'tokenizer_config.json': '9279e942392b742d633c7adbb89ebe002c98399db8926a7af5125c726f404070',
  'chat_template.jinja': 'a4c9919cbbd4acdd51ccffe22da049264b1b73e59055fa58811a99efbd7c8146',
};
/** Verifica antes de DB/clave. Python local aislado, sin downloads ni secretos en env/argv.
 * Cuenta exactamente la representación LOCAL fijada; reserva es política conservadora,
 * NO acreditación de igualdad con framing privado Groq. Uso solo sintético opt-in. */
export function obtenerMedidorGroqLocal(observar?: (m: MedicionGroqLocal) => void, directorioBackend = process.cwd()): (cuerpo: string) => Promise<number> {
  const base=resolve(directorioBackend);
  for (const [file, hash] of Object.entries(hashes)) {
    if (createHash('sha256').update(readFileSync(resolve(base,'resources/groq-tokenizer', file))).digest('hex') !== hash) {
      throw new Error(BLOQUEO_TOKENIZER_GROQ);
    }
  }
  return async cuerpo => { const m = await medirEntradaGroqLocal(cuerpo,base); observar?.(m); return m.reservaEntrada; };
}
export function medirEntradaGroqLocal(cuerpo: string, directorioBackend = process.cwd()): Promise<MedicionGroqLocal> {
  if (Buffer.byteLength(cuerpo) > 262144) return Promise.reject(new Error('TOKENIZER_OVERSIZE'));
  return new Promise((accept, reject) => {
    const fail = () => reject(new Error('TOKENIZER_LOCAL_FALLIDO'));
    // Ejecutable provisionado explícito: nunca resolver el install-manager de Python
    // (podría intentar instalar un runtime al faltar entorno). Sin autodownload.
    const runtime = JSON.parse(readFileSync(resolve(directorioBackend,'resources/groq-tokenizer/runtime.local.json'), 'utf8')) as { executable: string };
    const child = spawn(runtime.executable, ['-I', '-B', resolve(directorioBackend,'scripts/groq-tokenizer-local.py')], {
      windowsHide: true, env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH },
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    let out = ''; const timer = setTimeout(() => { child.kill(); fail(); }, 3000);
    child.on('error', () => { clearTimeout(timer); fail(); });
    child.stdin.on('error', fail);
    child.stdout.on('data', (b: Buffer) => { out += b.toString('utf8'); if (out.length > 2048) child.kill(); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code !== 0 || out.length > 2048) return fail();
      try {
        const m = JSON.parse(out) as MedicionGroqLocal;
        if (Object.keys(m).length !== 5 || ![m.harmonyLocal, m.wireLocal, m.reservaEntrada, m.bytesWire, m.bytesHarmony]
          .every(n => Number.isSafeInteger(n) && n > 0) || m.reservaEntrada !== Math.ceil(1.25 * Math.max(m.harmonyLocal, m.wireLocal)) + 512) return fail();
        accept(m);
      } catch { fail(); }
    });
    child.stdin.end(cuerpo);
  });
}
export const BLOQUEO_TOKENIZER_GROQ = 'SMOKE_BLOQUEADO_TOKENIZER_TEMPLATE_NO_ACREDITADOS';
