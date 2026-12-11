import { Client } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { randomBytes } from 'node:crypto';
import { consultarVersionDos } from './aplicacion/consultas-v2';
import { ProteccionConsultasGlobal } from '../infraestructura/operacion-global/proteccion-consultas-global';
import * as claves from './infraestructura/claves-consultas';

/* eslint-disable @typescript-eslint/no-explicit-any */
const integration=process.env.GLOBAL_V3_QA_URL?describe:describe.skip;
integration('Global v3 PostgreSQL aislado sintético',()=>{
  let owner:Client,db:any,spy:jest.SpyInstance;
  let esquemaCreado=false;
  const schema='global_v3_qa_'+randomBytes(8).toString('hex');
  const crypto=new ProteccionConsultasGlobal({activa:'test',claves:[{id:'test',material:Buffer.alloc(32,4)}]});
  const vinculo={operadorReferencia:'qa',sesionReferencia:'qa-sesion'};
  const leer=(ruta:any,q:any={})=>consultarVersionDos({prisma:db} as any,ruta,{version:'3',...q},vinculo,true);
  beforeAll(async()=>{
    const url=new URL(process.env.GLOBAL_V3_QA_URL!);
    if(url.hostname!=='127.0.0.1'||url.port!=='55433'||!process.env.GLOBAL_V3_QA_SYSTEM_ID) throw Error('QA_DESTINO_NO_AUTORIZADO');
    owner=new Client({connectionString:url.toString()});await owner.connect();
    const id=(await owner.query('SELECT system_identifier::text id FROM pg_control_system()')).rows[0].id;
    if(id!==process.env.GLOBAL_V3_QA_SYSTEM_ID) throw Error('QA_CLUSTER_NO_AUTORIZADO');
    await owner.query(`CREATE SCHEMA "${schema}"`);esquemaCreado=true;
    await owner.query(`SET search_path TO "${schema}";
      CREATE TYPE "EstadoTarea" AS ENUM ('PENDIENTE','EN_CURSO','HECHA');
      CREATE TABLE usuarios(id text PRIMARY KEY,nombre text,email text,"creadoEn" timestamp);
      CREATE TABLE espacios_de_trabajo(id text PRIMARY KEY,nombre text,"esPersonal" boolean,"creadoEn" timestamp);
      CREATE TABLE membresias(id text PRIMARY KEY,"usuarioId" text,"espacioId" text);
      CREATE TABLE proyectos(id text PRIMARY KEY,nombre text,"creadoEn" timestamp,"espacioId" text,archivado boolean,"esBandejaDeEntrada" boolean,"eliminadoEn" timestamp,"fechaInicio" timestamp,"fechaFin" timestamp);
      CREATE TABLE tareas(id text PRIMARY KEY,titulo text,"creadoEn" timestamp,"proyectoId" text,"tareaPadreId" text,estado "EstadoTarea","fechaLimite" timestamp);
      CREATE TABLE asistente_reservas_local(estado text,"inputReal" bigint,"outputReal" bigint,"creadaEn" timestamptz);
      INSERT INTO usuarios VALUES ('u1','QA Uno','uno@example.invalid','2026-01-01'),('u2','QA Dos','dos@example.invalid','2026-01-02');
      INSERT INTO espacios_de_trabajo VALUES ('e1','Personal compartido',true,'2026-01-01'),('e2','Equipo',false,'2026-01-02');
      INSERT INTO membresias VALUES ('m1','u1','e1'),('m2','u2','e1'),('m3','u1','e2'),('m4','u2','e2');
      INSERT INTO proyectos VALUES ('p1','Activo','2026-01-01','e2',false,false,null,'2026-01-01','2026-12-31'),('p2','Archivo','2026-01-02','e2',true,false,null,null,null),('p3','Bandeja','2026-01-03','e1',false,true,null,null,null),('p4','Eliminado','2026-01-04','e2',false,false,'2026-02-01',null,null);
      INSERT INTO tareas VALUES ('t1','Padre','2026-01-01','p1',null,'PENDIENTE',null),('t2','Hija hecha','2026-01-02','p1','t1','HECHA',null),('t3','Hija pendiente','2026-01-03','p1','t1','PENDIENTE','2026-01-01'),('t4','Raiz','2026-01-04','p1',null,'EN_CURSO',null),('t5','Bandeja','2026-01-05','p3',null,'PENDIENTE',null),('t6','Oculta','2026-01-06','p4',null,'HECHA',null);
      INSERT INTO asistente_reservas_local VALUES ('FINALIZADA',10,5,'2026-01-01'),('INCIERTA',null,null,'2026-01-02');`);
    // Cliente aislado generado; ninguna dependencia de PrismaService/JWT/IA móvil.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const {PrismaClient}=require('../../prisma/generated/operacion-mvp');
    db=new PrismaClient({adapter:new PrismaPg({connectionString:url.toString(),options:'-c search_path='+schema},{schema}),log:[]});
    await db.$connect();spy=jest.spyOn(claves,'proteccionConsultasMvp').mockReturnValue(crypto);
  },20000);
  afterAll(async()=>{
    spy?.mockRestore();await db?.$disconnect();
    if(owner){if(esquemaCreado)await owner.query(`DROP SCHEMA "${schema}" CASCADE`);await owner.end();}
  });
  it('stock único real, hojas canónicas, físico separado y Bandeja fuera de ordinarios',async()=>{
    const r:any=await leer('resumen');
    expect(r.totales).toEqual({usuarios:2,espacios:2,proyectos:2,bandejas:1,tareasContables:4});
    expect(r.filasTareas).toEqual({raices:3,subtareas:2,totalFisicas:5});
    expect(r.distribuciones.proyectos).toEqual({activos:1,archivados:1});
    expect(r.distribuciones.tareas).toEqual({pendientes:2,enCurso:1,hechas:1,vencidas:1});
    const ref=await crypto.referencia('PROYECTO','p1');const p:any=await leer('proyectos',{referencia:ref});
    expect(p.datos[0].cantidadTareas).toBe(3);expect(p.datos[0].progreso).toBe(33.3);
    expect(p.datos[0].filasTareas).toEqual({raices:2,subtareas:2,totalFisicas:4});
    expect(p.datos[0].fechaFin).toBe('2026-12-31T00:00:00.000Z');
  });
  it('jerarquía real compartida, totales por filtro y sin propiedad inferida',async()=>{
    const usuarioReferencia=await crypto.referencia('USUARIO','u1');
    const e:any=await leer('espacios',{usuarioReferencia,limite:'1'});
    expect(e.meta.total).toBe(2);expect(e.datos[0].tipo).toBe('PERSONAL');
    expect(e.datos[0].propiedad.disponibilidad).toBe('NO_DISPONIBLE');
    const p:any=await leer('espacios',{usuarioReferencia,limite:'1',cursor:e.meta.siguienteCursor});expect(p.meta.total).toBe(2);
    await expect(leer('espacios',{usuarioReferencia:await crypto.referencia('USUARIO','u2'),limite:'1',cursor:e.meta.siguienteCursor})).rejects.toThrow();
    await expect(leer('espacios',{usuarioReferencia:await crypto.referencia('ESPACIO','e1')})).rejects.toThrow();
    const m:any=await leer('integrantes',{espacioReferencia:await crypto.referencia('ESPACIO','e1')});
    expect(m.meta.total).toBe(2);expect(m.datos.map((x:any)=>x.nombre).sort()).toEqual(['QA Dos','QA Uno']);
  });
  it('tareas paginadas/ref opacas, subtareas contextualizadas, eliminados ocultos y v2 intacto',async()=>{
    const proyectoReferencia=await crypto.referencia('PROYECTO','p1');
    const t:any=await leer('tareas',{proyectoReferencia,nivel:'RAIZ',limite:'1'});
    expect(t.meta.total).toBe(2);expect(t.datos[0].cantidadSubtareas).toBe(2);
    const hijas:any=await leer('tareas',{proyectoReferencia,tareaPadreReferencia:t.datos[0].referencia});expect(hijas.meta.total).toBe(2);
    const incompatible:any=await leer('tareas',{proyectoReferencia:await crypto.referencia('PROYECTO','p2'),referencia:t.datos[0].referencia});expect(incompatible.meta.total).toBe(0);
    const eliminado:any=await leer('tareas',{proyectoReferencia:await crypto.referencia('PROYECTO','p4')});expect(eliminado.datos).toEqual([]);
    const v2:any=await consultarVersionDos({prisma:db} as any,'proyectos',{version:'2',referencia:proyectoReferencia},vinculo);
    expect(Object.keys(v2.datos[0]).sort()).toEqual(['cantidadTareas','esBandejaDeEntrada','espacio','estado','nombre','progreso','referencia','tareas']);
    await expect(consultarVersionDos({prisma:db} as any,'proyectos',{version:'2',cursor:t.meta.siguienteCursor},vinculo)).rejects.toThrow();
  });
  it('consumo persistido y ledger vacío/ausente no se sustituyen por demostración',async()=>{
    const r:any=await leer('sistema/consumo-ia');expect(r.registros).toBe('2');expect(r.finalizadas).toBe('1');expect(r.sinConfirmar).toBe('1');
    expect(r.tokensConfirmados).toEqual({entrada:'10',salida:'5'});expect(r.costo.disponibilidad).toBe('NO_DISPONIBLE');
    await owner.query(`DROP TABLE "${schema}".asistente_reservas_local`);
    await expect(leer('sistema/consumo-ia')).rejects.toThrow();
  });
});
