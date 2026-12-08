import { consultarVersionDos, validarConsultaV2 } from './aplicacion/consultas-v2';
import * as claves from './infraestructura/claves-consultas';
import type { PersistenciaOperacion } from './dominio/persistencia-operacion.port';
import { resumenContableGlobal } from '../aplicacion/metricas/metricas.service';
import { calcularProgreso } from '../dominio/metricas/progreso';
import { ProteccionConsultasGlobal } from '../infraestructura/operacion-global/proteccion-consultas-global';

describe('Ampliación v2: entrada cerrada y fuente canónica', () => {
  it('normaliza búsquedas, no acepta comodines como selección de permisos', () => {
    expect(validarConsultaV2('usuarios',{version:'2',nombre:'  Ana ',correo:' A@EXAMPLE.COM ',limite:'100'}))
      .toEqual({filtros:{nombre:'ana',correo:'a@example.com'},limite:100,cursor:undefined});
  });
  it.each([
    {version:'1'}, {version:['2']}, {version:'2',nombre:['a','b']}, {version:'2',nombre:' '},
    {version:'2',limite:'0'}, {version:'2',limite:'01'}, {version:'2',limite:'101'},
    {version:'2',limite:20}, {version:'2',password:'x'}, {version:'2',correo:'a\n'},
    {version:'2',cursor:''},
  ])('rechaza entrada inválida sin eco', entrada => {
    expect(()=>validarConsultaV2('usuarios',entrada)).toThrow();
  });
  it('filtros por ruta y enums exactos; resumen/salud no son directorios',()=>{
    expect(()=>validarConsultaV2('espacios',{version:'2',tipo:'personal'})).toThrow();
    expect(()=>validarConsultaV2('proyectos',{version:'2',estado:'VENCIDO'})).toThrow();
    expect(()=>validarConsultaV2('resumen',{version:'2',limite:'20'})).toThrow();
    expect(()=>validarConsultaV2('sistema/estado',{version:'2',nombre:'x'})).toThrow();
    expect(()=>validarConsultaV2('usuarios',{version:'2',tipo:'PERSONAL'})).toThrow();
  });
  it('usuarioReferencia es filtro estructural exclusivo de espacios, no acepta arrays ni vacíos',()=>{
    expect(validarConsultaV2('espacios',{version:'2',usuarioReferencia:'ref',tipo:'EQUIPO'}).filtros)
      .toEqual({tipo:'EQUIPO',usuarioReferencia:'ref'});
    for (const usuarioReferencia of ['', ['ref'], {}, 'x'.repeat(1025), 'ref\n'])
      expect(()=>validarConsultaV2('espacios',{version:'2',usuarioReferencia})).toThrow();
    for (const ruta of ['usuarios','proyectos','resumen','sistema/estado'] as const)
      expect(()=>validarConsultaV2(ruta,{version:'2',usuarioReferencia:'ref'})).toThrow();
  });
  it('consulta membresía en BD con AND y cursor ligado a usuario, sin barrer usuarios ni cambiar proyección',async()=>{
    const crypto = new ProteccionConsultasGlobal({activa:'test',claves:[{id:'test',material:Buffer.alloc(32,5)}]});
    const spy=jest.spyOn(claves,'proteccionConsultasMvp').mockReturnValue(crypto);
    const creadoEn=new Date('2026-01-01T00:00:00Z');
    const filas=['e1','e2'].map(id=>({id,nombre:'Espacio',esPersonal:false,creadoEn,_count:{membresias:2},proyectos:[]}));
    const findMany=jest.fn().mockResolvedValue(filas);
    const tx={$queryRawUnsafe:jest.fn().mockResolvedValue([{corte:new Date('2026-12-07T12:00:00Z')}]),espacioDeTrabajo:{findMany}};
    const db={prisma:{$transaction:async (leer:(t:typeof tx)=>unknown)=>leer(tx)}} as unknown as PersistenciaOperacion;
    const vinculo={operadorReferencia:'operador',sesionReferencia:'sesion'};
    try {
      const usuarioReferencia=await crypto.referencia('USUARIO','u1');
      const referencia=await crypto.referencia('ESPACIO','e1');
      const query={version:'2',usuarioReferencia,referencia,tipo:'EQUIPO',nombre:' Espacio ',limite:'1'};
      const pagina=await consultarVersionDos(db,'espacios',query,vinculo);
      expect(findMany.mock.calls[0]![0]).toMatchObject({where:{id:'e1',membresias:{some:{usuarioId:'u1'}},esPersonal:false,nombre:{contains:'espacio'}},take:2});
      expect(Object.keys(pagina.datos![0]!).sort()).toEqual(['bandejas','fechaCreacion','miembros','nombre','proyectos','referencia','tipo']);
      const cursor=pagina.meta!.siguienteCursor!;
      await consultarVersionDos(db,'espacios',{...query,cursor},vinculo);
      expect(findMany.mock.calls[1]![0].where.OR).toHaveLength(2);
      for(const cambio of [{usuarioReferencia:await crypto.referencia('USUARIO','u2')},{usuarioReferencia:undefined},{limite:'2'}])
        await expect(consultarVersionDos(db,'espacios',{...query,...cambio,cursor},vinculo)).rejects.toThrow();
      for(const ref of ['ilegible',referencia])
        await expect(consultarVersionDos(db,'espacios',{version:'2',usuarioReferencia:ref},vinculo)).rejects.toThrow();
      expect(findMany).toHaveBeenCalledTimes(2);
    } finally {spy.mockRestore();}
  });
  it('principal global explícito usa fórmula/corte de panel y asistente, sin nueva regla de vencidas',()=>{
    const corte = new Date('2026-12-07T12:00:00Z');
    const hojas = [{estado:'HECHA' as const,fechaLimite:null},{estado:'PENDIENTE' as const,fechaLimite:new Date('2026-12-01T00:00:00Z')},
      {estado:'EN_CURSO' as const,fechaLimite:new Date('2026-12-07T12:00:00Z')}];
    const principal = {tipo:'OPERADOR_GLOBAL' as const,operadorReferencia:'tecnico',capacidad:'plataforma:proyectos:leer-metricas-v2' as const};
    expect(resumenContableGlobal(principal,hojas,corte)).toEqual(calcularProgreso(hojas,corte));
    expect(resumenContableGlobal(principal,[],corte).progreso).toBe(0);
    expect(()=>resumenContableGlobal({...principal,operadorReferencia:''},hojas,corte)).toThrow();
  });
  it('AEAD v2 autenticado separado de v1, no admite manipulación',async()=>{
    const crypto = new ProteccionConsultasGlobal({activa:'test',claves:[{id:'test',material:Buffer.alloc(32,5)}]});
    const cursor=crypto.sellarVersionDos({version:2,vinculado:'sesion-ruta-cap-filtros',corte:1});
    expect(crypto.abrirVersionDos(cursor)).toEqual({version:2,vinculado:'sesion-ruta-cap-filtros',corte:1});
    expect(await crypto.abrir(cursor)).toBeNull();
    expect(crypto.abrirVersionDos(cursor+'x')).toBeNull();
  });
});
