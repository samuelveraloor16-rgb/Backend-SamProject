import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const {readGroqLanConfig}=require('../../../scripts/groq-lan-config.cjs') as {readGroqLanConfig:(file:string,fs?:unknown)=>Record<string,string>|null};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {requireGeneration}=require('../../../scripts/groq-servidor-fijo.cjs') as {requireGeneration:(env:Record<string,string|undefined>,key?:boolean)=>void};
const config=(c:unknown)=>readGroqLanConfig('fixture',{existsSync:()=>true,readFileSync:()=>JSON.stringify(c)});
describe('Launcher LAN focal: OFF por defecto y custodia real solo con fixture',()=>{
  test('ausente y apagado permanecen OFF',()=>{
    expect(readGroqLanConfig('fixture',{existsSync:()=>false})).toBeNull();
    expect(config({version:'groq-lan-v1',habilitado:false,egreso:false})).toBeNull();
  });
  test.each([{version:'groq-lan-v1',habilitado:false,egreso:true},{version:'groq-lan-v1',habilitado:true,egreso:true,AI_API_KEY:'FICTICIO'},{version:'otra',habilitado:true,egreso:true}])('rechaza configuración extra/ambigua %j',c=>expect(()=>config(c)).toThrow('GROQ_LAN_CONFIG_INVALIDA'));
  test('activación explícita mantiene gates independientes y topes, no contiene secretos',()=>{
    const c=config({version:'groq-lan-v1',habilitado:true,egreso:false})!;
    expect(c.SAM_GROQ_REGISTRO_APROBADO).toBe('true');expect(c.SAM_GROQ_EGRESO_APROBADO).toBe('false');
    expect(c.AI_GROQ_MAX_CONCURRENCY).toBe('1');expect(c.AI_MAX_INPUT_TOKENS).toBe('2150');expect(c.AI_MAX_OUTPUT_TOKENS).toBe('500');
    expect(c.AI_API_KEY).toBeUndefined();expect(c.JWT_SECRET).toBeUndefined();expect(c.DATABASE_URL).toBeUndefined();
  });
  test('host LAN acepta solo binding/policy/canal aprobados, sin leer custodia',()=>{
    const c={...config({version:'groq-lan-v1',habilitado:true,egreso:true})!,HOST:'192.168.11.110',PORT:'3007',MVP_PRIVATE_LAN:'approved-192.168.11.110',PUSH_SCHEDULER_ENABLED:'false',EXPO_PUSH_ENABLED:'false',JWT_SECRET:'FICTICIO',DATABASE_URL:'postgresql://fixture:fixture@127.0.0.1:55432/samproject_expo',SAM_GROQ_LAN_PIPE:'\\\\.\\pipe\\samproject-groq-lan-'+'a'.repeat(32),SAM_GROQ_LAN_TOKEN:'b'.repeat(96)};
    expect(()=>requireGeneration(c,false)).not.toThrow();
    for(const delta of [{HOST:'0.0.0.0'},{SAM_GROQ_LAN_TOKEN:''},{PORT:'3008'},{SAM_GROQ_HOST_AUTORIZADO:'false'},{DATABASE_URL:'postgresql://fixture:fixture@127.0.0.1:5432/principal'}])expect(()=>requireGeneration({...c,...delta},false)).toThrow();
  });
  test('DPAPI ficticio→Node fijo con Nest DOBLE, canal Windows real, cierre y reinicio serial',()=>{
    const env:Record<string,string>={};for(const k of ['SystemRoot','WINDIR','TEMP','TMP','PATH','LOCALAPPDATA','USERPROFILE','APPDATA'])if(process.env[k])env[k]=process.env[k]!;
    const r=spawnSync(process.execPath,[resolve('harness/groq-lan-lifecycle-fixture.cjs')],{env,encoding:'utf8',timeout:80000});
    expect(r.stderr).toBe('');expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual({dpapi:'FICTICIO_TEMP',nest:'DOBLE',sql:false,redRemota:false,inicios:2,cierres:2,identidades:2,canalReal:true});
  },85000);
});
