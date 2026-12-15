import { consultaMiDia } from '../mi-dia/mi-dia.sql';
import { validarMiDia } from '../../aplicacion/mi-dia/mi-dia.service';
import { validarZonaUsuario } from './prisma-consulta-durable';
import { PrismaConsultaDurable } from './prisma-consulta-durable';
import { PrismaPresupuestoLocal } from './prisma-presupuesto-local';
import type { BaseCuota17C } from './prisma-cuota-asistente-17c';

describe('frontera del contexto personal y preferencia horaria',()=>{
  test('Mi día experimental conserva reglas originales; filtros de asistente solo proceden de servidor',()=>{
    const q=validarMiDia({zona:'UTC',grupo:'HOY'}),original=consultaMiDia('actor-sintetico',q);
    expect(original.sql).toContain('t."responsableId" = ?');expect(original.sql).toContain("t.estado <> 'HECHA'");
    expect(original.sql).toContain('NOT p.archivado');expect(original.sql).not.toContain('e."asistenteActivo"=true');
    const asistente=consultaMiDia('actor-sintetico',{...q,soloAsistente:true,proyectos:['p1','p2']});
    expect(asistente.sql).toContain('e."asistenteActivo"=true');expect(asistente.sql).toContain('p.id IN (?,?)');
    expect(asistente.values).toEqual(expect.arrayContaining(['actor-sintetico','p1','p2']));
    expect(consultaMiDia('actor-sintetico',{...q,soloAsistente:true,proyectos:[]}).sql).toContain('AND false');
    for(const extra of [{soloAsistente:true},{proyectos:['ajeno']},{usuarioId:'ajeno'}])expect(()=>validarMiDia({zona:'UTC',grupo:'HOY',...extra})).toThrow();
  });
  test('zona IANA se canonicaliza; no offsets libres, vacíos ni inyección',()=>{
    expect(validarZonaUsuario('US/Eastern')).toBe('America/New_York');expect(validarZonaUsuario('UTC')).toBe('UTC');
    for(const z of [null,'','UTC+03','+05:00','No/Existe',"UTC';DROP TABLE usuarios;--"] )expect(()=>validarZonaUsuario(z)).toThrow();
  });
  test('un límite remoto más estricto usa contador común reservado y Retry-After de su ventana, no reloj UTC de tokens',async()=>{
    const leer=jest.spyOn(PrismaConsultaDurable.prototype,'consumo').mockResolvedValue({limite:10,consumidas:6,saldo:4,zona:'America/New_York',inicio:'2026-12-15T05:00:00Z',refillEn:'2026-12-16T05:00:00Z',retryAfterSegundos:1234});
    const tx=jest.fn();const repo=new PrismaPresupuestoLocal({$transaction:tx} as unknown as BaseCuota17C,
      {consultasDia:5,tokensUsuarioDia:20000,tokensGlobalDia:150000,inputPorLlamada:1,outputPorLlamada:1},undefined,'CUOTA_EXTERNA');
    try{await expect(repo.reservar('actor')).rejects.toMatchObject({tipo:'CUOTA_AGOTADA_17C',retryAfterSegundos:1234});expect(tx).not.toHaveBeenCalled();}
    finally{leer.mockRestore();}
  });
});
