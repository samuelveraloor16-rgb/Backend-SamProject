import { MotorUniversalLocal } from './motor-universal-local';
import { registrarFallbackUniversal } from '../ia/registro-fallback-universal';
import type { PrismaService } from '../prisma/prisma.service';
import type { FallbackUniversalPort } from '../../aplicacion/asistente/puertos-universal';
import { crearFallbackUniversalGroq } from '../../interfaces/http/asistente-17b2/fallback-universal-groq';
import type { ConfigGroqPreparada } from '../ia/config-groq';

describe('Selección local primero y fallback universal protegido',()=>{
  const identidad={verificarActual:async()=>({usuarioId:'u'})};
  const proyecto={proyectoId:'p1',espacioId:'e1',nombre:'Alfa'};
  test('una pregunta no catalogada de un proyecto usa el fallback; varios proyectos no egresan',async()=>{
    const db={} as PrismaService;const preparar=jest.fn(async()=>({ejecutar:async()=> 'remoto',verificar:async()=>undefined}));
    const retirar=registrarFallbackUniversal(db,{preparar} as FallbackUniversalPort);
    try{
      const motor=new MotorUniversalLocal(db);const una=await motor.preparar('u',identidad,{tipo:'PROYECTO',id:'p1'},[proyecto],'¿qué debería mirar primero?','UTC');
      expect(preparar).toHaveBeenCalledTimes(1);expect(await una[0]!.ejecutar()).toBe('remoto');
      const varias=await motor.preparar('u',identidad,{tipo:'INICIO'},[proyecto,{...proyecto,proyectoId:'p2'}],'¿qué debería mirar primero?','UTC');
      expect(preparar).toHaveBeenCalledTimes(1);expect('aclaracion' in varias[0]!&&varias[0]!.aclaracion).toContain('Precisa tareas');
    }finally{retirar();}
  });
  test('sin consentimiento devuelve orientación gratuita y no lee clave, tokeniza ni crea red',async()=>{
    const db={$queryRaw:jest.fn(async()=>[{vigente:false}])} as unknown as PrismaService;
    const leerClave=jest.fn(()=>{throw Error('NO_LEER');}),medir=jest.fn(async()=>{throw Error('NO_MEDIR');});
    const fallback=crearFallbackUniversalGroq({prisma:db,config:{} as ConfigGroqPreparada,leerClave,medirEntradaExacta:medir,
      exigirEgresoPrivado:()=>undefined,fallbackAutomatico:()=>true});
    const r=await fallback.preparar('u',identidad,{tipo:'PROYECTO',id:'p1'},proyecto,'interpreta esto','UTC');
    expect(r?.aclaracion).toContain('consentimiento explícito');expect(leerClave).not.toHaveBeenCalled();expect(medir).not.toHaveBeenCalled();
  });
});
