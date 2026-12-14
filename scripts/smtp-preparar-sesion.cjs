'use strict';
// Validador sin red: no importa Nodemailer, no carga dotenv, no configura otro proceso.
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

function cargarValidadorCompartido() {
  const ts = require('typescript');
  const filename = path.resolve(__dirname, '../src/infraestructura/correo/smtp-config.ts');
  const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 },
  }).outputText;
  const mod = new Module(filename, module);
  mod.filename = filename;
  mod.paths = module.paths;
  mod._compile(compiled, filename); // solo fuente versionada; nunca compila entrada del usuario
  return mod.exports.smtpConfig;
}

function preparar(datos, validar = cargarValidadorCompartido()) {
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)
    || Object.keys(datos).sort().join(',') !== 'clave,from,login'
    || !['login', 'clave', 'from'].every(k => typeof datos[k] === 'string' && datos[k].trim().length > 0 && datos[k].length <= 4096)
    || ['\r', '\n', String.fromCharCode(0)].some(c => datos.clave.includes(c))) return null;
  const variables = { SMTP_CONFIG_SOURCE: 'SHARED', SMTP_HOST: 'smtp-relay.brevo.com',
    SMTP_PORT: '587', SMTP_SECURE: 'false', SMTP_USER: datos.login, SMTP_PASS: datos.clave,
    SMTP_FROM: datos.from, RF03_CORREO_ENABLED: 'false', RF21_CORREO_ENABLED: 'false',
    RF21_CORREO_SCHEDULER_ENABLED: 'false' };
  const opciones = validar(variables);
  if (!opciones || opciones.port !== 587 || opciones.secure !== false || opciones.requireTLS !== true
    || opciones.tls.rejectUnauthorized !== true || opciones.tls.minVersion !== 'TLSv1.2') return null;
  // No devuelve transporte/credenciales; solo resultado para preparacion descartable.
  return Object.freeze({ valida: true, rf03: false, rf21: false, scheduler: false });
}

if (require.main === module) {
  let chunks = [], bytes = 0;
  process.stdin.on('data', chunk => {
    bytes += chunk.length;
    if (bytes > 16384) { chunks.forEach(b => b.fill(0)); chunks = []; process.exit(1); }
    chunks.push(chunk);
  });
  process.stdin.on('end', () => {
    let buffer, datos;
    try {
      buffer = Buffer.concat(chunks);
      datos = JSON.parse(buffer.toString('utf8'));
      if (!preparar(datos)) { process.exitCode = 1; return; }
      process.stdout.write('SMTP_PREPARACION_VALIDA_OFF');
    } catch { process.exitCode = 1; }
    finally {
      if (buffer) buffer.fill(0);
      chunks.forEach(b => b.fill(0)); chunks = [];
      if (datos && typeof datos === 'object') for (const k of Object.keys(datos)) datos[k] = undefined;
    }
  });
  process.stdin.on('error', () => { process.exitCode = 1; });
}
module.exports = { preparar };
