'use strict';
// Solo generación y compilación. No instala dependencias, carga secretos ni inicia servidores.
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
function build(root = path.resolve(__dirname, '..'), run = cp.execFileSync) {
  if (fs.existsSync(path.join(root, '.env'))) throw Error('BUILD_DOTENV_DENIED');
  const engine = path.join(root, 'node_modules/@prisma/engines/schema-engine-windows.exe');
  if (!fs.statSync(engine).isFile()) throw Error('BUILD_VERIFIED_ENGINE_REQUIRED');
  const env = { CHECKPOINT_DISABLE: '1', PRISMA_HIDE_UPDATE_MESSAGE: 'true',
    PRISMA_SCHEMA_ENGINE_BINARY: engine, DATABASE_URL: 'postgresql://offline:offline@127.0.0.1:1/never_connect' };
  for (const k of ['SystemRoot', 'WINDIR', 'COMSPEC', 'PATH', 'PATHEXT', 'TEMP', 'TMP']) {
    if (process.env[k] !== undefined) env[k] = process.env[k];
  }
  const commands = [
    [path.join(root, 'node_modules/prisma/build/index.js'), 'generate'],
    [path.join(root, 'scripts/generate-global-private-client.cjs')],
    [path.join(root, 'scripts/generate-global-pg-local-client.cjs')],
    [path.join(root, 'node_modules/@nestjs/cli/bin/nest.js'), 'build', '--path', 'tsconfig.build.json'],
  ];
  // Primer fallo detiene; no continuar con dist parcial ni fallback a artefactos Desktop.
  for (const args of commands) run(process.execPath, args, { cwd: root, env, stdio: 'inherit' });
}
module.exports = { build };
if (require.main === module) {
  try { build(); } catch { process.stdout.write('PROTECTED_BUILD_FAILED_NO_RUNTIME_STARTED\n'); process.exitCode = 1; }
}
