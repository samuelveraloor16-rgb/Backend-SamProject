import { Prisma } from '@prisma/client';
import { readFileSync } from 'node:fs';
import type { Client } from 'pg';
import { PrismaPresupuestoLocal } from './prisma-presupuesto-local';
import type { BaseCuota17C, TransaccionCuota17C } from './prisma-cuota-asistente-17c';
import { CuotaAgotada17C, CuotaIndisponible17C } from '../../dominio/puertos/cuota-asistente-17c.port';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { conectar, verificarDestino } = require('../../../scripts/asistente-local-sandbox.cjs') as {
  conectar():Promise<{client:Client}>; verificarDestino(c:Client):Promise<unknown>;
};
const suite=process.env.RUN_ASISTENTE_SANDBOX_TESTS==='1'?describe:describe.skip;
suite('Reserva por llamada SQL REAL en tablas TEMP propias, histórico público intacto',()=>{
  let client:Client; let before:unknown; let cola=Promise.resolve(); let failCommit=false;
  const limits={consultasDia:10,tokensUsuarioDia:20000,tokensGlobalDia:150000,inputPorLlamada:2150,outputPorLlamada:500};
  const rates={rpm:30,rpd:1000,tpm:8000,tpd:200000,maxConcurrency:1};
  const db:BaseCuota17C={$transaction:async fn=>{
    // Una conexión TEMP: serializa transacciones del harness, NO acredita multiconexión.
    const previous=cola;let release!:()=>void;cola=new Promise<void>(r=>{release=r;});await previous;
    try{await client.query('BEGIN');await verificarDestino(client);
      const tx:TransaccionCuota17C={$executeRaw:async(s:Prisma.Sql)=>(await client.query(s.text,s.values)).rowCount??0,
        $queryRaw:async<T>(s:Prisma.Sql)=>(await client.query(s.text,s.values)).rows as T};
      try{const r=await fn(tx);if(failCommit){failCommit=false;throw new Error('COMMIT_DOUBLE_INCIERTO');}await client.query('COMMIT');return r;}
      catch(e){await client.query('ROLLBACK');throw e;}
    }finally{release();}
  }};
  const create=(account=rates)=>new PrismaPresupuestoLocal(db,limits,{cuentaGroq:account,maxRoundtrips:3,deadlineMs:15000,porLlamada:true});
  const snapshot=async()=> (await client.query(`SELECT
    (SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM public.asistente_reservas_local t) reservas,
    (SELECT jsonb_agg(to_jsonb(t) ORDER BY ambito,clave,"diaUTC") FROM public.asistente_tokens_dia_local t) tokens,
    (SELECT jsonb_agg(to_jsonb(t) ORDER BY "usuarioId","diaUTC") FROM public.cuotas_asistente_diarias t) cuotas`)).rows;
  beforeAll(async()=>{
    client=(await conectar()).client;before=await snapshot();
    for(const table of ['cuotas_asistente_diarias','asistente_tokens_dia_local','asistente_reservas_local']){
      await client.query(`CREATE TEMP TABLE "${table}" (LIKE public."${table}" INCLUDING ALL)`);
      const r=await client.query('SELECT to_regclass($1)::oid <> to_regclass($2)::oid AS aislada',[table,`public.${table}`]);expect(r.rows[0].aislada).toBe(true);
      if(table==='asistente_reservas_local') {
        const c=await client.query(`SELECT count(*)::int n FROM pg_attribute WHERE attrelid='pg_temp.asistente_reservas_local'::regclass AND attname IN ('ejecucionPendiente','noAdmitirAntes') AND NOT attisdropped`);
        if(c.rows[0].n===0) await client.query(readFileSync('prisma/migrations/20261208170000_groq_ejecucion_pendiente/migration.sql','utf8'));
        else if(c.rows[0].n!==2) throw new Error('MIGRACION_PARCIAL');
      }
    }
    await client.query(`CREATE TEMP TABLE asistente_politica_groq (id integer PRIMARY KEY, "cuarentenaSegundos" integer NOT NULL)`);
    await client.query(`INSERT INTO pg_temp.asistente_politica_groq VALUES(1,300)`);
  });
  afterEach(async()=>{failCommit=false;for(const table of ['asistente_reservas_local','asistente_tokens_dia_local','cuotas_asistente_diarias'])await client.query(`DELETE FROM pg_temp."${table}"`);});
  afterAll(async()=>{try{expect(JSON.stringify(await snapshot())===JSON.stringify(before)).toBe(true);}finally{await client.end();}});
  test('consumo refleja gates y concurrencia mediante SQL real sin egreso',async()=>{
    let gate=false;
    const s=new PrismaPresupuestoLocal(db,limits,{cuentaGroq:rates,maxRoundtrips:3,deadlineMs:15000,porLlamada:true,egresoDisponible:()=>gate});
    expect(await s.consumo('fixture-uno')).toMatchObject({proveedorActivo:false,invocacionDisponible:false,motivo:'PROVEEDOR_OFF'});
    gate=true;
    expect(await s.consumo('fixture-uno')).toMatchObject({proveedorActivo:true,invocacionDisponible:true,motivo:'ADMISION_LOCAL_POSIBLE'});
    await s.reservar('fixture-uno');
    expect(await s.consumo('fixture-uno')).toMatchObject({proveedorActivo:true,invocacionDisponible:false,motivo:'ADMISION_LOCAL_NO_DISPONIBLE'});
    await s.finalizar({estado:'INCIERTA'});
    expect(await s.consumo('fixture-uno')).toMatchObject({proveedorActivo:true,invocacionDisponible:true,motivo:'ADMISION_LOCAL_POSIBLE'});
  });
  test('primera2650, reuse tras usage válido, final refund1267, cuota una sola vez',async()=>{
    const s=create();await s.reservar('fixture-uno');expect((await s.consumo('fixture-uno')).tokens.cargadosOReservados).toBe(2650);
    await s.enviarConReserva(async v=>{v();},1939);s.confirmarUsoLlamada({input:827,output:41});
    await s.enviarConReserva(async v=>{v();},961);s.confirmarUsoLlamada({input:367,output:148});
    expect((await s.diagnosticoReserva())?.reservados).toBe(2650);
    await s.finalizar({estado:'FINALIZADA',input:1194,output:189});await s.finalizar({estado:'FINALIZADA',input:1194,output:189});
    const c=await s.consumo('fixture-uno');expect(c.version).toBe('groq-por-llamada-v2');expect(c.consultas).toEqual({limite:10,consumidas:1,saldoEfectivo:7});
    expect(c.tokens).toMatchObject({cargadosOReservados:1383,realesConfirmados:1383,totalReal:1383});
  });
  test('SELECT ledger público del ensayo: vinculación por importes, originalday/rate sin IDs',async()=>{
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const {verificar}=require('../../../scripts/verificar-ledger-ensayo.cjs') as {verificar():Promise<Record<string,unknown>>};
    const r=await verificar();expect(r.identidadVerificada).toBe(true);expect(r.coincidencias).toBe(1);
    expect(r.intentoReportado).toMatchObject({diaUTC:'2026-12-08',estado:'FINALIZADA',reservados:7950,input:1194,output:189});
    expect(r.refundVerificado).toBe(6567);expect(r.ventanaOriginal).toMatchObject({reservasminuto:1,tokensminuto:'7950'});
    expect(Object.keys(r)).not.toContain('id');expect(Object.keys(r)).not.toContain('usuarioId');
  });
  test.each(['rpm','rpd','tpm','tpd'] as const)('admisión rate %s sin cuota/tokens parcial',async k=>{
    const s=create({...rates,[k]:k==='rpm'||k==='rpd'?2:2649});
    await expect(s.reservar('fixture-uno')).rejects.toBeInstanceOf(CuotaIndisponible17C);
    expect((await s.consumo('fixture-uno')).consultas.consumidas).toBe(0);
    expect((await s.consumo('fixture-uno')).tokens.cargadosOReservados).toBe(0);
  });
  test('fallo anterior a envío conserva cargo incierto sin bloquear ejecución',async()=>{
    const s=create();await s.reservar('fixture-uno');await s.finalizar({estado:'INCIERTA'});
    const c=await create().consumo('fixture-uno');expect(c.tokens).toMatchObject({pendientesOInciertas:1,totalReal:null,cargadosOReservados:2650});
    expect(c.porInvocacion).toMatchObject({reservaMinimaAdmision:2650,saldoEsAdmisionInicial:true});
    await expect(create().reservar('fixture-dos')).resolves.toBeUndefined();
    expect((await s.diagnosticoReserva())?.estado).toBe('INCIERTA');
  });
  test('respuesta terminal durable conserva usage NULL y admite otro actor sin cooldown',async()=>{
    const a=create();await a.reservar('fixture-uno');
    await a.enviarConReserva(async()=>{await a.confirmarRespuestaTerminal();},900);
    await a.finalizar({estado:'INCIERTA'});
    const antes=await a.consumo('fixture-uno');
    expect(antes.tokens).toMatchObject({cargadosOReservados:2650,totalReal:null,pendientesOInciertas:1});
    expect((await create().consumo('fixture-dos')).invocacionDisponible).toBe(false); // gate no habilitado en fixture
    await expect(create().reservar('fixture-dos')).resolves.toBeUndefined();
    expect((await a.diagnosticoReserva())).toMatchObject({estado:'INCIERTA',reservados:2650,input:null,output:null});
  });
  test('segunda llamada vuelve a marcar pendiente ANTES de iniciar; tras cuarentena conserva cargo',async()=>{
    const a=create();await a.reservar('fixture-uno');
    await a.enviarConReserva(async()=>{await a.confirmarRespuestaTerminal();},900);
    a.confirmarUsoLlamada({input:10,output:10});
    await a.enviarConReserva(async()=>{
      const r=await client.query('SELECT "ejecucionPendiente" FROM pg_temp.asistente_reservas_local');
      expect(r.rows[0].ejecucionPendiente).toBe(true);
    },900);
    await a.finalizar({estado:'INCIERTA'});
    await client.query(`UPDATE pg_temp.asistente_reservas_local SET "creadaEn"=clock_timestamp()-interval '2 days'`);
    await expect(create().reservar('fixture-dos')).resolves.toBeUndefined();
    expect((await a.diagnosticoReserva())).toMatchObject({estado:'INCIERTA',reservados:2650,input:null,output:null});
  });
  test('429 respeta retry-after durable sin reembolso; fecha pasada libera únicamente esa restricción',async()=>{
    const a=create();await a.reservar('fixture-uno');
    await a.enviarConReserva(async()=>{await a.confirmarRespuestaTerminal(30);},900);
    await a.finalizar({estado:'INCIERTA'});
    await expect(create().reservar('fixture-dos')).rejects.toBeInstanceOf(CuotaIndisponible17C);
    await client.query(`UPDATE pg_temp.asistente_reservas_local SET "noAdmitirAntes"=clock_timestamp()-interval '1 second'`);
    await expect(create().reservar('fixture-dos')).resolves.toBeUndefined();
    expect((await a.diagnosticoReserva())).toMatchObject({estado:'INCIERTA',reservados:2650,input:null,output:null});
  });
  test('429 sin retry-after conserva bloqueo durable indeterminado',async()=>{
    const a=create();await a.reservar('fixture-uno');
    await a.enviarConReserva(async()=>{await a.confirmarRespuestaTerminal(null);},900);
    await a.finalizar({estado:'INCIERTA'});
    const r=await client.query(`SELECT "noAdmitirAntes"='infinity'::timestamptz AS bloqueada FROM pg_temp.asistente_reservas_local`);
    expect(r.rows[0].bloqueada).toBe(true);
    await expect(create().reservar('fixture-dos')).rejects.toBeInstanceOf(CuotaIndisponible17C);
  });
  test('ampliación atómica antes segunda/final, histórico reserva máxima no7950',async()=>{
    const s=create();await s.reservar('fixture-uno');await s.enviarConReserva(async()=>{},2100);s.confirmarUsoLlamada({input:2000,output:400});
    await s.enviarConReserva(async()=>{expect((await s.diagnosticoReserva())?.reservados).toBe(5000);},2100);
    s.confirmarUsoLlamada({input:2000,output:400});await s.finalizar({estado:'FINALIZADA',input:4000,output:800});
    expect((await s.consumo('fixture-uno')).tokens.cargadosOReservados).toBe(4800);
  });
  test('sin usage válido no siguiente envío ni refund',async()=>{
    const s=create();await s.reservar('fixture-uno');await s.enviarConReserva(async()=>{},1900);
    const send=jest.fn(async()=>{});await expect(s.enviarConReserva(send,900)).rejects.toBeInstanceOf(CuotaIndisponible17C);expect(send).not.toHaveBeenCalled();
    await s.finalizar({estado:'INCIERTA'});expect((await s.consumo('fixture-uno')).tokens).toMatchObject({cargadosOReservados:2650,totalReal:null});
  });
  test('rate falla ampliación: no egreso ni consulta duplicada',async()=>{
    const s=create({...rates,tpm:4000});await s.reservar('fixture-uno');await s.enviarConReserva(async()=>{},2100);s.confirmarUsoLlamada({input:2000,output:400});
    const send=jest.fn(async()=>{});await expect(s.enviarConReserva(send,2100)).rejects.toBeInstanceOf(CuotaIndisponible17C);expect(send).not.toHaveBeenCalled();
    expect((await s.consumo('fixture-uno')).consultas.consumidas).toBe(1);expect((await s.diagnosticoReserva())?.reservados).toBe(2650);
  });
  test('bolsa diaria falla ampliación sin crédito anticipado',async()=>{
    const s=create();await s.reservar('fixture-uno');await s.enviarConReserva(async()=>{},2100);s.confirmarUsoLlamada({input:2000,output:400});
    await client.query(`UPDATE pg_temp.asistente_tokens_dia_local SET tokens=19000 WHERE ambito='USUARIO'`);
    const send=jest.fn(async()=>{});await expect(s.enviarConReserva(send,2100)).rejects.toBeInstanceOf(CuotaAgotada17C);expect(send).not.toHaveBeenCalled();
  });
  test('concurrencia1 en servicios y llamadas paralelas, max3 incluida final',async()=>{
    const s=create();await s.reservar('fixture-uno');await expect(create().reservar('fixture-dos')).rejects.toBeInstanceOf(CuotaIndisponible17C);
    let resolve!:()=>void;let started!:()=>void;const inicio=new Promise<void>(r=>{started=r;});
    const pending=s.enviarConReserva(()=>new Promise<void>(r=>{resolve=r;started();}),900);
    await expect(s.enviarConReserva(async()=>{},900)).rejects.toBeInstanceOf(CuotaIndisponible17C);
    // Espera evento del callback, no polling/sleep del servicio.
    await inicio;resolve();await pending;
    s.confirmarUsoLlamada({input:20,output:10});
    for(let i=0;i<2;i++){await s.enviarConReserva(async()=>{},900);s.confirmarUsoLlamada({input:20,output:10});}
    await expect(s.enviarConReserva(async()=>{},900)).rejects.toBeInstanceOf(CuotaIndisponible17C);
  });
  test('commit de ampliación fallido impide transporte',async()=>{
    const s=create();await s.reservar('fixture-uno');await s.enviarConReserva(async()=>{},2100);s.confirmarUsoLlamada({input:2000,output:400});
    failCommit=true;const send=jest.fn(async()=>{});await expect(s.enviarConReserva(send,2100)).rejects.toThrow();expect(send).not.toHaveBeenCalled();
    await s.finalizar({estado:'INCIERTA'});expect((await s.diagnosticoReserva())?.estado).toBe('INCIERTA');
  });
  test('día original retenido al ampliar y finalizar, rate conserva máximo',async()=>{
    const s=create();await s.reservar('fixture-uno');await s.enviarConReserva(async()=>{},2100);s.confirmarUsoLlamada({input:2000,output:400});
    await client.query(`UPDATE pg_temp.asistente_tokens_dia_local SET "diaUTC"="diaUTC"-1`);
    await client.query(`UPDATE pg_temp.asistente_reservas_local SET "diaUTC"="diaUTC"-1`);
    await s.enviarConReserva(async()=>{},2100);s.confirmarUsoLlamada({input:20,output:10});await s.finalizar({estado:'FINALIZADA',input:2020,output:410});
    expect((await client.query(`SELECT tokens FROM pg_temp.asistente_tokens_dia_local WHERE ambito='USUARIO'`)).rows[0].tokens).toBe('2430');
    expect((await s.diagnosticoReserva())?.reservados).toBe(5000);
  });
});
