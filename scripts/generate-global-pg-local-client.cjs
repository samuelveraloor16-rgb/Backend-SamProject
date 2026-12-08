'use strict';
// SOLO generacion local autorizada: copia base + fragmento; sin DB/.env/instalacion.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { schemaPrivado } = require('./global-private-auth-schema.cjs');
function generar(root, target, pgLocal) {
  if (![path.join(root, '.artifacts/operacion-global-prisma'), path.join(root, '.artifacts/operacion-global-pg-local-prisma')].includes(target)) throw Error('STOP_PRIVATE_OUTPUT');
  const cli = path.join(root, 'node_modules/prisma/build/index.js');
  const engine = path.join(root, 'node_modules/@prisma/engines/schema-engine-windows.exe');
  // Prisma7.10 local: generador JS integrado en cli.js (requiresEngines:[]),
  // resolución de cliente local o throw, autoInstall:false. No query-engine.
  for (const f of [cli, engine, path.join(root, 'node_modules/prisma/build/cli.js'),
    path.join(root, 'node_modules/@prisma/client/runtime/client.js'),
    path.join(root, 'node_modules/prisma/build/prisma_schema_build_bg.wasm'),
    path.join(root, 'node_modules/prisma/build/query_compiler_fast_bg.postgresql.wasm')]) {
    if (!fs.statSync(f).isFile()) throw Error('STOP_LOCAL_PRISMA_MISSING');
  }
  const env = { CHECKPOINT_DISABLE: '1', PRISMA_HIDE_UPDATE_MESSAGE: 'true', PRISMA_SCHEMA_ENGINE_BINARY: engine };
  for (const key of ['SystemRoot','WINDIR','TEMP','TMP','PATH','PATHEXT','COMSPEC','LOCALAPPDATA','APPDATA','USERPROFILE']) {
    if (process.env[key] !== undefined) env[key] = process.env[key];
  }
  fs.mkdirSync(target, { recursive: true });
  fs.writeFileSync(path.join(target, 'schema.prisma'), schemaPrivado(root, pgLocal));
  // URL dummy literal efímera, sin leer env/credenciales; validate/generate no conecta.
  fs.writeFileSync(path.join(target, 'prisma.config.ts'), 'export default { schema: "./schema.prisma", datasource: { url: "postgresql://offline:offline@127.0.0.1:1/never_connect" } };\n');
  for (const comando of ['validate', 'generate']) execFileSync(process.execPath, [cli, comando, '--config', path.join(target, 'prisma.config.ts')],
    { cwd: target, env, stdio: 'inherit' });
}
if (require.main === module) {
  const root = path.resolve(__dirname, '..');
  generar(root, path.join(root, '.artifacts/operacion-global-pg-local-prisma'), true);
}
module.exports = { generar };
