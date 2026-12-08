import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { obtenerMedidorGroqLocal } from './tokenizer-groq-local';

const root=process.cwd();
const ps=resolve('scripts/groq-custodia.ps1');
const host=resolve('scripts/groq-servidor-fijo.cjs');
const fixture=resolve('harness/groq-servidor-doble.cjs');
const osEnv=()=>({SystemRoot:process.env.SystemRoot,WINDIR:process.env.WINDIR,TEMP:process.env.TEMP,TMP:process.env.TMP});
describe('Brecha host DPAPI: solo fixture/nuevas rutas, cero Nest/SQL/red reales',()=>{
  test('entrypoint fijo default OFF no importa librerías servidor ni AppModule',()=>{
    const r=spawnSync(process.execPath,[fixture],{env:osEnv(),encoding:'utf8',timeout:10000});
    expect(r.status).toBe(0);expect(r.stderr).toBe('');
    expect(JSON.parse(r.stdout)).toEqual({estado:'GROQ_HOST_PREFLIGHT_OFF',nestCargado:false,dpapi:'NO_LEIDA',registro:'OFF',egreso:'OFF',necesitaEntornoGeneracionMovil:true});
  });
  test('PS default preflight no JWT/DPAPI/SQL y no hereda NodeOptions ni API keys',()=>{
    const r=spawnSync('powershell.exe',['-NoProfile','-File',ps],{env:{...osEnv(),PATH:process.env.PATH,NODE_OPTIONS:'NO_HEREDAR',AI_API_KEY:'NO_HEREDAR'},
      encoding:'utf8',timeout:15000});
    expect(r.status).toBe(0);expect(r.stderr).toBe('');expect(r.stdout.trim()).toBe('GROQ_HOST_PREFLIGHT_OFF_SIN_NEST_DPAPI_SQL');
  },20000);
  test('DPAPI ficticio → hijo DOBLE fijo con mismo JWT/DB, wrapper real ejercitado sin libs servidor',()=>{
    const r=spawnSync('powershell.exe',['-NoProfile','-File',ps,'-Accion','FixtureServidorTest'],
      {env:{...osEnv(),PATH:process.env.PATH},encoding:'utf8',timeout:30000});
    expect(r.status).toBe(0);expect(r.stderr).toBe('');expect(r.stdout.trim()).toBe('FIXTURE_HOST_DPAPI_GENERACION_ALLOWLIST_DRAIN_OK');
    expect(r.stdout).not.toMatch(/FICTICIO_NO|FICTICIO_JWT|postgresql:|01000000/);
  },35000);
  test('ServidorReal sin generación falla ANTES de construir Store/leer clave real',()=>{
    const r=spawnSync('powershell.exe',['-NoProfile','-File',ps,'-Accion','ServidorReal'],
      {env:{...osEnv(),PATH:process.env.PATH},encoding:'utf8',timeout:15000});
    expect(r.status).toBe(1);expect(r.stderr).toBe('');expect(r.stdout.trim()).toBe('CUSTODIA_HOST_GENERACION_NO_DISPONIBLE');
    const s=readFileSync(ps,'utf8');const fn=s.slice(s.indexOf('function Iniciar-GroqServidorReal'),s.indexOf('function Write-Protected'));
    expect(fn.indexOf('Test-ServidorGeneration')).toBeLessThan(fn.indexOf('[GroqPrivateStore]::new'));
  },20000);
  test('host real sin generación autorizada rechaza antes de importar Nest/AppModule',()=>{
    const r=spawnSync(process.execPath,[fixture,'--iniciar-generacion-autorizada'],{env:osEnv(),encoding:'utf8',timeout:5000});
    expect(r.status).toBe(1);expect(r.stdout).toBe('');expect(r.stderr).toBe('');
  });
  test.each([{args:['--worker','otro.cjs']},{args:['--iniciar-generacion-autorizada','--path=otro']},{args:['--activar']}])('rechaza paths/flags arbitrarios %p',({args})=>{
    const r=spawnSync(process.execPath,[host,...args],{env:osEnv(),encoding:'utf8',timeout:5000});
    expect(r.status).toBe(1);expect(r.stdout).toBe('');expect(r.stderr).toBe('');
  });
  test('import definiciones servidor no arranca ni lee custodia',()=>{
    const r=spawnSync('powershell.exe',['-NoProfile','-File',ps,'-Accion','DefinicionesServidor'],
      {env:{...osEnv(),PATH:process.env.PATH},encoding:'utf8',timeout:10000});
    expect(r.status).toBe(0);expect(r.stdout).toBe('');expect(r.stderr).toBe('');
  },15000);
  test('tokenizer usa base fija autorizada aun con cwd sandbox sin .env',async()=>{
    const before=process.cwd();
    try{
      process.chdir(resolve(root,'.expo-go-sandbox-b679e217'));
      const medir=obtenerMedidorGroqLocal(undefined,root);
      const n=await medir(JSON.stringify({model:'openai/gpt-oss-20b',messages:[{role:'user',content:'Fixture local'}]}));
      expect(n).toBeGreaterThan(0);expect(n).toBeLessThanOrEqual(2150);
      expect(process.cwd()).toBe(resolve(root,'.expo-go-sandbox-b679e217'));
    }finally{process.chdir(before);}
  });
  test('no generación/redefinición JWT; servidor fijo env actual y artefacto aislado, no dist activo',()=>{
    const s=readFileSync(host,'utf8');expect(s).not.toMatch(/JWT_SECRET\s*=|randomBytes|readFileSync.*(?:credentials|\.env)|process\.chdir/);
    expect(s).toContain('prepararRegistroGroqPrivado(process.env,root)');expect(s).toContain("'.artifacts/groq-cierre/src'");
    expect(s).toContain("process.stdin.once('end'");expect(s).toContain('logger: false');
    const native=readFileSync(resolve(root,'.expo-go-sandbox-b679e217/functional-native-console.ps1'),'utf8');
    expect(native).toContain("$vars['JWT_SECRET']=[Convert]::ToBase64String($bytes)");
    expect(native).toContain('[OwnBackendConsole]::Start');
    const script=readFileSync(ps,'utf8');expect(script).toContain('CopyToAsync(Stream.Null)');
    expect(script).toContain("$psi.EnvironmentVariables.Clear()");expect(script).toContain('ZeroFreeBSTR');
  });
  test('patch preparado es rama OFF de mismo launcher/generación, no se aplica al worker activo',()=>{
    const patch=readFileSync(resolve(root,'scripts/groq-integrar-native-console.patch'),'utf8');
    const additions=patch.split('\n').filter(l=>l.startsWith('+')&&!l.startsWith('+++')).join('\n');
    expect(additions).toContain('Iniciar-GroqServidorReal -EntornoGeneracion $vars');
    expect(additions).toContain("GetEnvironmentVariable('SAM_GROQ_HOST_AUTORIZADO'");
    expect(additions).not.toMatch(/JWT_SECRET\s*\]|randomBytes|GetBytes|OwnBackendConsole.*Start/);
    const active=readFileSync(resolve(root,'.expo-go-sandbox-b679e217/functional-native-console.ps1'),'utf8');
    expect(active).not.toContain('Iniciar-GroqServidorReal');
    expect(active).toContain("$vars['JWT_SECRET']=[Convert]::ToBase64String($bytes)");
    // Aplicabilidad exacta del hunk en memoria solamente, no write del launcher.
    const lines=patch.trimEnd().split('\n').slice(3);
    const old=lines.filter(l=>l.startsWith(' ')||l.startsWith('-')).map(l=>l.slice(1)).join('\n');
    const next=lines.filter(l=>l.startsWith(' ')||l.startsWith('+')).map(l=>l.slice(1)).join('\n');
    const normalized=active.replace(/\r\n/g,'\n');
    expect(normalized.split(old)).toHaveLength(2);
    const prepared=normalized.replace(old,next);
    expect(prepared).toContain('Iniciar-GroqServidorReal -EntornoGeneracion $vars');
    expect(prepared.match(/\$vars\['JWT_SECRET'\]=/g)).toHaveLength(1);
  });
});
