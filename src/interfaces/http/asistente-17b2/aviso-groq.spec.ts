import { validarConsultaGroq, VERSION_AVISO_GROQ } from './aviso-groq';
import { validarConsulta17B2 } from './consulta-17b2.dto';
import { FronteraAsistente17B2 } from './frontera-17b2';
import type { Request,Response } from 'express';
describe('Aceptación Groq individual por petición, contrato B1 intacto',()=>{
  test('optin explícito vigente; body histórico no se acepta en Groq',()=>{
    expect(validarConsultaGroq({pregunta:'Resumen',aceptacion:{version:VERSION_AVISO_GROQ,acepto:true}})).toEqual({pregunta:'Resumen'});
    expect(()=>validarConsultaGroq({pregunta:'Resumen'})).toThrow();
    expect(()=>validarConsulta17B2({pregunta:'Resumen',aceptacion:{version:VERSION_AVISO_GROQ,acepto:true}})).toThrow();
  });
  test.each([false,undefined,'true',0])('negativa/revocación/ausencia no reserva ni egreso: %p',acepto=>{
    expect(()=>validarConsultaGroq({pregunta:'Resumen',aceptacion:{version:VERSION_AVISO_GROQ,acepto}})).toThrow();
  });
  test('versión vieja y campos arbitrarios no prueba de aceptación',()=>{
    expect(()=>validarConsultaGroq({pregunta:'Resumen',aceptacion:{version:'vieja',acepto:true}})).toThrow();
    expect(()=>validarConsultaGroq({pregunta:'Resumen',aceptacion:{version:VERSION_AVISO_GROQ,acepto:true,usuarioId:'otro'}})).toThrow();
    const getter=jest.fn(()=>true);const a={version:VERSION_AVISO_GROQ};Object.defineProperty(a,'acepto',{get:getter,enumerable:true});
    expect(()=>validarConsultaGroq({pregunta:'Resumen',aceptacion:a})).toThrow();expect(getter).not.toHaveBeenCalled();
  });
  test('aceptación inválida rechaza frontera antes de reservar/ejecutar',async()=>{
    const reservar=jest.fn();const crear=jest.fn();const identidad=jest.fn();
    const f=new FronteraAsistente17B2({cuota:{reservar},crear,identidad,acceso:{leerActual:jest.fn()},validarConsulta:validarConsultaGroq});
    const req={headers:{'content-type':'application/json'},query:{}} as Request;
    await expect(f.consultar(req,{setHeader:jest.fn()} as unknown as Response,'proyecto-fixture',{pregunta:'Resumen'})).rejects.toThrow();
    expect(reservar).not.toHaveBeenCalled();expect(crear).not.toHaveBeenCalled();expect(identidad).not.toHaveBeenCalled();
  });
});
