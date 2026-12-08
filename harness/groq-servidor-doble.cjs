'use strict';
// Único hijo DOBLE fijo de FixtureServidorTest. No carga librerías del servidor,
// socket/DB/Nest reales. No configurable desde env, argv ni ruta de operador.
const path = require('node:path');
const Module = require('node:module');
const root = path.resolve(__dirname, '..');
const artifact = path.join(root, '.artifacts/groq-cierre/src');
const original = Module._load;
function check(v) { if (!v) throw Error('FIXTURE_ASSERT'); }
let wrapped = false; let preParser = false; let prefix = false; let created = false; let serverImports = 0;
class FakeAppModule {}
const fakeApp = { use() {}, enableCors() {}, setGlobalPrefix(v) { check(v === 'api/v1'); prefix = true; },
  useGlobalPipes() {}, useGlobalFilters() {}, async close() {}, async listen(port, host) {
    check(created && wrapped && preParser && prefix && ((port === 3000 && host === '127.0.0.1') || (port === 3007 && host === '192.168.11.110')));
    check(process.env.JWT_SECRET === 'FICTICIO_JWT_GENERACION_NO_CREDENCIAL');
    check(process.env.AI_API_KEY === 'FICTICIO_NO_CREDENCIAL_UNO');
    check(process.env.DATABASE_URL === 'postgresql://fixture:fixture@127.0.0.1:55432/samproject_expo');
    check(process.env.NODE_OPTIONS === undefined && process.env.HTTPS_PROXY === undefined);
    check(process.env.SAM_GROQ_EGRESO_APROBADO === 'false');
    // Prueba drenaje simultáneo y no retransmisión de contenido del hijo.
    for (let i = 0; i < 128; i++) { process.stdout.write('FICTICIO_NO_CREDENCIAL_UNO'.repeat(256)); process.stderr.write('FICTICIO_JWT_GENERACION_NO_CREDENCIAL'.repeat(256)); }
    if(port===3000)process.stdin.destroy(); // LAN prueba handshake/cierre explícito.
  } };
Module._load = function(request, parent, main) {
  if (['reflect-metadata','@nestjs/common','@nestjs/core','helmet'].includes(request) ||
    [path.join(artifact,'app.module.js'),path.join(artifact,'interfaces/http/asistente-17b2/registro-groq-privado.js')].includes(request)) serverImports++;
  if (request === 'reflect-metadata') return {};
  if (request === '@nestjs/common') return { Module: metadata => () => { check(metadata.imports[0] === FakeAppModule && metadata.imports.length === 2); wrapped = true; }, ValidationPipe: class {} };
  if (request === '@nestjs/core') return { NestFactory: { create: async (_module, options) => { check(options.logger === false && wrapped); created = true; return fakeApp; } } };
  if (request === 'helmet') return () => (() => {});
  if (request === path.join(artifact, 'app.module.js')) return { AppModule: FakeAppModule };
  if (request === path.join(artifact, 'interfaces/http/asistente-17b2/registro-groq-privado.js')) return { prepararRegistroGroqPrivado: (env, base) => {
    check(env === process.env && base === root); check(env.JWT_SECRET === 'FICTICIO_JWT_GENERACION_NO_CREDENCIAL'); return {}; } };
  if (request === path.join(artifact, 'interfaces/http/asistente-17b2/transporte-17b2.js')) return { instalarTransportePrivado17B2: app => { check(app === fakeApp); preParser = true; } };
  if (request === path.join(artifact, 'interfaces/http/http-exception.filter.js')) return { HttpExceptionFilter: class {} };
  if (request === path.join(artifact, 'bootstrap/http-host.js')) return { selectHttpHost: host => host };
  return original.call(this, request, parent, main);
};
require('../scripts/groq-servidor-fijo.cjs').main().then(() => {
  const off=process.argv.length===2 || process.argv[2]==='--validar-generacion-sin-clave';
  check(off ? !created && serverImports===0 : created);
}).catch(() => { process.exitCode = 1; });
