import { crearTelemetriaGroq } from './telemetria-groq';
import { appendFileSync, existsSync } from 'node:fs';
import { validarConsultaGroqPersistente, VERSION_AVISO_GROQ } from './aviso-groq';
jest.mock('node:fs',()=>({appendFileSync:jest.fn(),existsSync:jest.fn(()=>false),lstatSync:jest.fn()}));
describe('telemetría y compatibilidad sin aceptación implícita',()=>{
  beforeEach(()=>jest.clearAllMocks());
  test('solo identificador opaco, fecha y etapas cerradas; sin entradas de cliente',()=>{
    const evento=crearTelemetriaGroq();evento('INICIO');evento('HTTP_401');
    const llamadas=jest.mocked(appendFileSync).mock.calls;
    expect(llamadas).toHaveLength(2);
    const a=JSON.parse(String(llamadas[0]![1]));const b=JSON.parse(String(llamadas[1]![1]));
    expect(Object.keys(a).sort()).toEqual(['etapa','fecha','id','v']);expect(a.id).toBe(b.id);
    expect(a.etapa).toBe('INICIO');expect(b.etapa).toBe('HTTP_401');expect(existsSync).toHaveBeenCalledTimes(2);
  });
  test('fallo del archivo no rompe solicitud',()=>{jest.mocked(appendFileSync).mockImplementationOnce(()=>{throw Error('fallo privado');});expect(()=>crearTelemetriaGroq()('INICIO')).not.toThrow();});
  test('allowlist también opera en runtime: nunca registra etapa inyectada',()=>{
    const enviar=crearTelemetriaGroq();enviar('pregunta o identidad privada' as never);
    expect(appendFileSync).not.toHaveBeenCalled();
  });
  test('ambos bodies aceptan sintaxis; ninguno acredita estado persistente',()=>{
    expect(validarConsultaGroqPersistente({pregunta:'fixture'})).toEqual({pregunta:'fixture'});
    expect(validarConsultaGroqPersistente({pregunta:'fixture',aceptacion:{version:VERSION_AVISO_GROQ,acepto:true}})).toEqual({pregunta:'fixture'});
    expect(()=>validarConsultaGroqPersistente({pregunta:'fixture',aceptacion:{version:'vieja',acepto:true}})).toThrow();
  });
});
