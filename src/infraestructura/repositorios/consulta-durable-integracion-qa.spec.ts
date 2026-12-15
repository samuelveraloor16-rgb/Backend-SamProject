import { randomUUID, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Client } from 'pg';
import { Prisma } from '@prisma/client';
import type { BaseCuota17C, TransaccionCuota17C } from './prisma-cuota-asistente-17c';
import { PrismaConsultaDurable, ConflictoConsulta, ConsultaDurableIndisponible } from './prisma-consulta-durable';
import { ejecutarConsultaDurable } from '../../aplicacion/asistente/ejecutar-consulta-durable';
import { CuotaAgotada17C } from '../../dominio/puertos/cuota-asistente-17c.port';
import type { PrismaService } from '../prisma/prisma.service';
import type { Request,Response } from 'express';
import { JwtService } from '@nestjs/jwt';
import * as credencial from '../../interfaces/http/asistente-17b2/jwt-17b2.guard';
import * as compositor from './componer-asistente-17a';
import { JwtIdentidadAsistente } from '../seguridad/jwt-identidad-asistente';
import { PrismaAccesoResumenProyecto } from './prisma-acceso-resumen-proyecto';
import { PrismaPresupuestoLocal } from './prisma-presupuesto-local';
import { componerFrontera17B2 } from '../../interfaces/http/asistente-17b2/frontera-17b2';
import { componerFronteraLocal } from '../../interfaces/http/asistente-17b2/componer-frontera-local';
import { componerFronteraGroq } from '../../interfaces/http/asistente-17b2/componer-frontera-groq';
import { GROQ_BASE_URL,GROQ_MODEL,leerConfigGroq } from '../ia/config-groq';
import { VERSION_AVISO_GROQ } from '../../interfaces/http/asistente-17b2/aviso-groq';
import { AsistenteUniversalService } from '../../aplicacion/asistente/asistente-universal.service';
import { PrismaAutoridadUniversal } from './prisma-autoridad-universal';

