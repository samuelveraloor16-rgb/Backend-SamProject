import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Prisma } from '@prisma/client';
import type { Client } from 'pg';
import { PrismaPresupuestoLocal } from './prisma-presupuesto-local';
import type { BaseCuota17C, TransaccionCuota17C } from './prisma-cuota-asistente-17c';

// Conexiones bootstrap exclusivamente al sandbox fijo; nunca consulta identidades reales.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const sandbox = require('../../../scripts/asistente-local-sandbox.cjs') as { conectar():Promise<{client:Client}>; verificarDestino(c:Client):Promise<unknown> };
const suite=process.env.RUN_ASISTENTE_SANDBOX_TESTS==='1'?describe:describe.skip;
suite('Groq: contención SQL entre conexiones sobre esquema fixture exclusivo',()=>{
  const schema=`groq_fixture_${randomBytes(12).toString('hex')}`;
  const tables=['cuotas_asistente_diarias','asistente_tokens_dia_local','asistente_reservas_local'];
  const limites={consultasDia:10,tokensUsuarioDia:20000,tokensGlobalDia:150000,inputPorLlamada:2150,outputPorLlamada:500};
  const cuenta={rpm:30,rpd:1000,tpm:8000,tpd:200000,maxConcurrency:1};
  let owner:Client; let before:string; let created=false; let failTerminal=false;
  const q=(name:string)=>`"${name}"`;
  async function snapshot(){
    const r=await owner.query(`SELECT md5(COALESCE((SELECT string_agg(row_to_json(t)::text,',' ORDER BY id) FROM public.asistente_reservas_local t),'')) r,
      md5(COALESCE((SELECT string_agg(row_to_json(t)::text,',' ORDER BY ambito,clave,"diaUTC") FROM public.asistente_tokens_dia_local t),'')) b,
      md5(COALESCE((SELECT string_agg(row_to_json(t)::text,',' ORDER BY "usuarioId","diaUTC") FROM public.cuotas_asistente_diarias t),'')) c`);
    return JSON.stringify(r.rows[0]);
  }
  async function checkSchema(c:Client){
    const r=await c.query(`SELECT n.nspname, count(*)::int n FROM pg_class t JOIN pg_namespace n ON n.oid=t.relnamespace
      WHERE n.nspname=$1 AND t.relname=ANY($2::text[]) AND t.relkind='r' GROUP BY n.nspname`,[schema,tables]);
    if(r.rows[0]?.nspname!==schema||r.rows[0]?.n!==3)throw Error('FIXTURE_SCHEMA_MISMATCH');
  }
  const db:BaseCuota17C={$transaction:async fn=>{
    const {client}=await sandbox.conectar();let terminal=false;
    try{
      await client.query('BEGIN');await sandbox.verificarDestino(client);await checkSchema(client);
      await client.query(`SET LOCAL search_path TO ${q(schema)}, pg_catalog`);
      const tx:TransaccionCuota17C={$executeRaw:async(s:Prisma.Sql)=>{
        if(s.text.includes('"ejecucionPendiente"=false'))terminal=true;
        return (await client.query(s.text,s.values)).rowCount??0;
      },$queryRaw:async<T>(s:Prisma.Sql)=>(await client.query(s.text,s.values)).rows as T};
      try{
        const result=await fn(tx);
        if(terminal&&failTerminal){failTerminal=false;throw Error('FIXTURE_COMMIT_FAIL');}
        await client.query('COMMIT');return result;
      }catch(e){await client.query('ROLLBACK');throw e;}
    }finally{await client.end();}
  }};
  const service=(l=limites)=>new PrismaPresupuestoLocal(db,l,{cuentaGroq:cuenta,maxRoundtrips:3,deadlineMs:15000,porLlamada:true,egresoDisponible:()=>true});
  beforeAll(async()=>{
    owner=(await sandbox.conectar()).client;before=await snapshot();
    expect(schema).toMatch(/^groq_fixture_[a-f0-9]{24}$/);
    await owner.query(`CREATE SCHEMA ${q(schema)}`);created=true;
    for(const t of tables)await owner.query(`CREATE TABLE ${q(schema)}.${q(t)} (LIKE public.${q(t)} INCLUDING ALL)`);
    await owner.query(`CREATE TABLE ${q(schema)}.asistente_politica_groq (id integer PRIMARY KEY CHECK(id=1), "cuarentenaSegundos" integer NOT NULL CHECK("cuarentenaSegundos" BETWEEN 300 AND 86400))`);
    await owner.query(`INSERT INTO ${q(schema)}.asistente_politica_groq VALUES(1,300)`);
    await owner.query(`GRANT USAGE ON SCHEMA ${q(schema)} TO samapp_expo`);
    await owner.query(`GRANT SELECT ON ${q(schema)}.asistente_politica_groq TO samapp_expo`);
    await checkSchema(owner);
    await owner.query('BEGIN');
    try{
      await sandbox.verificarDestino(owner);await owner.query(`SET LOCAL search_path TO ${q(schema)}, pg_catalog`);
      const cols=await owner.query(`SELECT count(*)::int n FROM pg_attribute WHERE attrelid=$1::regclass AND attname IN ('ejecucionPendiente','noAdmitirAntes') AND NOT attisdropped`,[`${schema}.asistente_reservas_local`]);
      if(cols.rows[0].n===0) await owner.query(readFileSync('prisma/migrations/20261208170000_groq_ejecucion_pendiente/migration.sql','utf8'));
      else if(cols.rows[0].n!==2) throw Error('FIXTURE_MIGRACION_PARCIAL');
      await owner.query('COMMIT');
    }catch(e){await owner.query('ROLLBACK');throw e;}
  },30000);
  afterEach(async()=>{
    failTerminal=false;if(!created)return;await sandbox.verificarDestino(owner);await checkSchema(owner);
    await owner.query(`TRUNCATE ${tables.map(t=>`${q(schema)}.${q(t)}`).join(',')}`);
    await owner.query(`UPDATE ${q(schema)}.asistente_politica_groq SET "cuarentenaSegundos"=300`);
  });
  afterAll(async()=>{
    if(!owner)return;
    try{
      if(created){await sandbox.verificarDestino(owner);expect(schema).toMatch(/^groq_fixture_[a-f0-9]{24}$/);await checkSchema(owner);await owner.query(`DROP SCHEMA ${q(schema)} CASCADE`);}
      expect(await snapshot()).toBe(before);
    }finally{await owner.end();}
  });
  test('admisión simultánea de dos actores usa locks compartidos y solo una reserva',async()=>{
    const a=service(),b=service();const r=await Promise.allSettled([a.reservar('fixture-a'),b.reservar('fixture-b')]);
    expect(r.filter(x=>x.status==='fulfilled')).toHaveLength(1);
    const rows=await owner.query(`SELECT count(*)::int n,sum(tokens)::int tokens FROM ${q(schema)}.asistente_reservas_local`);
    expect(rows.rows[0]).toEqual({n:1,tokens:2650});
    expect((await service().consumo('fixture-a')).invocacionDisponible).toBe(false);
  });
  test('respuesta terminal, cuota retenida y DTO concuerdan bajo contención entre conexiones',async()=>{
    const a=service();await a.reservar('fixture-a');
    let ready!:()=>void,release!:()=>void;const started=new Promise<void>(r=>{ready=r;}),gate=new Promise<void>(r=>{release=r;});
    const pending=a.enviarConReserva(async()=>{ready();await gate;await a.confirmarRespuestaTerminal();},900);
    await started;expect((await service().consumo('fixture-b')).invocacionDisponible).toBe(false);
    await expect(service().reservar('fixture-b')).rejects.toThrow();release();await pending;
    await a.finalizar({estado:'INCIERTA'});
    expect((await service().consumo('fixture-b')).invocacionDisponible).toBe(true);
    expect((await service().consumo('fixture-a')).tokens).toMatchObject({cargadosOReservados:2650,totalReal:null});
    await expect(service().reservar('fixture-b')).resolves.toBeUndefined();
  });
  test('error antes de iniciar transporte retiene cargo sin inventar ejecución remota',async()=>{
    const a=service();await a.reservar('fixture-a');await a.finalizar({estado:'INCIERTA'});
    expect((await service().consumo('fixture-a')).tokens).toMatchObject({cargadosOReservados:2650,totalReal:null});
    expect((await service().consumo('fixture-b')).invocacionDisponible).toBe(true);
    await expect(service().reservar('fixture-b')).resolves.toBeUndefined();
  });
  test('ampliación TPM diagnostica rechazo real sin iniciar segundo transporte ni devolver cargo',async()=>{
    const observar=jest.fn();
    const a=new PrismaPresupuestoLocal(db,limites,{cuentaGroq:{...cuenta,tpm:2650},maxRoundtrips:3,deadlineMs:15000,porLlamada:true,observarAmpliacion:observar});
    await a.reservar('fixture-a');
    await a.enviarConReserva(async()=>{await a.confirmarRespuestaTerminal();},900);
    a.confirmarUsoLlamada({input:900,output:100});
    const enviar=jest.fn(async()=>undefined);
    await expect(a.enviarConReserva(enviar,2150)).rejects.toThrow();
    expect(enviar).not.toHaveBeenCalled(); expect(observar).toHaveBeenCalledWith('AMPLIACION_TPM');
    await a.finalizar({estado:'INCIERTA'});
    expect((await a.diagnosticoReserva())).toMatchObject({estado:'INCIERTA',reservados:2650,input:null,output:null});
  });
  test('crash simulado tras envío: nueva instancia admite tras cuarentena sin reembolso',async()=>{
    const a=service();await a.reservar('fixture-a');await a.enviarConReserva(async()=>{},900);
    await owner.query(`UPDATE ${q(schema)}.asistente_reservas_local SET "creadaEn"=clock_timestamp()-interval '2 days'`);
    expect((await service().consumo('fixture-b')).invocacionDisponible).toBe(true);
    const r=await owner.query(`SELECT estado,"ejecucionPendiente","inputReal","outputReal",tokens FROM ${q(schema)}.asistente_reservas_local`);
    expect(r.rows[0]).toMatchObject({estado:'RESERVADA',ejecucionPendiente:true,inputReal:null,outputReal:null,tokens:'2650'});
    await expect(service().reservar('fixture-b')).resolves.toBeUndefined();
  });
  test('historia sin EOF: 299 bloquea, 301 admite y conserva cargo y rate',async()=>{
    const a=service();await a.reservar('fixture-a');await a.enviarConReserva(async()=>{},900);await a.finalizar({estado:'INCIERTA'});
    await owner.query(`UPDATE ${q(schema)}.asistente_reservas_local SET "creadaEn"=clock_timestamp()-interval '314 seconds'`);
    expect((await service().consumo('fixture-b')).invocacionDisponible).toBe(false);
    await expect(service().reservar('fixture-b')).rejects.toThrow();
    await owner.query(`UPDATE ${q(schema)}.asistente_reservas_local SET "creadaEn"=clock_timestamp()-interval '316 seconds'`);
    expect((await service().consumo('fixture-b')).invocacionDisponible).toBe(true);
    await expect(service().reservar('fixture-b')).resolves.toBeUndefined();
    expect((await service().consumo('fixture-a')).tokens).toMatchObject({cargadosOReservados:2650,totalReal:null});
    const rows=await owner.query(`SELECT estado,tokens,"inputReal","outputReal" FROM ${q(schema)}.asistente_reservas_local WHERE "usuarioId"='fixture-a'`);
    expect(rows.rows[0]).toMatchObject({estado:'INCIERTA',tokens:'2650',inputReal:null,outputReal:null});
  });
  test('configuración compartida se lee desde PostgreSQL en otra conexión',async()=>{
    const a=service();await a.reservar('fixture-a');await a.enviarConReserva(async()=>{},900);await a.finalizar({estado:'INCIERTA'});
    await owner.query(`UPDATE ${q(schema)}.asistente_reservas_local SET "creadaEn"=clock_timestamp()-interval '316 seconds'`);
    await owner.query(`UPDATE ${q(schema)}.asistente_politica_groq SET "cuarentenaSegundos"=600`);
    expect((await service().consumo('fixture-b')).invocacionDisponible).toBe(false);
    await expect(service().reservar('fixture-b')).rejects.toThrow();
  });
  test('límite exacto 299/300 SQL en instante congelado',async()=>{
    const r=await owner.query(`WITH x AS (SELECT '2026-01-01T00:00:00Z'::timestamptz t) SELECT
      t+interval '15 seconds'+300*interval '1 second' > t+interval '314 seconds' AS s299,
      t+interval '15 seconds'+300*interval '1 second' > t+interval '315 seconds' AS s300 FROM x`);
    expect(r.rows[0]).toEqual({s299:true,s300:false});
  });
  test('rol aplicación solo lee configuración del fixture y no puede modificarla',async()=>{
    await owner.query('BEGIN');
    try {
      await owner.query('SET LOCAL ROLE samapp_expo');
      expect((await owner.query(`SELECT "cuarentenaSegundos" FROM ${q(schema)}.asistente_politica_groq`)).rows[0].cuarentenaSegundos).toBe(300);
      await expect(owner.query(`UPDATE ${q(schema)}.asistente_politica_groq SET "cuarentenaSegundos"=600`)).rejects.toMatchObject({code:'42501'});
    } finally { await owner.query('ROLLBACK'); }
  });
  test.each([600, null])('429 %s sobrevive a cuarentena sin devolución',async seconds=>{
    const a=service();await a.reservar('fixture-a');await a.enviarConReserva(async()=>{await a.confirmarRespuestaTerminal(seconds);},900);await a.finalizar({estado:'INCIERTA'});
    await owner.query(`UPDATE ${q(schema)}.asistente_reservas_local SET "creadaEn"=clock_timestamp()-interval '316 seconds'`);
    expect((await service().consumo('fixture-b')).invocacionDisponible).toBe(false);
    await expect(service().reservar('fixture-b')).rejects.toThrow();
    expect((await service().consumo('fixture-a')).tokens).toMatchObject({cargadosOReservados:2650,totalReal:null});
  });
  test('retry-after durable bloquea otra conexión y EOF no devuelve cargo',async()=>{
    const a=service();await a.reservar('fixture-a');await a.enviarConReserva(async()=>{await a.confirmarRespuestaTerminal(30);},900);await a.finalizar({estado:'INCIERTA'});
    expect((await service().consumo('fixture-b')).invocacionDisponible).toBe(false);
    await expect(service().reservar('fixture-b')).rejects.toThrow();
    await owner.query(`UPDATE ${q(schema)}.asistente_reservas_local SET "noAdmitirAntes"=clock_timestamp()-interval '1 second'`);
    expect((await service().consumo('fixture-b')).invocacionDisponible).toBe(true);
    await expect(service().reservar('fixture-b')).resolves.toBeUndefined();
    expect((await service().consumo('fixture-a')).tokens).toMatchObject({cargadosOReservados:2650,totalReal:null});
  });
  test('rollback de persistencia terminal deja bloqueo durable al reconstruir servicio',async()=>{
    const a=service();await a.reservar('fixture-a');failTerminal=true;
    await expect(a.enviarConReserva(async()=>{await a.confirmarRespuestaTerminal();},900)).rejects.toThrow();
    await a.finalizar({estado:'INCIERTA'});
    expect((await service().consumo('fixture-b')).invocacionDisponible).toBe(false);
    await expect(service().reservar('fixture-b')).rejects.toThrow();
    const r=await owner.query(`SELECT "ejecucionPendiente",tokens FROM ${q(schema)}.asistente_reservas_local`);
    expect(r.rows[0]).toEqual({ejecucionPendiente:true,tokens:'2650'});
  });
  test('carrera cierre/confirmación terminal tardía: no libera un cierre incierto',async()=>{
    const a=service();await a.reservar('fixture-a');
    let ready!:()=>void,release!:()=>void;const started=new Promise<void>(r=>{ready=r;}),gate=new Promise<void>(r=>{release=r;});
    const pending=a.enviarConReserva(async()=>{ready();await gate;await a.confirmarRespuestaTerminal();},900);
    await started;await a.finalizar({estado:'INCIERTA'});release();await expect(pending).rejects.toThrow();
    expect((await service().consumo('fixture-b')).invocacionDisponible).toBe(false);
    const row=await owner.query(`SELECT estado,"ejecucionPendiente",tokens FROM ${q(schema)}.asistente_reservas_local`);
    expect(row.rows[0]).toEqual({estado:'INCIERTA',ejecucionPendiente:true,tokens:'2650'});
  });
  test('fencing: reserva expirada de otra conexión nunca vuelve a iniciar transporte',async()=>{
    const a=service();await a.reservar('fixture-a');
    await owner.query(`UPDATE ${q(schema)}.asistente_reservas_local SET "creadaEn"=clock_timestamp()-interval '16 seconds'`);
    const iniciar=jest.fn(async()=>undefined);
    await expect(a.enviarConReserva(iniciar,900)).rejects.toThrow();expect(iniciar).not.toHaveBeenCalled();
    expect((await service().consumo('fixture-b')).invocacionDisponible).toBe(true);
  });
  test('presupuesto global compartido persiste ante terminal; segundo actor denegado',async()=>{
    const l={...limites,tokensGlobalDia:7950};
    await owner.query(`INSERT INTO ${q(schema)}.asistente_tokens_dia_local(ambito,clave,"diaUTC",tokens) VALUES('GLOBAL','*',(clock_timestamp() AT TIME ZONE 'UTC')::date,4000)`);
    const a=service(l);await a.reservar('fixture-a');
    await a.enviarConReserva(async()=>{await a.confirmarRespuestaTerminal();},900);await a.finalizar({estado:'INCIERTA'});
    expect((await service(l).consumo('fixture-b'))).toMatchObject({invocacionDisponible:false,motivo:'PRESUPUESTO_AGOTADO'});
    await expect(service(l).reservar('fixture-b')).rejects.toThrow();
  });
});
