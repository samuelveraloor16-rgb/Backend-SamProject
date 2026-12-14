'use strict';
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const { preparar } = require('./smtp-preparar-sesion.cjs');
const fixture = () => ({ login: 'LOGIN_SINTETICO_NO_REAL', clave: 'CLAVE_SINTETICA_NO_REAL', from: 'qa@example.invalid' });
const script = path.join(__dirname, 'smtp-preparar-sesion.ps1');

describe('Preparacion SMTP local efimera, sin envio', () => {
  it('usa validador compartido y fija todos los gates OFF, sin depender del entorno', () => {
    let recibido;
    expect(preparar(fixture())).toEqual({ valida: true, rf03: false, rf21: false, scheduler: false });
    preparar(fixture(), variables => {
      recibido = variables;
      return { port: 587, secure: false, requireTLS: true, tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' } };
    });
    expect(recibido).toMatchObject({ SMTP_CONFIG_SOURCE: 'SHARED', SMTP_HOST: 'smtp-relay.brevo.com', SMTP_PORT: '587',
      SMTP_SECURE: 'false', RF03_CORREO_ENABLED: 'false', RF21_CORREO_ENABLED: 'false', RF21_CORREO_SCHEDULER_ENABLED: 'false' });
    expect(Object.keys(recibido).some(k => k.startsWith('RF21_SMTP'))).toBe(false);
  });
  it.each([null, [], {}, { ...fixture(), clave: '' }, { ...fixture(), clave: '   ' }, { ...fixture(), login: 'bad\nlogin' },
    { ...fixture(), clave: 'bad\nkey' }, { ...fixture(), from: 'bad' }, { ...fixture(), from: 'a@example.invalid,b@example.invalid' },
    { ...fixture(), RF03_CORREO_ENABLED: 'true' }, { ...fixture(), clave: 'x'.repeat(4097) }])('rechaza forma invalida sin lanzar datos: %j', datos => {
    expect(preparar(datos)).toBeNull();
  });
  it('rechaza una regresion del validador que permita TLS inseguro', () => {
    expect(preparar(fixture(), () => ({ port: 587, secure: false, requireTLS: false, tls: { rejectUnauthorized: false } }))).toBeNull();
  });
  it.each(['valida', 'invalida'])('pipe stdin real solo emite estado sin secretos: %s', caso => {
    const datos = fixture(); if (caso === 'invalida') datos.from = 'bad';
    const r = cp.spawnSync(process.execPath, [path.join(__dirname, 'smtp-preparar-sesion.cjs')], {
      input: JSON.stringify(datos), encoding: 'utf8', timeout: 15000,
    });
    expect(r.status).toBe(caso === 'valida' ? 0 : 1);
    expect(r.stdout).toBe(caso === 'valida' ? 'SMTP_PREPARACION_VALIDA_OFF' : '');
    expect(r.stderr).toBe('');
    expect(r.stdout + r.stderr).not.toMatch(/SINTETIC|example.invalid/);
  });
  it('payload invalido y oversized no imprime entrada ni excepciones', () => {
    for (const input of ['not-json-SINTETICO', 'x'.repeat(17000)]) {
      const r = cp.spawnSync(process.execPath, [path.join(__dirname, 'smtp-preparar-sesion.cjs')], { input, encoding: 'utf8', timeout: 15000 });
      expect(r.status).toBe(1); expect(r.stdout + r.stderr).toBe('');
    }
  });
  it('script solo usa prompts seguros, stdin y limpieza; no persiste ni lanza Backend', () => {
    const text = fs.readFileSync(script, 'utf8');
    expect((text.match(/= Read-Host .* -AsSecureString/g) || []).length).toBe(3);
    expect(text).toContain('ZeroFreeBSTR'); expect(text).toContain('$secreto.Dispose()');
    expect(text).toContain('$inicio.EnvironmentVariables.Clear()');
    expect(text).toContain('$proceso.StandardInput.Write($json)');
    expect(text).not.toMatch(/SetEnvironmentVariable|\$env:|Set-Content|Out-File|WriteAllText|Export-Clixml|Start-Transcript|dist\\main|JWT_SECRET/);
    expect(text).not.toMatch(/Write-(?:Output|Host|Error).*\$(?:datos|json|login|clave|remitente|salida|errorDescartado|_)/);
    const helper = fs.readFileSync(path.join(__dirname, 'smtp-preparar-sesion.cjs'), 'utf8');
    expect(helper).not.toMatch(/require\(['"](?:nodemailer|node:net|node:tls|dotenv)['"]\)|writeFile|createTransport|sendMail|\.verify\(/);
  });
  it('politica de registro habilitada rechaza antes del primer prompt', () => {
    const comando = `
function Test-Path { param($LiteralPath,$PathType)
 if($LiteralPath -like 'HK*'){return $true}
 Microsoft.PowerShell.Management\\Test-Path -LiteralPath $LiteralPath
}

function Get-ItemProperty { param($LiteralPath,$Name,$ErrorAction) @{EnableTranscripting=1} }

function Read-Host { Write-Output 'PROMPT_NO_DEBE_OCURRIR';throw 'NO' }

& '${script.replaceAll("'", "''")}'

`;
    const r = cp.spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '-'], { input: comando, encoding: 'utf8', timeout: 15000 });
    expect(r.status).toBe(1); expect(r.stderr).toBe('');
    expect(r.stdout).not.toContain('PROMPT_NO_DEBE_OCURRIR');
    expect(r.stdout).toContain('No se pudo validar');
  });
  it.each(['valida', 'invalida'])('PowerShell real, prompts sinteticos ocultos y salida sanitizada: %s', caso => {
    const from = caso === 'valida' ? 'qa@example.invalid' : 'bad';
    const comando = `
$ErrorActionPreference='Stop'
$tokens=$null;$errores=$null
[void][Management.Automation.Language.Parser]::ParseFile('${script.replaceAll("'", "''")}',[ref]$tokens,[ref]$errores)
if($errores.Count){exit 8}
$global:SmtpSyntheticPromptIndex=0
function Read-Host { param([string]$Prompt,[switch]$AsSecureString)
 if(-not $AsSecureString){throw 'PROMPT_INSEGURO'}
 $global:SmtpSyntheticPromptIndex++
 $v=if($global:SmtpSyntheticPromptIndex -eq 1){'LOGIN_SINTETICO_NO_REAL'}elseif($global:SmtpSyntheticPromptIndex -eq 2){'CLAVE_SINTETICA_NO_REAL'}else{'${from}'}
 ConvertTo-SecureString $v -AsPlainText -Force
}

& '${script.replaceAll("'", "''")}'

`;
    const r = cp.spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '-'], {
      input: comando, encoding: 'utf8', timeout: 30000,
    });
    expect(r.status).toBe(caso === 'valida' ? 0 : 1);
    expect(r.stderr).toBe('');
    expect(r.stdout).not.toMatch(/LOGIN_SINTETICO|CLAVE_SINTETICA|qa@example.invalid/);
    expect(r.stdout).toContain(caso === 'valida' ? 'Backend actual NO configurado ni reiniciado' : 'No se pudo validar');
  });
});