const suite=process.env.SAM_CUOTA_QA==='1'?describe:describe.skip;
suite('durable y ventanas — solo PostgreSQL QA existente55434',()=>{
  async function conectar(){
    const rutaQA=process.env.SAM_CUOTA_QA_DATA?.replace(/\\/g,'/').toLowerCase();
    if(process.env.SAM_CUOTA_QA_PORT!=='55434'||!/^\d+$/.test(process.env.SAM_CUOTA_QA_SYSID??'')||!process.env.SAM_CUOTA_QA_PASSWORD||
      !rutaQA?.endsWith('/qa-cuota-20261215/data'))throw Error('QA_CONFIG_INVALIDA');
    const c=new Client({host:'127.0.0.1',port:55434,user:'sam_cuota_qa',database:'postgres',password:process.env.SAM_CUOTA_QA_PASSWORD,connectionTimeoutMillis:2000});await c.connect();
    try{const r=await c.query(`SELECT current_user usuario,current_database() base,inet_server_port() puerto,current_setting('data_directory') ruta,
      (SELECT system_identifier::text FROM pg_control_system()) sysid`);const x=r.rows[0];
      if(r.rows.length!==1||x.usuario!=='sam_cuota_qa'||x.base!=='postgres'||x.puerto!==55434||x.sysid!==process.env.SAM_CUOTA_QA_SYSID||
        String(x.ruta).replace(/\\/g,'/').toLowerCase()!==rutaQA)throw Error('QA_IDENTIDAD_RECHAZADA');return c;
    }catch(e){await c.end();throw e;}
  }
  const base=(instante?:()=>Date,perderConfirmacion?:()=>boolean):BaseCuota17C=>({$transaction:async fn=>{
    const c=await conectar();let confirmando=false;
    try{await c.query('BEGIN');const tx:TransaccionCuota17C={
      $executeRaw:async q=>(await c.query(q.text,q.values)).rowCount??0,
      $queryRaw:async<T>(q:Prisma.Sql)=>{
        if(q.text.includes("SET estado='CONFIRMADA'"))confirmando=true;
        if(instante&&q.text==='SELECT clock_timestamp() AS ahora')return(await c.query('SELECT $1::timestamptz AS ahora',[instante()])).rows as T;
        return(await c.query(q.text,q.values)).rows as T;
      }};
      try{const r=await fn(tx);await c.query('COMMIT');if(confirmando&&perderConfirmacion?.())throw Error('QA_ACK_COMMIT_PERDIDO');return r;}
      catch(e){await c.query('ROLLBACK');throw e;}
    }finally{await c.end();}
  }});
  const hash=(s='payload')=>createHash('sha256').update(s).digest('hex');
  async function usuario(){const u=`durable-${randomUUID()}`,c=await conectar();try{await c.query('INSERT INTO usuarios(id) VALUES($1)',[u]);return u;}finally{await c.end();}}
  beforeAll(async()=>{const c=await conectar();try{
    const r=await c.query("SELECT to_regclass('public.asistente_ventanas') tabla");
    if(!r.rows[0].tabla)await c.query(readFileSync(resolve('prisma/migrations/20261215120000_asistente_universal_durable/migration.sql'),'utf8'));
  }finally{await c.end();}});
  test('dos instancias 32 admisiones simultáneas: diez reservas, sin mutex ni crédito por duplicado',async()=>{
    const u=await usuario(),a=new PrismaConsultaDurable(base()),b=new PrismaConsultaDurable(base());
    const claves=Array.from({length:32},()=>randomUUID());
    const r=await Promise.allSettled(claves.map((k,i)=>(i%2?a:b).iniciar(u,k,hash(),{})));
    expect(r.filter(x=>x.status==='fulfilled')).toHaveLength(10);
    expect(r.filter(x=>x.status==='rejected'&&x.reason instanceof CuotaAgotada17C)).toHaveLength(22);
    const n=r.findIndex(x=>x.status==='fulfilled');expect((await b.iniciar(u,claves[n]!,hash(),{})).estado).toBe('RESERVADA');
    expect((await b.consumo(u)).consumidas).toBe(10);
  },30000);
  test('commit confirmó resultado pero perdió ACK: reinicio recupera mismo resultado con una sola cuota',async()=>{
    const u=await usuario(),clave=randomUUID();let perder=true;
    const repo=new PrismaConsultaDurable(base(undefined,()=>{const r=perder;perder=false;return r;}));
    const args={usuario:u,clave,huella:hash(),contexto:{vista:{tipo:'INICIO'}}};const trabajo=jest.fn(async()=>({respuesta:'Resultado sintético',numero:7}));
    await expect(ejecutarConsultaDurable(repo,args,trabajo,async()=>undefined)).rejects.toBeInstanceOf(ConsultaDurableIndisponible);
    expect(trabajo).toHaveBeenCalledTimes(1);
    const nuevo=new PrismaConsultaDurable(base());
    const r=await ejecutarConsultaDurable(nuevo,args,async()=>{throw Error('NO_REEJECUTAR');},async()=>undefined);
    expect(r).toMatchObject({pendiente:false,repetida:true,resultado:{respuesta:'Resultado sintético',numero:7}});
    expect((await nuevo.consumo(u)).consumidas).toBe(1);
    await expect(nuevo.iniciar(u,clave,hash('otra pregunta'),{})).rejects.toBeInstanceOf(ConflictoConsulta);
    const op=await nuevo.buscar(u,clave,hash());await nuevo.liberar(u,op!);expect((await nuevo.consumo(u)).consumidas).toBe(1);
  },30000);
  test('fallo técnico/refund idempotente, aislamiento y generación de retry cerca confirmación tardía',async()=>{
    const u=await usuario(),otro=await usuario(),clave=randomUUID(),repo=new PrismaConsultaDurable(base());
    const args={usuario:u,clave,huella:hash(),contexto:{}};
    await expect(ejecutarConsultaDurable(repo,args,async()=>{throw Error('fallo técnico');},async()=>undefined)).rejects.toThrow('fallo técnico');
    const previo=(await repo.buscar(u,clave,hash()))!;await repo.liberar(u,previo);expect((await repo.consumo(u)).consumidas).toBe(0);
    const r=await repo.iniciar(u,clave,hash(),{});expect(r.generacion).not.toBe(previo.generacion);
    await repo.liberar(otro,r);expect((await repo.consumo(u)).consumidas).toBe(1);
    await expect(repo.confirmar(u,previo,{respuesta:'TARDIA'})).rejects.toBeInstanceOf(ConsultaDurableIndisponible);
    await repo.liberar(u,previo);expect((await repo.consumo(u)).consumidas).toBe(1);
    await repo.confirmar(u,r,{respuesta:'Actual'});expect((await repo.consumo(u)).consumidas).toBe(1);
  },30000);
  test('lease abandonado recupera reserva sin dejar que el proceso viejo confirme ni libere la nueva',async()=>{
    const u=await usuario(),k=randomUUID(),repo=new PrismaConsultaDurable(base()),vieja=await repo.iniciar(u,k,hash(),{}),c=await conectar();
    try{await c.query('UPDATE asistente_peticiones SET "venceEn"=clock_timestamp()-interval \'1 second\' WHERE "usuarioId"=$1 AND clave=$2',[u,k]);}finally{await c.end();}
    const actual=await repo.iniciar(u,k,hash(),{});expect(actual.generacion).not.toBe(vieja.generacion);
    await expect(repo.confirmar(u,vieja,{respuesta:'No'})).rejects.toBeInstanceOf(ConsultaDurableIndisponible);
    await repo.liberar(u,vieja);expect((await repo.consumo(u)).consumidas).toBe(1);await repo.confirmar(u,actual,{respuesta:'Sí'});
  },30000);
  test.each([
    ['2026-03-08T07:01:00Z','2026-03-08T05:00:00.000Z','2026-03-09T04:00:00.000Z',23],
    ['2026-11-01T07:01:00Z','2026-11-01T04:00:00.000Z','2026-11-02T05:00:00.000Z',25]
  ])('medianoches PostgreSQL America/New_York DST: %s',async(instante,inicio,fin,horas)=>{
    const u=await usuario(),repo=new PrismaConsultaDurable(base(()=>new Date(instante!)));
    await repo.configurarZona(u,'America/New_York');const v=await repo.consumo(u);
    expect(v.inicio).toBe(inicio);expect(v.refillEn).toBe(fin);expect((+new Date(v.refillEn)-+new Date(v.inicio))/3600000).toBe(horas);
  });
  test('cambios repetidos de zona no dan saldo inmediato ni reposición acelerada/backdated',async()=>{
    const u=await usuario();let ahora=new Date('2026-12-15T12:00:00Z');const repo=new PrismaConsultaDurable(base(()=>ahora));
    await repo.configurarZona(u,'America/New_York');const inicial=await repo.consumo(u);
    for(let n=0;n<10;n++)await repo.iniciar(u,randomUUID(),hash(),{});
    // Mantener las reservas sintéticas vigentes para esta prueba de ventanas, sin fingir un resultado confirmado.
    const c=await conectar();try{await c.query('UPDATE asistente_peticiones SET "venceEn"=$2 WHERE "usuarioId"=$1',[u,new Date('2026-12-20T00:00:00Z')]);}finally{await c.end();}
    for(const z of ['Asia/Tokyo','Pacific/Kiritimati','America/New_York','Pacific/Kiritimati']){
      await repo.configurarZona(u,z);const v=await repo.consumo(u);expect(v.consumidas).toBe(10);expect(v.refillEn).toBe(inicial.refillEn);expect(v.zona).toBe('America/New_York');
    }
    ahora=new Date(inicial.refillEn);const nueva=await repo.consumo(u);expect(nueva.saldo).toBe(10);expect(nueva.zona).toBe('Pacific/Kiritimati');
    expect(+new Date(nueva.refillEn)-+ahora).toBeGreaterThanOrEqual(24*3600000);
    ahora=new Date('2026-12-16T10:00:00Z');expect((await repo.consumo(u)).inicio).toBe(nueva.inicio);
    ahora=new Date('2026-12-15T12:00:00Z');await expect(repo.consumo(u)).rejects.toBeInstanceOf(ConsultaDurableIndisponible);
    await expect(repo.configurarZona(u,'Etc/\';DROP TABLE usuarios;--')).rejects.toBeInstanceOf(ConflictoConsulta);
  },30000);
  test('transición conserva cuota UTC previa, resultado+sesión se confirman atómicamente y revisión no duplica turno',async()=>{
    const u=await usuario(),repo=new PrismaConsultaDurable(base()),c=await conectar();
    try{await c.query(`INSERT INTO cuotas_asistente_diarias("usuarioId","diaUTC",consumidas) VALUES($1,(clock_timestamp() AT TIME ZONE 'UTC')::date,7)`,[u]);}finally{await c.end();}
    expect((await repo.consumo(u)).consumidas).toBe(7);
    const conv=randomUUID(),a=await repo.iniciar(u,randomUUID(),hash(),{}),b=await repo.iniciar(u,randomUUID(),hash(),{});
    await repo.confirmar(u,a,{respuesta:'uno'},{id:conv,revision:0,alcance:{tipo:'INICIO'}});
    await expect(repo.confirmar(u,b,{respuesta:'dos'},{id:conv,revision:0,alcance:{tipo:'INICIO'}})).rejects.toBeInstanceOf(ConflictoConsulta);
    await repo.liberar(u,b);expect((await repo.consumo(u)).consumidas).toBe(8);
    const siguiente=await repo.iniciar(u,randomUUID(),hash(),{});await repo.confirmar(u,siguiente,{respuesta:'siguiente'},{id:conv,revision:1,alcance:{tipo:'PROYECTO',id:'sintetico'}});
    expect((await repo.sesion(u,conv))?.revision).toBe(2);expect((await repo.consumo(u)).consumidas).toBe(9);
  },30000);
  test('orientación idempotente gratuita conserva conflicto de payload y no gasta cuota agotada',async()=>{
    const u=await usuario(),repo=new PrismaConsultaDurable(base()),k=randomUUID();
    for(let n=0;n<10;n++)await repo.iniciar(u,randomUUID(),hash(),{});
    const r=await repo.gratuita(u,k,hash('orientacion'),{evidencia:[]},{respuesta:'Precisa el contexto',consultaCobrada:false});expect(r.pendiente).toBe(false);
    const replay=await repo.gratuita(u,k,hash('orientacion'),{evidencia:[]},{respuesta:'No cambiar'});expect(replay).toMatchObject({repetida:true,resultado:{respuesta:'Precisa el contexto'}});
    expect((await repo.consumo(u)).consumidas).toBe(10);
    await expect(repo.iniciar(u,k,hash('diferente'),{})).rejects.toBeInstanceOf(ConflictoConsulta);
  },30000);
  test('primera ventana hereda solo cargos vigentes: recupera abandonadas del ledger anterior sin borrar historia',async()=>{
    const u=await usuario(),repo=new PrismaConsultaDurable(base()),c=await conectar(),k=randomUUID();
    try{await c.query(`INSERT INTO cuotas_asistente_diarias("usuarioId","diaUTC",consumidas) VALUES($1,(clock_timestamp() AT TIME ZONE 'UTC')::date,2)`,[u]);
      await c.query(`INSERT INTO cuotas_asistente_reservas(id,"usuarioId","diaUTC",estado,"creadaEn","venceEn")
        VALUES($1,$2,(clock_timestamp() AT TIME ZONE 'UTC')::date,'RESERVADA',clock_timestamp()-interval '60 seconds',clock_timestamp()-interval '30 seconds')`,[k,u]);
      expect((await repo.consumo(u)).consumidas).toBe(1);
      expect((await c.query('SELECT estado FROM cuotas_asistente_reservas WHERE id=$1',[k])).rows[0].estado).toBe('LIBERADA');
      expect((await c.query('SELECT count(*)::int n FROM cuotas_asistente_reservas WHERE id=$1',[k])).rows[0].n).toBe(1);
    }finally{await c.end();}
  },30000);
  test('universal+legacy+local+remota DOBLE comparten cuota zonificada PG y replay sin otro cargo',async()=>{
    const u=await usuario(),db=base(),repo=new PrismaConsultaDurable(db);await repo.configurarZona(u,'America/New_York');
    const c=await conectar();try{await c.query('INSERT INTO consentimiento_groq("usuarioId",version) VALUES($1,$2)',[u,VERSION_AVISO_GROQ]);}finally{await c.end();}
    jest.spyOn(credencial,'credencialVerificada17B2').mockReturnValue({token:'sintetico',usuarioId:u});
    jest.spyOn(JwtIdentidadAsistente.prototype,'verificarActual').mockResolvedValue({usuarioId:u});
    const acceso={leerActual:async()=>({espacioId:'e',asistenteActivo:true})};jest.spyOn(PrismaAccesoResumenProyecto.prototype,'leerActual').mockImplementation(acceso.leerActual);
    let exito=true;
    jest.spyOn(compositor,'componerAsistente17A').mockReturnValue({ejecutar:async()=>exito?{ok:true,datos:{respuesta:'Legado sintético'}}:{ok:false,error:{tipo:'NO_DISPONIBLE',mensaje:'No disponible'}}} as unknown as ReturnType<typeof compositor.componerAsistente17A>);
    // Proveedor y tokens son dobles; ledger de consultas/consentimiento/ventanas/commit usan PG.
    jest.spyOn(PrismaPresupuestoLocal.prototype,'reservar').mockResolvedValue();jest.spyOn(PrismaPresupuestoLocal.prototype,'finalizar').mockResolvedValue();
    let relaciones='relaciones-v1';
    const prisma={...db,proyecto:{findMany:async()=>[{id:'p',nombre:'Sintético',espacioId:'e',espacio:{nombre:'Espacio sintético',asistenteActivo:true}}],findFirst:async()=>({id:'p'})},
      $queryRaw:async<T>(q:Prisma.Sql)=>{if(q.text.includes('relaciones FROM proyectos'))return[{relaciones}] as T;const c=await conectar();try{return(await c.query(q.text,q.values)).rows as T;}finally{await c.end();}}} as unknown as PrismaService;
    const identidad=()=>({verificarActual:async()=>({usuarioId:u})});const universal=new AsistenteUniversalService(identidad,new PrismaAutoridadUniversal(prisma),repo,
      {preparar:async()=>[{ejecutar:async()=>{if(!exito)throw Error('FALLO');return 'Universal sintético';},verificar:async()=>undefined,evidencia:{proyectoId:'p',espacioId:'e',tareas:[],miembros:[],personas:[]}}]});
    const config=leerConfigGroq({AI_PROVIDER:'groq',AI_BASE_URL:GROQ_BASE_URL,AI_MODEL:GROQ_MODEL,AI_API_KEY:'fixture_no_real_0123456789',AI_FREE_ACCOUNT_APPROVED:'true',AI_PRIVACY_APPROVED:'true',AI_NOTICE_ACCEPTED:'true',AI_RATE_LIMITS_APPROVED:'true',AI_GROQ_RPM:'300',AI_GROQ_RPD:'1000',AI_GROQ_TPM:'80000',AI_GROQ_TPD:'200000',AI_GROQ_MAX_CONCURRENCY:'1'});
    if(config.provider!=='groq')throw Error('QA_CONFIG');const red=jest.fn(async()=>{throw Error('RED_PROHIBIDA');});
    const factories=[()=>componerFrontera17B2(prisma,new JwtService(),{buscarPorId:async()=>null}),()=>componerFronteraLocal({prisma,identidad,acceso,limites:{consultasDia:10,tokensUsuarioDia:20000,tokensGlobalDia:150000,inputPorLlamada:1,outputPorLlamada:1},proveedor:{modelo:'sintetico',frontera:{enviar:red},medirEntradaExacta:red}}),
      ()=>componerFronteraGroq({prisma,identidad,acceso,config,leerClave:()=>{throw Error('CLAVE_PROHIBIDA');},medirEntradaExacta:red,exigirEgresoPrivado:()=>undefined})];
    const res={setHeader:jest.fn(),status:jest.fn()} as unknown as Response;
    const call=(n:number,k=randomUUID())=>n===3?universal.consultar({usuarioId:u,token:'sintetico'},{pregunta:'avance',vista:{tipo:'PROYECTO',id:'p'}},k):factories[n]!().consultar({headers:{'content-type':'application/json','idempotency-key':k},query:{}} as unknown as Request,res,'p',{pregunta:'compara el proyecto con el mes pasado'});
    try{
      exito=false;for(let n=0;n<4;n++){await expect(call(n)).rejects.toMatchObject({status:503});expect((await repo.consumo(u)).consumidas).toBe(0);}
      exito=true;const replayKey=randomUUID();await call(0,replayKey);await call(0,replayKey);expect((await repo.consumo(u)).consumidas).toBe(1);
      for(let n=1;n<10;n++)await call(n%4);
      const consumo=await repo.consumo(u);expect(consumo).toMatchObject({limite:10,consumidas:10,zona:'America/New_York'});
      for(let n=0;n<4;n++)await expect(call(n)).rejects.toMatchObject(n===3?{tipo:'CUOTA_AGOTADA_17C'}:{status:429});
      expect((await new PrismaPresupuestoLocal(db,{consultasDia:10,tokensUsuarioDia:20000,tokensGlobalDia:150000,inputPorLlamada:1,outputPorLlamada:1}).consumo(u)).ventanaConsultas).toMatchObject({consumidas:10,zona:'America/New_York',refillEn:consumo.refillEn});
      relaciones='relaciones-revocadas';await expect(call(0,replayKey)).rejects.toMatchObject({status:503});expect((await repo.consumo(u)).consumidas).toBe(10);expect(red).not.toHaveBeenCalled();
    }finally{jest.restoreAllMocks();}
  },30000);
});
