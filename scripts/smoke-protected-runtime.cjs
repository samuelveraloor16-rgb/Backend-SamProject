'use strict';
// Solo importación del grafo compilado: sin NestFactory, listen, DB, SMTP o subprocesos.
const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '..');
function smoke() {
  if (fs.existsSync(path.join(root, '.env'))) throw Error('SMOKE_DOTENV_DENIED');
  const deny = () => { throw Error('SMOKE_IO_DENIED'); };
  const net = require('node:net'), cp = require('node:child_process');
  const originals = { connect: net.Socket.prototype.connect, listen: net.Server.prototype.listen };
  net.Socket.prototype.connect = deny; net.Server.prototype.listen = deny;
  const methods = ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork'];
  const old = Object.fromEntries(methods.map(k => [k, cp[k]]));
  methods.forEach(k => { cp[k] = deny; });
  try {
    require('reflect-metadata');
    const { AppModule } = require(path.join(root, 'dist/app.module.js'));
    const { SmtpMailer } = require(path.join(root, 'dist/infraestructura/correo/smtp-mailer.js'));
    const { smtpConfig } = require(path.join(root, 'dist/infraestructura/correo/smtp-config.js'));
    const { CorreoPreparacion } = require(path.join(root, 'dist/infraestructura/correo/correo-scheduler.js'));
    if (typeof AppModule !== 'function' || typeof SmtpMailer !== 'function' || smtpConfig({}) !== null
      || new CorreoPreparacion().disponible() !== false) throw Error('SMOKE_EXPORTS_OR_GATES_DENIED');
    const generated = ['operacion-global-prisma', 'operacion-global-pg-local-prisma'];
    for (const name of generated) {
      const client = require(path.join(root, '.artifacts', name, 'client'));
      if (typeof client.PrismaClient !== 'function') throw Error('SMOKE_CLIENT_DENIED');
    }
    let files = 0;
    for (const file of Object.keys(require.cache)) {
      if (!file.startsWith(root + path.sep) || fs.realpathSync(file) !== file) throw Error('SMOKE_OUTSIDE_RELEASE_DENIED');
      files++;
    }
    return { imports: files, socketOperations: 0, listeners: 0, databaseConnections: 0,
      smtpOperations: 0, rf21Preparacion: false };
  } finally {
    net.Socket.prototype.connect = originals.connect; net.Server.prototype.listen = originals.listen;
    methods.forEach(k => { cp[k] = old[k]; });
  }
}
module.exports = { smoke };
if (require.main === module) {
  try { process.stdout.write(JSON.stringify(smoke()) + '\n'); }
  catch { process.stdout.write('PROTECTED_SMOKE_FAILED_NO_SERVICE_STARTED\n'); process.exitCode = 1; }
}
