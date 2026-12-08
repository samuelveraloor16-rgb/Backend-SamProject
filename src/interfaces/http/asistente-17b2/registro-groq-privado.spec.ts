import { prepararRegistroGroqPrivado } from './registro-groq-privado';
import { VERSION_AVISO_GROQ } from './aviso-groq';
describe('Registro Groq futuro, separación registro/egreso y auth B1',()=>{
  const config=()=>({SAM_GROQ_REGISTRO_APROBADO:'true',SAM_GROQ_DATOS_REALES_APROBADOS:'true',SAM_GROQ_MEDICION_CONSERVADORA_APROBADA:'true',
    SAM_GROQ_PREFLIGHT_APROBADO:'true',SAM_GROQ_AVISO_VERSION:VERSION_AVISO_GROQ,
    AI_PROVIDER:'groq',AI_BASE_URL:'https://api.groq.com/openai/v1',AI_MODEL:'openai/gpt-oss-20b',AI_API_KEY:undefined,
    AI_FREE_ACCOUNT_APPROVED:'true',AI_PRIVACY_APPROVED:'true',AI_NOTICE_ACCEPTED:'true',AI_RATE_LIMITS_APPROVED:'true',
    AI_GROQ_RPM:'30',AI_GROQ_RPD:'1000',AI_GROQ_TPM:'8000',AI_GROQ_TPD:'200000',AI_GROQ_MAX_CONCURRENCY:'1'});
  test.each([{}, {SAM_GROQ_REGISTRO_APROBADO:'false'}, {SAM_GROQ_REGISTRO_APROBADO:'1'}])('OFF no construye ni necesita key/tokenizer/DB',env=>{
    const m=prepararRegistroGroqPrivado(env);expect(m.controllers).toBeUndefined();expect(m.providers).toBeUndefined();
  });
  test('prerrequisitos/versión/rates no acreditados no preparan',()=>{
    expect(()=>prepararRegistroGroqPrivado({SAM_GROQ_REGISTRO_APROBADO:'true'})).toThrow();
    expect(()=>prepararRegistroGroqPrivado({...config(),SAM_GROQ_AVISO_VERSION:'vieja'})).toThrow();
    expect(()=>prepararRegistroGroqPrivado({...config(),AI_GROQ_MAX_CONCURRENCY:'2'})).toThrow();
  });
  test('grafo privado reutiliza guardas/controladores, egreso no se abre por registrar',async()=>{
    const m=prepararRegistroGroqPrivado(config());expect(m.controllers?.map(c=>c.name)).toEqual(['AsistenteGroqController','ConsumoLocalController']);
    const provider=m.providers?.find(x=>typeof x==='object' && 'provide' in x && typeof x.provide==='symbol' && x.provide.description==='GROQ_INTERNO') as {
      useFactory(...args:unknown[]):Promise<unknown>;
    };
    // No DB/clave reales: el mismo guard rechaza antes de construir frontera.
    await expect(provider.useFactory({$queryRawUnsafe:async()=>[]},{},{},{})).rejects.toThrow();
  });
});
