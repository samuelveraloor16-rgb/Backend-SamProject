import { Prisma } from '@prisma/client';
import { PrismaPresupuestoLocal } from '../../../infraestructura/repositorios/prisma-presupuesto-local';
import type { BaseCuota17C, TransaccionCuota17C } from '../../../infraestructura/repositorios/prisma-cuota-asistente-17c';
import { bloquearConsentimientoVigente } from './consentimiento-groq';
import { VERSION_AVISO_GROQ } from './aviso-groq';

describe('fencing de consentimiento y presupuesto, transacciones dobles aisladas',()=>{
  let version:string|undefined; let escrituras:string[]; let orden:string[];
  const tx:TransaccionCuota17C={
    $executeRaw:async(s:Prisma.Sql)=>{escrituras.push(s.text);return 1;},
    $queryRaw:async<T>(s:Prisma.Sql)=>{
      if(s.text.includes('FROM consentimiento_groq')) {orden.push('consentimiento'); return (version?[{version}]:[]) as T;}
      if(s.text.includes('FROM "asistente_reservas_local"')) return [{vigente:true}] as T;
      throw Error('SQL inesperado');
    },
  };
  const db:BaseCuota17C={$transaction:async fn=>fn(tx)};
  const limites={consultasDia:10,tokensUsuarioDia:20000,tokensGlobalDia:150000,inputPorLlamada:2150,outputPorLlamada:500};
  const config={cuentaGroq:{rpm:30,rpd:1000,tpm:8000,tpd:200000,maxConcurrency:1},maxRoundtrips:3,deadlineMs:15000,verificarConsentimiento:bloquearConsentimientoVigente};
  beforeEach(()=>{version=undefined;escrituras=[];orden=[];});
  test.each([undefined,'version-anterior'])('sin versión vigente (%s) detiene antes de mutaciones de cuota',async v=>{
    version=v; await expect(new PrismaPresupuestoLocal(db,limites,config).reservar('fixture')).rejects.toThrow();
    expect(escrituras.every(s=>/^(SET|LOCK)/.test(s.trim()))).toBe(true);
  });
  test('revalida bajo transacción antes de CADA envío, revocar impide segundo transporte',async()=>{
    version=VERSION_AVISO_GROQ;const cuota=new PrismaPresupuestoLocal(db,limites,config);
    Object.assign(cuota,{id:'00000000-0000-0000-0000-000000000001',usuario:'fixture',deadline:performance.now()+10000});
    const enviar=jest.fn(async()=>{orden.push('transporte');return 'ok';});
    await expect(cuota.enviarConReserva(enviar)).resolves.toBe('ok');
    expect(orden).toEqual(['consentimiento','transporte']);
    version=undefined;await expect(cuota.enviarConReserva(enviar)).rejects.toThrow();
    expect(enviar).toHaveBeenCalledTimes(1);expect(orden).toEqual(['consentimiento','transporte','consentimiento']);
  });
  test('fallo lectura SQL es cerrado y no inicia transporte',async()=>{
    const cuota=new PrismaPresupuestoLocal(db,limites,{...config,verificarConsentimiento:async()=>{throw Error('SQL');}});
    Object.assign(cuota,{id:'00000000-0000-0000-0000-000000000001',usuario:'fixture',deadline:performance.now()+10000});
    const enviar=jest.fn(async()=>undefined);await expect(cuota.enviarConReserva(enviar)).rejects.toThrow();expect(enviar).not.toHaveBeenCalled();
  });
});
