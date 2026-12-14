'use strict';
const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process');
const file = path.join(__dirname, 'smtp-runtime-store.ps1');
const q = s => "'" + s.replaceAll("'", "''") + "'";
function run(body) {
  // Extraer solo la funcion pura con parser PS: no cargar biblioteca/C#/DPAPI ni instalacion real.
  const script = `$ErrorActionPreference='Stop'
$tokens=$null;$errors=$null
$ast=[Management.Automation.Language.Parser]::ParseFile(${q(file)},[ref]$tokens,[ref]$errors)
if($errors.Count){exit 9}
$function=$ast.Find({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -ceq 'Resolve-SmtpInstalledScripts'},$true)
if($null -eq $function){exit 8}
. ([ScriptBlock]::Create($function.Extent.Text))
${body}

`;
  const r = cp.spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '-'], { input: script, encoding: 'utf8', timeout: 15000 });
  expect(r.status).toBe(0); expect(r.stderr).toBe(''); return r.stdout.trim();
}
it('reproduce worktree sin config generado: resuelve la instalacion, no el worktree', () => {
  expect(run(`$actual=Resolve-SmtpInstalledScripts 'C:\\fixture\\Backend-SamProject\\.artifacts\\publicacion-20261211\\tree\\scripts'
if($actual -cne 'C:\\fixture\\Backend-SamProject\\scripts'){exit 3}
'RESOLUTION_OK'`)).toBe('RESOLUTION_OK');
});
it('biblioteca instalada conserva su ruta; no usa cwd ni variables para buscar otra', () => {
  expect(run(`$actual=Resolve-SmtpInstalledScripts 'C:\\fixture\\Backend-SamProject\\scripts'
if($actual -cne 'C:\\fixture\\Backend-SamProject\\scripts'){exit 3}
'INSTALLED_OK'`)).toBe('INSTALLED_OK');
});
it('rechaza layout publico parecido pero no autorizado', () => {
  expect(run(`$denied=$false
try{Resolve-SmtpInstalledScripts 'C:\\fixture\\otro\\publicacion-20261211\\tree\\scripts'|Out-Null}catch{$denied=$true}
if(-not $denied){exit 3}
'DENIED_OK'`)).toBe('DENIED_OK');
});
it('config generado e integridad/validacion usan instalacion; guarda ACL precede a DPAPI', () => {
  const source = fs.readFileSync(file, 'utf8');
  const read = source.slice(source.indexOf('function Read-SmtpRuntimeVariables'), source.indexOf('function Add-SmtpRuntimeEnvironment'));
  expect(read).toContain('Resolve-SmtpInstalledScripts $PSScriptRoot');
  expect(read).toContain('CheckCode((Join-Path $installedDirectory $f))');
  expect(read).toContain("Invoke-SmtpHelper 'integridad' '{}' -InstalledCode");
  expect(read).toContain("Invoke-SmtpHelper 'validar' $json -InstalledCode");
  expect(read.indexOf('CheckCode')).toBeLessThan(read.indexOf('$store.Read()'));
  expect(read.indexOf("Invoke-SmtpHelper 'integridad'")).toBeLessThan(read.indexOf('::Unprotect'));
});
