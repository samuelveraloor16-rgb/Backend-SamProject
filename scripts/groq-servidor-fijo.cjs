'use strict';
// Host privado REAL preparado. Rutas inmutables: no build-dir, worker, URL o
// ejecutable elegidos por argv. Importar/default preflight NO carga Nest/AppModule.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const sandbox = path.join(root, '.expo-go-sandbox-b679e217');
const artifact = path.join(root, '.artifacts/groq-cierre/src');
const target = Object.freeze({
  app: path.join(artifact, 'app.module.js'),
  registro: path.join(artifact, 'interfaces/http/asistente-17b2/registro-groq-privado.js'),
  transporte: path.join(artifact, 'interfaces/http/asistente-17b2/transporte-17b2.js'),
  filter: path.join(artifact, 'interfaces/http/http-exception.filter.js'),
  host: path.join(artifact, 'bootstrap/http-host.js'),
});
function pathsReady() {
  for (const value of [sandbox, ...Object.values(target)]) {
    let p = value;
    for (;;) {
      const st = fs.lstatSync(p); if (st.isSymbolicLink()) throw Error('HOST_PATH_DENIED');
      const parent = path.dirname(p); if (parent === p) break; p = parent;
    }
  }
  if (fs.existsSync(path.join(sandbox, '.env'))) throw Error('HOST_ENV_FILE_DENIED');
}
function preflight() {
  pathsReady();
  return { estado: 'GROQ_HOST_PREFLIGHT_OFF', nestCargado: false, dpapi: 'NO_LEIDA',
    registro: 'OFF', egreso: 'OFF', necesitaEntornoGeneracionMovil: true };
}
function requireGeneration(env, conClave = true) {
  const lan = env.PORT === '3007' && require(path.join(sandbox,'mvp-private-policy.cjs')).allowed(env) &&
    env.MVP_PRIVATE_LAN === 'approved-'+env.HOST && /^\\\\\.\\pipe\\samproject-groq-lan-[a-f0-9]{32}$/.test(env.SAM_GROQ_LAN_PIPE || '') && /^[a-f0-9]{96}$/.test(env.SAM_GROQ_LAN_TOKEN || '');
  if (env.SAM_GROQ_HOST_AUTORIZADO !== 'true' || env.SAM_GROQ_REGISTRO_APROBADO !== 'true' ||
    (!(env.HOST === '127.0.0.1' && env.PORT === '3000') && !lan) || env.PUSH_SCHEDULER_ENABLED !== 'false' || env.EXPO_PUSH_ENABLED !== 'false' ||
    typeof env.JWT_SECRET !== 'string' || !env.JWT_SECRET.trim() || typeof env.DATABASE_URL !== 'string' ||
    (conClave && (typeof env.AI_API_KEY !== 'string' || !/^[A-Za-z0-9_-]{20,256}$/.test(env.AI_API_KEY)))) throw Error('HOST_GENERACION_NO_DISPONIBLE');
  for (const k of ['SAM_GROQ_DATOS_REALES_APROBADOS','SAM_GROQ_MEDICION_CONSERVADORA_APROBADA','SAM_GROQ_PREFLIGHT_APROBADO']) {
    if (env[k] !== 'true') throw Error('HOST_PRERREQUISITOS_NO_DISPONIBLES');
  }
  if (env.SAM_GROQ_AVISO_VERSION !== 'groq-aviso-v1.0') throw Error('HOST_AVISO_NO_VIGENTE');
  // No crear JWT ni leer credenciales/.env. Misma generación definida por padre móvil.
  const db = new URL(env.DATABASE_URL);
  if (db.protocol !== 'postgresql:' || db.hostname !== '127.0.0.1' || db.port !== '55432' || db.pathname !== '/samproject_expo') throw Error('HOST_DESTINO_DENEGADO');
}
async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0) { process.stdout.write(JSON.stringify(preflight()) + '\n'); return; }
  if (args.length === 1 && args[0] === '--validar-generacion-sin-clave') {
    pathsReady(); requireGeneration(process.env, false);
    const configEnv = {};
    for (const k of Object.keys(process.env)) if (k.startsWith('AI_') && k !== 'AI_API_KEY') configEnv[k] = process.env[k];
    configEnv.AI_API_KEY = undefined; // Solo presencia; nunca lectura/descifrado.
    const { leerConfigGroq } = require(path.join(artifact,'infraestructura/ia/config-groq.js'));
    const c = leerConfigGroq(configEnv);
    if(c.provider !== 'groq' || c.limites.inputPorLlamada > 2150 || c.limites.outputPorLlamada > 500 ||
      c.rateLimits.maxConcurrency !== 1 || c.rateLimits.rpm > 30 || c.rateLimits.rpd > 1000 || c.rateLimits.tpm > 8000 || c.rateLimits.tpd > 200000) throw Error('HOST_CONFIG_DENIED');
    const { obtenerMedidorGroqLocal } = require(path.join(artifact,'infraestructura/ia/tokenizer-groq-local.js'));
    await obtenerMedidorGroqLocal(undefined,root)(JSON.stringify({model:c.model,messages:[{role:'user',content:'Preflight local sintético'}]}));
    return; // Sin Nest, AppModule, DB, archivo DPAPI o socket.
  }
  if (args.length !== 1 || args[0] !== '--iniciar-generacion-autorizada') throw Error('HOST_OFF');
  pathsReady(); requireGeneration(process.env);
  if (path.resolve(process.cwd()) !== sandbox) throw Error('HOST_CWD_DENIED');
  // Todos los imports de servidor están DESPUÉS del gate. No se modifica AppModule:
  // se compone una raíz privada con el mismo módulo y guardas existentes.
  require('reflect-metadata');
  const { Module, ValidationPipe } = require('@nestjs/common');
  const { NestFactory } = require('@nestjs/core');
  const helmet = require('helmet');
  const { AppModule } = require(target.app);
  const { prepararRegistroGroqPrivado } = require(target.registro);
  const { instalarTransportePrivado17B2 } = require(target.transporte);
  const { HttpExceptionFilter } = require(target.filter);
  const { selectHttpHost } = require(target.host);
  class HostMovilGroqPrivado {}
  Module({ imports: [AppModule, prepararRegistroGroqPrivado(process.env,root)] })(HostMovilGroqPrivado);
  const app = await NestFactory.create(HostMovilGroqPrivado, { abortOnError: false, logger: false });
  let channel;
  let closed = false;
  const close = async () => {
    if (!closed) { closed = true; try { await app.close(); channel?.end(JSON.stringify({type:'closed',appCloseResolved:true})+'\n'); } finally { process.stdin.destroy(); } }
  };
  process.once('SIGINT', () => { void close().catch(() => { process.exitCode = 1; }); });
  process.once('SIGTERM', () => { void close().catch(() => { process.exitCode = 1; }); });
  // Pipe de vida del padre, nunca canal de secretos. Cierre del launcher => cierre
  // del único app retenido, igual que parent-loss del worker móvil previo.
  process.stdin.once('end', () => { void close().catch(() => { process.exitCode = 1; }); });
  process.stdin.resume();
  try {
    if(process.env.PORT==='3007') {
      const {connect}=require('node:net');
      channel=connect(process.env.SAM_GROQ_LAN_PIPE);
      await new Promise((resolve,reject)=>{channel.once('connect',resolve);channel.once('error',reject);});
      channel.on('error',()=>void close());channel.once('end',()=>void close());
      let input='';channel.on('data',part=>{input+=part;if(input.length>4096){channel.destroy();void close();return;}let n;while((n=input.indexOf('\n'))>=0){const line=input.slice(0,n);input=input.slice(n+1);if(line==='{"type":"close"}')void close();}});
    }
    // Pipeline de main/worker actual; pre-parser privado antes de app.init/listen.
    app.use(helmet()); instalarTransportePrivado17B2(app);
    const corsOrigin = process.env.CORS_ORIGIN?.split(',').map(o => o.trim()) ?? true;
    app.enableCors({ origin: corsOrigin, exposedHeaders: ['Idempotency-Replayed'] });
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    if (closed) throw Error('HOST_PARENT_LOST');
    await app.listen(Number(process.env.PORT), process.env.PORT==='3007'?process.env.HOST:selectHttpHost(process.env.HOST));
    // Si la pérdida del padre coincidió con listen pendiente, no dejar un listener
    // abierto después de un close temprano. No retry de arranque.
    if (closed) { await app.close(); throw Error('HOST_PARENT_LOST'); }
    channel?.write(JSON.stringify({type:'ready',pid:process.pid,token:process.env.SAM_GROQ_LAN_TOKEN})+'\n');
    // No log de entorno/clave, JWT, URL, PID, errores crudos ni disponibilidad IA.
  } catch { await close(); throw Error('HOST_INICIO_NO_ACREDITADO'); }
}
module.exports = { main, preflight, requireGeneration };
if (require.main === module) main().catch(() => { process.exitCode = 1; });
