'use strict';
const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process');
const runtime = require('./smtp-runtime.cjs');
const data = () => ({ login: 'SMTP_LOGIN_SINTETICO', clave: 'SMTP_CLAVE_SINTETICA', from: 'qa@example.invalid', frontend: 'exp://metro.example.invalid:8081/--/reset' });
const library = path.join(__dirname, 'smtp-runtime-store.ps1');
const q = s => "'" + s.replaceAll("'", "''") + "'";
function ps(input) {
  const r = cp.spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '-'], { input: input + '\n\n', encoding: 'utf8', timeout: 40000 });
  if (r.status !== 0 || r.stderr) throw Error('LAB_PS_FAILED: ' + r.status + ' ' + r.stderr + ' ' + (r.stdout.match(/LAB_CHILD_STATUS exit=\d+ expectedOutput=(?:True|False) stderrEmpty=(?:True|False)/)?.[0] || ''));
  expect(r.stdout).not.toMatch(/SMTP_LOGIN_SINTETICO|SMTP_CLAVE_SINTETICA|qa@example.invalid/);
  return r.stdout.trim();
}
describe('SMTP persistente: laboratorio sintetico sin SMTP ni datos reales', () => {
  it('misma config STARTTLS; RF03 ON RF21 OFF sin copiar variables IA', () => {
    const env = runtime.variablesFor(data());
    expect(env).toMatchObject({ SMTP_HOST: 'smtp-relay.brevo.com', SMTP_PORT: '587', SMTP_SECURE: 'false',
      RF03_CORREO_ENABLED: 'true', RF21_CORREO_ENABLED: 'false', RF21_CORREO_SCHEDULER_ENABLED: 'false' });
    expect(runtime.sharedConfig()(env)).toMatchObject({ requireTLS: true, secure: false, tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' } });
    expect(Object.keys(env).some(k => k.startsWith('AI_'))).toBe(false);
  });
  it.each([null, {}, { ...data(), clave: '' }, { ...data(), clave: 'a\nb' }, { ...data(), extra: 'injection' },
    { ...data(), frontend: 'https://example.invalid/reset' }, { ...data(), frontend: 'exp://metro.example.invalid:8081/--/reset?token=bad' },
    { ...data(), frontend: 'exp://user@metro.example.invalid:8081/--/reset' }, { ...data(), frontend: 'exp://metro.example.invalid:8082/--/reset' }])('entrada invalida no genera entorno: %j', value => {
    expect(() => runtime.variablesFor(value)).toThrow();
  });
  it('verify TLS/AUTH nunca envia y cierra, incluso error sensible descartable', async () => {
    const sendMail = jest.fn(), close = jest.fn(), verify = jest.fn(async () => true), create = jest.fn(() => ({ verify, close, sendMail }));
    await runtime.verifyOnly(data(), create);
    expect(create.mock.calls[0][0]).toMatchObject({ host: 'smtp-relay.brevo.com', port: 587, requireTLS: true, logger: false, debug: false });
    expect(verify).toHaveBeenCalledTimes(1); expect(sendMail).not.toHaveBeenCalled(); expect(close).toHaveBeenCalledTimes(1);
    verify.mockRejectedValueOnce(Error('ERROR_SINTETICO_PROVEEDOR'));
    await expect(runtime.verifyOnly(data(), create)).rejects.toThrow(); expect(close).toHaveBeenCalledTimes(2);
  });
  it('manifest exacto SDK58: no acepta otro host ni redirecciones', async () => {
    const manifest = { extra: { expoClient: { hostUri: 'metro.example.invalid:8081', sdkVersion: '58.0.0' } } };
    const request = jest.fn(async () => new Response(JSON.stringify(manifest)));
    await runtime.checkManifest(data().frontend, request);
    expect(request.mock.calls[0][1]).toMatchObject({ redirect: 'error', headers: { 'expo-platform': 'android' } });
    manifest.extra.expoClient.hostUri = 'other.example.invalid:8081';
    await expect(runtime.checkManifest(data().frontend, request)).rejects.toThrow();
  });
  it('CLI invalida no imprime entrada ni errores SMTP crudos', () => {
    const r = cp.spawnSync(process.execPath, [path.join(__dirname, 'smtp-runtime.cjs'), 'validar'], { input: JSON.stringify({ ...data(), clave: '' }), encoding: 'utf8', timeout: 15000 });
    expect(r.status).toBe(1); expect(r.stdout + r.stderr).toBe('');
  });
  it('todos los scripts PS compilan y el almacenamiento verifica ACL/ancestros/reparse', () => {
    expect(ps(`$ErrorActionPreference='Stop'
$ts=$null;$es=$null
foreach($f in @(${q(library)},${q(path.join(__dirname, 'smtp-runtime.ps1'))},${q(path.join(__dirname, 'groq-custodia.ps1'))})) { [void][Management.Automation.Language.Parser]::ParseFile($f,[ref]$ts,[ref]$es);if($es.Count){exit 9} }

. ${q(library)}
'PS_PARSE_AND_CSHARP_OK'
`)).toBe('PS_PARSE_AND_CSHARP_OK');
    const code = fs.readFileSync(library, 'utf8');
    expect(code).toContain('ReparsePoint'); expect(code).toContain('FileShare.Read'); expect(code).toContain('0x20080,3');
    expect(code).toContain('AreAccessRulesProtected'); expect(code).toContain('DeleteSubdirectoriesAndFiles');
    expect(code).not.toMatch(/LocalMachine|groq-api-key|AI_API_KEY/);
  });
  it('filtro REAL New-ServidorProcess + hook producen entorno del hijo falso, sin tocar JWT/DB', () => {
    const broker = path.join(__dirname, 'groq-custodia.ps1');
    expect(ps(`$ErrorActionPreference='Stop'
. ${q(broker)} -Accion DefinicionesServidor
. ${q(library)}
function Read-SmtpRuntimeVariables { return @{SMTP_CONFIG_SOURCE='SHARED';SMTP_HOST='smtp-relay.brevo.com';SMTP_PORT='587';SMTP_SECURE='false';SMTP_USER='SMTP_LOGIN_SINTETICO';SMTP_PASS='SMTP_CLAVE_SINTETICA';SMTP_FROM='qa@example.invalid';FRONTEND_URL='exp://metro.example.invalid:8081/--/reset';RF03_CORREO_ENABLED='true';RF21_CORREO_ENABLED='false';RF21_CORREO_SCHEDULER_ENABLED='false'} }

$g=@{HOST='127.0.0.1';PORT='3000';JWT_SECRET='JWT_SINTETICO_NO_REAL';DATABASE_URL='DB_SINTETICA_NO_REAL';PUSH_SCHEDULER_ENABLED='false';EXPO_PUSH_ENABLED='false';SAM_GROQ_HOST_AUTORIZADO='true';SAM_GROQ_REGISTRO_APROBADO='true';SAM_GROQ_DATOS_REALES_APROBADOS='true';SAM_GROQ_MEDICION_CONSERVADORA_APROBADA='true';SAM_GROQ_PREFLIGHT_APROBADO='true';SAM_GROQ_AVISO_VERSION='groq-aviso-v1.0';SAM_GROQ_EGRESO_APROBADO='false';SMTP_PASS='ENV_NO_DEBE_PASAR'}
foreach($k in @('SystemRoot','WINDIR','COMSPEC','PATH')){$v=[Environment]::GetEnvironmentVariable($k,'Process');if($null -ne $v){$g[$k]=$v}}

$body=(Get-Command New-ServidorProcess).ScriptBlock.ToString()
# Import ya cargado: solo sustitucion en RAM para inyectar almacen sintetico; filtro original intacto.
$body=$body.Replace('. $smtpExtension','# import cargado por laboratorio')
$body=$body.Replace('$PSScriptRoot',${q(q(__dirname))})
$factory=[ScriptBlock]::Create($body)
$p=& $factory $g $false
if($p.EnvironmentVariables['SMTP_PASS'] -cne 'SMTP_CLAVE_SINTETICA' -or $p.EnvironmentVariables['JWT_SECRET'] -cne $g['JWT_SECRET'] -or $p.EnvironmentVariables['DATABASE_URL'] -cne $g['DATABASE_URL'] -or $p.EnvironmentVariables['RF03_CORREO_ENABLED'] -cne 'true' -or $p.EnvironmentVariables['RF21_CORREO_ENABLED'] -cne 'false' -or $p.EnvironmentVariables['RF21_CORREO_SCHEDULER_ENABLED'] -cne 'false'){exit 4}
$p.WorkingDirectory=${q(__dirname)}
$p.Arguments='-e "if(!process.env.SMTP_PASS||process.env.RF03_CORREO_ENABLED!==''true''||process.env.RF21_CORREO_ENABLED!==''false''||process.env.SAM_GROQ_EGRESO_APROBADO!==''false''){process.exit(2)}process.stdout.write(''LAB_CHILD_OK'')"'
foreach($restart in 1..2){
$child=[Diagnostics.Process]::new();$child.StartInfo=$p
if(-not $child.Start()){exit 5}
$child.StandardInput.Close();$out=$child.StandardOutput.ReadToEnd();$err=$child.StandardError.ReadToEnd();$child.WaitForExit()
if($child.ExitCode -ne 0 -or $out -cne 'LAB_CHILD_OK' -or $err){Write-Output ('LAB_CHILD_STATUS exit='+$child.ExitCode+' expectedOutput='+($out -ceq 'LAB_CHILD_OK')+' stderrEmpty='+(-not $err));exit 6}
$child.Dispose()
}

$p.EnvironmentVariables.Clear()
'FILTER_REAL_FAKE_CHILD_ENV_OK'
`)).toBe('FILTER_REAL_FAKE_CHILD_ENV_OK');
  });
  it('hook sin provision queda OFF, y con provision rechaza Groq ON', () => {
    expect(ps(`$ErrorActionPreference='Stop'
. ${q(library)}
function Read-SmtpRuntimeVariables { return $null }

$p=[Diagnostics.ProcessStartInfo]::new()
Add-SmtpRuntimeEnvironment $p @{}
if($p.EnvironmentVariables['RF03_CORREO_ENABLED'] -cne 'false' -or $p.EnvironmentVariables['RF21_CORREO_ENABLED'] -cne 'false'){exit 3}
function Read-SmtpRuntimeVariables { return @{SMTP_PASS='SMTP_CLAVE_SINTETICA'} }

$denied=$false
try{Add-SmtpRuntimeEnvironment $p @{SAM_GROQ_EGRESO_APROBADO='true'}}catch{$denied=$true}
if(-not $denied){exit 4}
$p.EnvironmentVariables.Clear()
'HOOK_FAIL_CLOSED_OK'
`)).toBe('HOOK_FAIL_CLOSED_OK');
  });
  it('DPAPI CurrentUser y ACL reales: persiste solo cifrado y un segundo proceso lo abre tras reinicio', () => {
    const lab = cp.spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '-'], { input: `
$ErrorActionPreference='Stop'
$dir=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) ('Temp\\smtp-lab-'+[Guid]::NewGuid().ToString('N'))
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
$a=[Security.AccessControl.DirectorySecurity]::new();$a.SetOwner($sid);$a.SetAccessRuleProtection($true,$false);$a.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow'))
[void]([IO.DirectoryInfo]::new($dir).Create($a))
Write-Output $dir

`, encoding: 'utf8', timeout: 15000 });
    expect(lab.status).toBe(0); expect(lab.stderr).toBe('');
    const parent = lab.stdout.trim(); expect(path.basename(parent)).toMatch(/^smtp-lab-[a-f0-9]{32}$/);
    const setup = `. ${q(library)}\n$ctor=[SamSmtpStore].GetConstructor([Reflection.BindingFlags]'NonPublic,Instance',$null,[Type[]]@([string],[bool]),$null)\n$store=$ctor.Invoke(@(${q(parent)},$true))\n`;
    try {
      expect(ps(`$ErrorActionPreference='Stop'
${setup}
try{$bytes=[Text.Encoding]::UTF8.GetBytes('SMTP_CLAVE_SINTETICA');$cipher=[Security.Cryptography.ProtectedData]::Protect($bytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser);$store.Write($cipher);[Array]::Clear($bytes,0,$bytes.Length);[Array]::Clear($cipher,0,$cipher.Length)}finally{$store.Dispose()}
'STORE_CIPHER_ACL_OK'
`)).toBe('STORE_CIPHER_ACL_OK');
      expect(ps(`$ErrorActionPreference='Stop'
${setup}
try{$cipher=$store.Read();$bytes=[Security.Cryptography.ProtectedData]::Unprotect($cipher,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser);if([Text.Encoding]::UTF8.GetString($bytes) -cne 'SMTP_CLAVE_SINTETICA'){exit 3};[Array]::Clear($bytes,0,$bytes.Length);[Array]::Clear($cipher,0,$cipher.Length)}finally{$store.Dispose()}
'STORE_SECOND_PROCESS_OK'
`)).toBe('STORE_SECOND_PROCESS_OK');
      const cipher = fs.readFileSync(path.join(parent, 'SamProject-SmtpRF03/secrets/brevo-rf03.dpapi'));
      expect(cipher.toString('utf8')).not.toContain('SMTP_CLAVE_SINTETICA');
      expect(ps(`$ErrorActionPreference='Stop'
${setup}
$file=$store.FilePath;$store.Dispose()
$info=[IO.FileInfo]::new($file)
# Solicitar y persistir exclusivamente Access (DACL): no Owner, Group ni Audit/SACL.
$acl=$info.GetAccessControl([Security.AccessControl.AccessControlSections]::Access)
$acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-1-0'),'Read','Allow'))
$info.SetAccessControl($acl)
$store=$ctor.Invoke(@(${q(parent)},$false));$denied=$false
try{[void]$store.Read()}catch{$denied=$true}finally{$store.Dispose()}
if(-not $denied){exit 4}
'STORE_WEAK_ACL_DENIED'
`)).toBe('STORE_WEAK_ACL_DENIED');
    } finally { fs.rmSync(parent, { recursive: true, force: false }); }
  });
  it('transaccion de CODIGO prepara rollback antes de escribir y restaura ante fallo, sin reiniciar', () => {
    const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'smtp-code-lab-'));
    const { applyCodeTransaction } = require('./smtp-runtime-instalar.cjs');
    try {
      fs.mkdirSync(path.join(dir, '.artifacts')); fs.mkdirSync(path.join(dir, 'scripts'));
      fs.writeFileSync(path.join(dir, 'scripts/old.cjs'), 'CODIGO_ANTERIOR_SINTETICO');
      const files = new Map([['scripts/old.cjs', Buffer.from('CODIGO_NUEVO_SINTETICO')], ['scripts/new.cjs', Buffer.from('CODIGO_NUEVO_SINTETICO')]]);
      const marker = path.join(dir, 'scripts/marker.json');
      expect(() => applyCodeTransaction(dir, files, marker, () => { throw Error('FALLO_SINTETICO'); })).toThrow('SMTP_INSTALL_ROLLED_BACK_NO_RESTART');
      expect(fs.readFileSync(path.join(dir, 'scripts/old.cjs'), 'utf8')).toBe('CODIGO_ANTERIOR_SINTETICO');
      expect(fs.existsSync(path.join(dir, 'scripts/new.cjs'))).toBe(false); expect(fs.existsSync(marker)).toBe(false);
      expect(fs.readdirSync(path.join(dir, '.artifacts'))).toHaveLength(1);
    } finally { fs.rmSync(dir, { recursive: true, force: false }); }
  });
});
