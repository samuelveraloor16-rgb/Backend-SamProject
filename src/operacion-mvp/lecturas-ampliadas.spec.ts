import { contarFilasTareas, consumoIaAgregado } from './aplicacion/lecturas-ampliadas';
import { CAPACIDADES_V3, consultarVersionDos, validarConsultaV2 } from './aplicacion/consultas-v2';
import { ConsultasMvpService } from './aplicacion/consultas-mvp.service';
import { ProteccionConsultasGlobal } from '../infraestructura/operacion-global/proteccion-consultas-global';
import * as claves from './infraestructura/claves-consultas';
import { OperacionMvpService } from './aplicacion/operacion-mvp.service';
import { ErrorOperacion } from './dominio/errores';
import { AsyncLocalStorage } from 'node:async_hooks';

/* eslint-disable @typescript-eslint/no-explicit-any */
describe('Lectura global ampliada opt-in v3',()=>{
  it('no ensancha entrada v2 y exige contexto padre en listados nuevos',()=>{
    expect(()=>validarConsultaV2('tareas',{version:'2',proyectoReferencia:'x'})).toThrow();
    for(const ruta of ['tareas','integrantes'] as const) expect(()=>validarConsultaV2(ruta,{version:'3'},true)).toThrow();
    for(const q of [{version:'3',limite:['1']},{version:'3',nivel:'TODAS'},{version:'3',estado:'ACTIVO'},
      {version:'3',password:'x'},{version:'3',proyectoReferencia:'x\n'}])
      expect(()=>validarConsultaV2('tareas',{proyectoReferencia:'x',...q},true)).toThrow();
  });
  it('cuenta filas físicas sin padre duplicado por joins ni confundir hojas',async()=>{
    const count=jest.fn().mockResolvedValueOnce(2).mockResolvedValueOnce(3);
    expect(await contarFilasTareas({tarea:{count}},{proyectoId:'p'})).toEqual({raices:2,subtareas:3,totalFisicas:5});
    expect(count.mock.calls.map(c=>c[0])).toEqual([{where:{proyectoId:'p',tareaPadreId:null}},{where:{proyectoId:'p',tareaPadreId:{not:null}}}]);
  });
  it('consumo solo SUM/COUNT de ledger, decimales exactos y sin costos ficticios',async()=>{
    const $queryRawUnsafe=jest.fn().mockResolvedValue([{registros:'3',finalizadas:'1',finalizadasSinUso:'0',sinconfirmar:'2',entrada:'9007199254740993',salida:'7',usuarioId:'NO_EXPONER'}]);
    const r=await consumoIaAgregado({$queryRawUnsafe},'2026-12-11T00:00:00Z');
    expect(r.tokensConfirmados.entrada).toBe('9007199254740993');
    expect(r.costo.disponibilidad).toBe('NO_DISPONIBLE');
    expect(JSON.stringify(r)).not.toContain('NO_EXPONER');
    expect($queryRawUnsafe.mock.calls[0][0]).toContain('sum("inputReal")');
    expect($queryRawUnsafe.mock.calls[0][0]).not.toMatch(/UPDATE|INSERT|DELETE|usuarioId|prompt/);
    await expect(consumoIaAgregado({$queryRawUnsafe:async()=>[{registros:'NaN'}]},'x')).rejects.toThrow();
    await expect(consumoIaAgregado({$queryRawUnsafe:async()=>{throw Error('ausente');}},'x')).rejects.toThrow();
  });
  it.each(['integrantes','tareas','sistema/consumo-ia'] as const)('capacidad exacta antes de leer %s; sin fallback workspace',async ruta=>{
    const prisma={};
    const conLectura=jest.fn().mockRejectedValue(new Error('403'));
    const s=new ConsultasMvpService({prisma} as any,{conLectura} as any);
    await expect(s.consultar({} as any,'JWT_NO_ES_SESION',ruta,{version:'3'})).rejects.toThrow('403');
    expect(conLectura.mock.calls[0][2]).toBe(CAPACIDADES_V3[ruta]);
    expect(prisma).toEqual({});
  });
  it.each(['integrantes','tareas','sistema/consumo-ia'] as const)('autoridad compartida bloquea token, sesión sin MFA, grant ausente/revocado y auditoría fallida: %s',async ruta=>{
    const a:any=Object.create(OperacionMvpService.prototype);
    const tx={sesionOperacionMvp:{findUnique:async()=>({referenciaTecnica:'tecnica'})}};
    a.prismaSvc={prisma:{$transaction:async(f:any)=>f(tx)}};a.unidad=new AsyncLocalStorage();
    a.reloj=async()=>new Date();a.cuota=jest.fn();a.auditar=jest.fn();
    const sesion={sesionId:'s',operador:{referencia:'op',capacidades:[CAPACIDADES_V3[ruta]]}};
    a.validarSesionCore=jest.fn().mockResolvedValue(sesion);
    const callback=jest.fn().mockResolvedValue({dato:'reservado'}),ctx={requestId:'qa'} as any,token=Buffer.alloc(32,9).toString('base64url');
    await expect(a.conLectura(ctx,'Bearer JWT',CAPACIDADES_V3[ruta],ruta,callback)).rejects.toMatchObject({statusCode:401});
    expect(callback).not.toHaveBeenCalled();
    // validarSesionCore es la frontera existente que exige factor/MFA vigente.
    a.validarSesionCore.mockRejectedValueOnce(ErrorOperacion.noAutenticado());
    await expect(a.conLectura(ctx,token,CAPACIDADES_V3[ruta],ruta,callback)).rejects.toMatchObject({statusCode:401});
    a.validarSesionCore.mockResolvedValueOnce({...sesion,operador:{referencia:'op',capacidades:[]}});
    await expect(a.conLectura(ctx,token,CAPACIDADES_V3[ruta],ruta,callback)).rejects.toMatchObject({statusCode:403});
    expect(callback).not.toHaveBeenCalled();
    a.validarSesionCore.mockResolvedValueOnce(sesion).mockResolvedValueOnce({...sesion,operador:{referencia:'op',capacidades:[]}});
    await expect(a.conLectura(ctx,token,CAPACIDADES_V3[ruta],ruta,callback)).rejects.toMatchObject({statusCode:403});
    a.auditar.mockRejectedValueOnce(Error('auditoria'));
    await expect(a.conLectura(ctx,token,CAPACIDADES_V3[ruta],ruta,callback)).rejects.toMatchObject({statusCode:503});
  });
  it('usuario v3 sin estado inventado, PII allowlist y v2 exacto conservado',async()=>{
    const crypto=new ProteccionConsultasGlobal({activa:'test',claves:[{id:'test',material:Buffer.alloc(32,3)}]});
    const spy=jest.spyOn(claves,'proteccionConsultasMvp').mockReturnValue(crypto);
    const fila={id:'u',nombre:'QA',email:'qa@example.invalid',creadoEn:new Date('2026-01-01Z'),_count:{membresias:2},passwordHash:'NUNCA',activo:true};
    const tx={$queryRawUnsafe:async()=>[{corte:new Date('2026-12-11Z')}],usuario:{findMany:async()=>[fila],count:async()=>1}};
    const db={prisma:{$transaction:async(f:any)=>f(tx)}} as any;
    try {
      const v3:any=await consultarVersionDos(db,'usuarios',{version:'3'},{operadorReferencia:'op',sesionReferencia:'s'},true);
      expect(v3.datos[0].estadoCuenta.disponibilidad).toBe('NO_DISPONIBLE');
      expect(Object.keys(v3.datos[0]).sort()).toEqual(['cantidadEspacios','correo','estadoCuenta','fechaRegistro','nombre','referencia']);
      const v2:any=await consultarVersionDos(db,'usuarios',{version:'2'},{operadorReferencia:'op',sesionReferencia:'s'});
      expect(v2.datos[0]).not.toHaveProperty('estadoCuenta');expect(v2.meta).not.toHaveProperty('total');
      expect(JSON.stringify(v3)).not.toMatch(/NUNCA|passwordHash|activo/);
    }finally{spy.mockRestore();}
  });
});
