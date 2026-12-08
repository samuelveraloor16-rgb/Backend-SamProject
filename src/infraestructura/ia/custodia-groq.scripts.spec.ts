import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
describe('Custodia Windows exclusivamente fixture, no archivo de clave real',()=>{
  test('DPAPI CurrentUser/ACL/create replace/delete/denies y child-env OFF reales con ficticio',()=>{
    const r=spawnSync('powershell.exe',['-NoProfile','-File',resolve('scripts/groq-custodia.ps1'),'-Accion','FixtureTest'],
      {encoding:'utf8',timeout:30000,windowsHide:true});
    expect(r.status).toBe(0);expect(r.stderr).toBe('');
    expect(r.stdout.trim().split(/\r?\n/)).toEqual(['PROBE_OFF_OK_SIN_ENDPOINT_NI_EGRESO','FIXTURE_DPAPI_ACL_8_CHECKS_OK']);
    expect(r.stdout).not.toMatch(/FICTICIO|01000000|Bearer|gsk_/);
  },35000);
  test('CLI no acepta ruta/secreto/child arbitrarios; ACL antes de escritura y limpieza nativa',()=>{
    const s=readFileSync(resolve('scripts/groq-custodia.ps1'),'utf8');
    expect(s).toContain('Read-Host');expect(s).toContain('-AsSecureString');expect(s).toContain('ZeroFreeBSTR');
    expect(s).toContain('FileMode.CreateNew');expect(s).toContain('File.Replace(temp,FilePath,null)');
    expect(s).toContain('SetAccessRuleProtection(true,false)');expect(s).toContain('ReparsePoint');expect(s).toContain('GetOwner');
    expect(s).not.toMatch(/setx|SetEnvironmentVariable|GetEnvironmentVariable\(['"]AI_API_KEY|Out-File|WriteAllText/i);
    expect(s.split('\n')[0]).not.toMatch(/Path|Secret|Key/);
    expect(s).toContain("$psi.EnvironmentVariables.Clear()");expect(s).toContain("'groq-privado-off.cjs'");
    expect(s).toContain("-cne 'ELIMINAR'");
  });
  test('hijo privado default OFF sin key, no sockets ni bootstrap',()=>{
    const r=spawnSync(process.execPath,[resolve('scripts/groq-privado-off.cjs')],{encoding:'utf8',env:{SystemRoot:process.env.SystemRoot}});
    expect(r.status).toBe(1);expect(r.stdout).toBe('');expect(r.stderr).toBe('');
    const s=readFileSync(resolve('scripts/groq-privado-off.cjs'),'utf8');expect(s).not.toMatch(/require\(|listen\(|https|console\./);
  });
});
