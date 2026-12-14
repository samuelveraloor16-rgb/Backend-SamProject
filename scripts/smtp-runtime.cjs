'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
function sharedConfig() {
  const fixed = path.join(__dirname, 'smtp-runtime-config.cjs');
  if (fs.existsSync(fixed)) return require(fixed).smtpConfig;
  const ts = require('typescript'), Module = require('node:module');
  const source = path.resolve(__dirname, '../src/infraestructura/correo/smtp-config.ts');
  const m = new Module(source, module);
  m._compile(ts.transpileModule(fs.readFileSync(source, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 } }).outputText, source);
  return m.exports.smtpConfig;
}
function frontendAuthority(base) {
  if (typeof base !== 'string' || base.length > 300 || !/^exp:\/\/[a-z0-9.[\]:-]+\/--\/reset$/.test(base)) return null;
  try {
    const u = new URL(base);
    if (u.protocol !== 'exp:' || u.username || u.password || u.port !== '8081' || u.pathname !== '/--/reset'
      || u.search || u.hash || `exp://${u.host}/--/reset` !== base) return null;
    return u.host;
  } catch { return null; }
}
function variablesFor(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)
    || Object.keys(data).sort().join(',') !== 'clave,from,frontend,login'
    || !['login', 'clave', 'from', 'frontend'].every(k => typeof data[k] === 'string' && data[k].trim().length > 0 && data[k].length <= 4096)
    || ['\r', '\n', String.fromCharCode(0)].some(c => data.clave.includes(c)) || !frontendAuthority(data.frontend)) throw Error('SMTP_DATA_DENIED');
  const env = { SMTP_CONFIG_SOURCE: 'SHARED', SMTP_HOST: 'smtp-relay.brevo.com', SMTP_PORT: '587', SMTP_SECURE: 'false',
    SMTP_USER: data.login, SMTP_PASS: data.clave, SMTP_FROM: data.from, FRONTEND_URL: data.frontend,
    RF03_CORREO_ENABLED: 'true', RF21_CORREO_ENABLED: 'false', RF21_CORREO_SCHEDULER_ENABLED: 'false' };
  const c = sharedConfig()(env);
  if (!c || c.host !== 'smtp-relay.brevo.com' || c.port !== 587 || c.secure !== false || !c.requireTLS || c.tls.rejectUnauthorized !== true) throw Error('SMTP_CONFIG_DENIED');
  return env;
}
async function verifyOnly(data, create = op => require('nodemailer').createTransport(op)) {
  const env = variablesFor(data), config = sharedConfig()(env);
  const transport = create({ ...config, logger: false, debug: false });
  try { if (await transport.verify() !== true) throw Error('SMTP_VERIFY_DENIED'); }
  finally { transport.close(); for (const k of Object.keys(env)) env[k] = undefined; config.auth.user = ''; config.auth.pass = ''; }
}
async function checkManifest(base, request = fetch) {
  const authority = frontendAuthority(base);
  if (!authority) throw Error('SMTP_MANIFEST_DENIED');
  const r = await request(`http://${authority}/`, { redirect: 'error', headers: { accept: 'application/expo+json', 'expo-platform': 'android' }, signal: AbortSignal.timeout(10000) });
  if (!r.ok || !r.body) throw Error('SMTP_MANIFEST_DENIED');
  let size = 0, chunks = [];
  for await (const c of r.body) { size += c.length; if (size > 262144) throw Error('SMTP_MANIFEST_DENIED'); chunks.push(Buffer.from(c)); }
  const m = JSON.parse(Buffer.concat(chunks).toString('utf8')); chunks.length = 0;
  if (m.extra?.expoClient?.hostUri !== authority || !/^58\./.test(m.extra?.expoClient?.sdkVersion || '')) throw Error('SMTP_MANIFEST_DENIED');
}
function profileRuntimeRoot() {
  const root = path.resolve(__dirname, '..');
  return path.basename(root) === 'tree' && path.basename(path.dirname(root)) === 'publicacion-20261211'
    ? path.resolve(root, '../../..') : root;
}
function noReparse(p) {
  for (;;) { if (fs.lstatSync(p).isSymbolicLink()) throw Error('SMTP_PATH_DENIED'); const next = path.dirname(p); if (next === p) break; p = next; }
}
function installedChecks() {
  const root = profileRuntimeRoot();
  const marker = path.join(root, 'scripts/smtp-runtime-installed.json');
  noReparse(marker);
  const m = JSON.parse(fs.readFileSync(marker, 'utf8'));
  if (m.version !== 1 || !Array.isArray(m.files) || m.files.length !== 6) throw Error('SMTP_INSTALL_DENIED');
  const allowed = ['scripts/groq-custodia.ps1', 'scripts/smtp-runtime-store.ps1', 'scripts/smtp-runtime.cjs', 'scripts/smtp-runtime-config.cjs',
    '.artifacts/groq-cierre/src/infraestructura/correo/smtp-config.js', '.artifacts/groq-cierre/src/infraestructura/correo/smtp-mailer.js'];
  if (m.files.map(f => f.path).sort().join('|') !== allowed.sort().join('|')) throw Error('SMTP_INSTALL_DENIED');
  for (const f of m.files) { const p = path.join(root, f.path); noReparse(p); if (crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex') !== f.sha256) throw Error('SMTP_INSTALL_DENIED'); }
  return root;
}
async function runtimeRequest(op, requireInstall = true) {
  // Solo consume el token operacional dentro de este proceso del usuario; nunca lo devuelve/imprime.
  if (op === 'restart-worker') await runtimeRequest('status', requireInstall);
  const root = requireInstall ? installedChecks() : profileRuntimeRoot(), cp = require('node:child_process');
  const file = path.join(root, '.expo-go-sandbox-b679e217/private/mvp-private-control.json');
  noReparse(file);
  const ctl = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!/^\\\\\.\\pipe\\samproject-mvp-private-[a-f0-9]{32}$/.test(ctl.pipe || '') || !/^[a-f0-9]{96}$/.test(ctl.token || '')
    || !Number.isInteger(ctl.supervisorPid) || ctl.script !== path.join(root, '.expo-go-sandbox-b679e217/mvp-private-lan.cjs')) throw Error('SMTP_CONTROL_DENIED');
  const q = v => "'" + v.replaceAll("'", "''") + "'";
  const guard = `$ErrorActionPreference='Stop';$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value;$p=Get-CimInstance Win32_Process -Filter "ProcessId=${ctl.supervisorPid}";if(-not $p -or $p.Name -ine 'node.exe' -or -not $p.CommandLine.Replace('/','\\').Contains(${q(ctl.script.replaceAll('/', '\\'))})){throw 'DENIED'};$o=Invoke-CimMethod -InputObject $p -MethodName GetOwnerSid;if($o.Sid -ne $sid){throw 'DENIED'};foreach($f in @(${q(path.dirname(file))},${q(file)})){$a=Get-Acl -LiteralPath $f;if($a.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $sid -or @($a.Access|Where-Object {$_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -ne $sid -or $_.AccessControlType -ne 'Allow'}).Count){throw 'DENIED'}};'OK'`;
  const g = cp.spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', guard], { encoding: 'utf8', timeout: 15000, windowsHide: true });
  if (g.status !== 0 || g.stdout.trim() !== 'OK') throw Error('SMTP_OWNER_DENIED');
  const result = await new Promise((resolve, reject) => {
    const s = require('node:net').connect(ctl.pipe); let text = '';
    s.setTimeout(80000, () => s.destroy(Error('TIMEOUT'))); s.on('error', reject);
    s.once('connect', () => s.write(JSON.stringify({ token: ctl.token, op }) + '\n'));
    s.on('data', b => { text += b; if (text.length > 32768) s.destroy(Error('LIMIT')); });
    s.once('end', () => { try { resolve(JSON.parse(text)); } catch { reject(Error('SMTP_STATUS_DENIED')); } });
  });
  ctl.token = undefined;
  if (result.state !== 'active' || result.supervisorPid !== ctl.supervisorPid || result.groq?.egreso !== false
    || !Number.isInteger(result.backendPid)) throw Error('SMTP_RUNTIME_OFF_OR_UNSAFE');
}
async function main() {
  const op = process.argv[2];
  if (process.argv.length !== 3) throw Error('SMTP_ARGS_DENIED');
  if (op === 'integridad') { installedChecks(); process.stdout.write('SMTP_OK'); return; }
  if (['estado', 'reiniciar', 'preflight'].includes(op)) { await runtimeRequest(op === 'reiniciar' ? 'restart-worker' : 'status', op !== 'preflight'); process.stdout.write('SMTP_OK'); return; }
  let chunks = [], length = 0, input;
  for await (const c of process.stdin) { length += c.length; if (length > 16384) throw Error('SMTP_INPUT_DENIED'); chunks.push(c); }
  try {
    input = Buffer.concat(chunks);
    const data = JSON.parse(input.toString('utf8'));
    if (op === 'manifest') await checkManifest(data.frontend);
    else if (op === 'conectar') await verifyOnly(data);
    else if (op === 'validar') variablesFor(data);
    else throw Error('SMTP_ARGS_DENIED');
    for (const k of Object.keys(data)) data[k] = undefined;
    process.stdout.write('SMTP_OK');
  } finally { input?.fill(0); chunks.forEach(c => c.fill(0)); chunks.length = 0; }
}
module.exports = { variablesFor, frontendAuthority, verifyOnly, checkManifest, sharedConfig, profileRuntimeRoot, runtimeRequest, installedChecks, noReparse };
if (require.main === module) main().catch(() => { process.exitCode = 1; });
