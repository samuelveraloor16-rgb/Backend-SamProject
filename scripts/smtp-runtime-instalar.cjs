'use strict';
// Despliegue selectivo de CODIGO, no de datos/credenciales/IA. No inicia ni para procesos.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const runtime = require('./smtp-runtime.cjs');
const digest = b => crypto.createHash('sha256').update(b).digest('hex');
async function install() {
  if (process.argv.length !== 2) throw Error('SMTP_ARGS_DENIED');
  const publicRoot = path.resolve(__dirname, '..'), root = runtime.profileRuntimeRoot();
  if (publicRoot === root || path.basename(publicRoot) !== 'tree') throw Error('SMTP_SOURCE_DENIED');
  await runtime.runtimeRequest('status', false); // propietario vivo/GroqOFF; nunca confiar solo en control.json
  const marker = path.join(root, 'scripts/smtp-runtime-installed.json');
  if (fs.existsSync(marker)) { runtime.installedChecks(); return; }
  const broker = path.join(root, 'scripts/groq-custodia.ps1');
  runtime.noReparse(broker);
  if (digest(fs.readFileSync(broker)) !== '1fcbe4a3c162742af8adbd6578a956f391a793b045219c96c61b61c0bd4a967a') throw Error('SMTP_BROKER_BASE_CHANGED');
  const ts = require('typescript');
  const compile = name => ts.transpileModule(fs.readFileSync(path.join(publicRoot, 'src/infraestructura/correo', name + '.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, experimentalDecorators: true, emitDecoratorMetadata: true, esModuleInterop: true },
  }).outputText;
  const config = compile('smtp-config'), mailer = compile('smtp-mailer');
  const files = new Map([
    ['scripts/groq-custodia.ps1', fs.readFileSync(path.join(__dirname, 'groq-custodia.ps1'))],
    ['scripts/smtp-runtime-store.ps1', fs.readFileSync(path.join(__dirname, 'smtp-runtime-store.ps1'))],
    ['scripts/smtp-runtime.cjs', fs.readFileSync(path.join(__dirname, 'smtp-runtime.cjs'))],
    ['scripts/smtp-runtime-config.cjs', Buffer.from(config)],
    ['.artifacts/groq-cierre/src/infraestructura/correo/smtp-config.js', Buffer.from(config)],
    ['.artifacts/groq-cierre/src/infraestructura/correo/smtp-mailer.js', Buffer.from(mailer)],
  ]);
  // Rehusar sobreescrituras no previstas antes de escribir un solo archivo.
  for (const rel of files.keys()) {
    const p = path.join(root, rel); runtime.noReparse(fs.existsSync(p) ? p : path.dirname(p));
    if (rel.startsWith('scripts/smtp-runtime') && fs.existsSync(p)) throw Error('SMTP_UNEXPECTED_TARGET');
  }
  applyCodeTransaction(root, files, marker, () => runtime.installedChecks());
}
function applyCodeTransaction(root, files, marker, verify) {
  const rollback = path.join(root, '.artifacts', 'smtp-codigo-rollback-' + crypto.randomBytes(12).toString('hex'));
  runtime.noReparse(path.dirname(rollback)); fs.mkdirSync(rollback);
  const originals = new Map();
  for (const rel of files.keys()) {
    const p = path.join(root, rel), old = fs.existsSync(p) ? fs.readFileSync(p) : null;
    originals.set(rel, old); if (old) fs.writeFileSync(path.join(rollback, rel.replaceAll('/', '__')), old, { flag: 'wx' });
  }
  // Solo rollback de codigo propio: no abre backup de BD, PGdata ni los siete archivos IA.
  const journal = { version: 1, rollback, files: [...files].map(([p, b]) => ({ path: p, sha256: digest(b), previous: originals.get(p) ? digest(originals.get(p)) : null })) };
  fs.writeFileSync(path.join(rollback, 'codigo.json'), JSON.stringify(journal), { flag: 'wx' });
  const changed = [];
  try {
    for (const [rel, content] of files) { const p = path.join(root, rel); changed.push(rel); fs.writeFileSync(p, content); }
    fs.writeFileSync(marker, JSON.stringify(journal), { flag: 'wx' });
    verify();
  } catch {
    for (const rel of changed.reverse()) { const old = originals.get(rel), p = path.join(root, rel); if (old) fs.writeFileSync(p, old); else fs.unlinkSync(p); }
    if (fs.existsSync(marker)) fs.unlinkSync(marker);
    throw Error('SMTP_INSTALL_ROLLED_BACK_NO_RESTART');
  }
}
module.exports = { install, applyCodeTransaction };
if (require.main === module) install().then(() => process.stdout.write('SMTP_CODIGO_INSTALADO_SIN_REINICIO\n')).catch(() => { process.stdout.write('SMTP_INSTALACION_DETENIDA_SIN_REINICIO\n'); process.exitCode = 1; });
