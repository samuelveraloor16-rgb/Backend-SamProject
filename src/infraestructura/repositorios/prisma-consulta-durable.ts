import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import type { BaseCuota17C, TransaccionCuota17C } from './prisma-cuota-asistente-17c';
import { CuotaAgotada17C } from '../../dominio/puertos/cuota-asistente-17c.port';
import { liberarReservasExpiradas } from './prisma-cuota-reservas';

import { ConflictoConsulta,ConsultaDurableIndisponible,type VentanaConsulta,type PeticionDurable,type ConsultaDurablePort } from '../../dominio/puertos/consulta-durable.port';
export { ConflictoConsulta,ConsultaDurableIndisponible,type VentanaConsulta,type PeticionDurable } from '../../dominio/puertos/consulta-durable.port';
const opciones = { maxWait: 1000, timeout: 5000, isolationLevel: 'ReadCommitted' } as const;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export function validarClaveConsulta(s: unknown): string {
  if (typeof s !== 'string' || !uuid.test(s)) throw new ConflictoConsulta(); return s;
}
export function validarZonaUsuario(s: unknown): string {
  if (typeof s !== 'string' || s.length > 100 || !/^(?:UTC|[A-Za-z_]+(?:\/[A-Za-z0-9_+.-]+)+)$/.test(s)) throw new ConflictoConsulta();
  try { return new Intl.DateTimeFormat('en', { timeZone: s }).resolvedOptions().timeZone; }
  catch { throw new ConflictoConsulta(); }
}
async function bloquear(tx: TransaccionCuota17C) {
  await tx.$executeRaw(Prisma.sql`SET LOCAL lock_timeout='1000ms'`);
  await tx.$executeRaw(Prisma.sql`SET LOCAL statement_timeout='3000ms'`);
  await tx.$executeRaw(Prisma.sql`SET LOCAL synchronous_commit=on`);
  // Mismo orden que el ledger anterior: el despliegue no puede regalar cuota por coexistencia.
  await tx.$executeRaw(Prisma.sql`LOCK TABLE cuotas_asistente_diarias IN SHARE ROW EXCLUSIVE MODE`);
  await tx.$executeRaw(Prisma.sql`LOCK TABLE asistente_ventanas, asistente_peticiones IN SHARE ROW EXCLUSIVE MODE`);
}
async function reloj(tx: TransaccionCuota17C): Promise<Date> {
  const [r] = await tx.$queryRaw<Array<{ ahora: Date }>>(Prisma.sql`SELECT clock_timestamp() AS ahora`);
  if (!(r?.ahora instanceof Date)) throw new ConsultaDurableIndisponible(); return r.ahora;
}
export class PrismaConsultaDurable implements ConsultaDurablePort {
  constructor(private readonly db: BaseCuota17C) {}
  private async tx<T>(fn: (tx: TransaccionCuota17C) => Promise<T>): Promise<T> {
    try { return await this.db.$transaction(async tx => { await bloquear(tx); return fn(tx); }, opciones); }
    catch (e) { if (e instanceof ConflictoConsulta || e instanceof CuotaAgotada17C) throw e; throw new ConsultaDurableIndisponible(); }
  }
  async zona(usuario: string): Promise<string> {
    return this.tx(async tx => this.zonaTx(tx, usuario));
  }
  private async zonaTx(tx: TransaccionCuota17C, usuario: string) {
    const rows = await tx.$queryRaw<Array<{ zona: string }>>(Prisma.sql`SELECT zona FROM preferencias_zona_usuario WHERE "usuarioId"=${usuario}`);
    const zona = rows.length ? validarZonaUsuario(rows[0]!.zona) : 'UTC';
    // Valida mediante lookup timezone nativo, sin materializar miles de zonas bajo el lock.
    await tx.$queryRaw(Prisma.sql`SELECT timezone(${zona},TIMESTAMPTZ '2000-01-01 00:00:00+00')`);
    return zona;
  }
  async configurarZona(usuario: string, zona: string) {
    zona = validarZonaUsuario(zona);
    return this.tx(async tx => {
      await tx.$queryRaw(Prisma.sql`SELECT timezone(${zona},TIMESTAMPTZ '2000-01-01 00:00:00+00')`);
      await tx.$executeRaw(Prisma.sql`INSERT INTO preferencias_zona_usuario("usuarioId",zona) VALUES(${usuario},${zona})
        ON CONFLICT("usuarioId") DO UPDATE SET zona=EXCLUDED.zona`);
      const [v] = await tx.$queryRaw<VentanaConsulta[]>(Prisma.sql`SELECT * FROM asistente_ventanas WHERE "usuarioId"=${usuario} ORDER BY fin DESC LIMIT 1`);
      const ahora=await reloj(tx);
      if(v&&ahora>=v.fin){const actual=await this.ventana(tx,usuario,ahora);return{zonaSolicitada:zona,zonaEfectiva:actual.zona,aplicaDesde:actual.inicio.toISOString()};}
      return { zonaSolicitada: zona, zonaEfectiva: v?.zona ?? zona, aplicaDesde: v?.fin.toISOString() ?? null };
    });
  }
  private async ventana(tx: TransaccionCuota17C, usuario: string, ahora: Date): Promise<VentanaConsulta> {
    const [anterior] = await tx.$queryRaw<VentanaConsulta[]>(Prisma.sql`SELECT id,inicio,fin,zona,consumidas FROM asistente_ventanas
      WHERE "usuarioId"=${usuario} ORDER BY fin DESC LIMIT 1 FOR UPDATE`);
    if (anterior && ahora < anterior.inicio) throw new ConsultaDurableIndisponible();
    if (anterior && ahora < anterior.fin) return anterior;
    if(!anterior){
      await tx.$executeRaw(Prisma.sql`LOCK TABLE cuotas_asistente_reservas IN SHARE ROW EXCLUSIVE MODE`);
      await liberarReservasExpiradas(tx,usuario,ahora.toISOString().slice(0,10));
    }
    const zona = await this.zonaTx(tx, usuario);
    const [v] = await tx.$queryRaw<Array<{ inicio: Date; fin: Date; heredadas: number }>>(Prisma.sql`
      WITH r AS (SELECT ${ahora}::timestamptz t), fechas AS (
        SELECT date_trunc('day',t AT TIME ZONE ${zona}) AT TIME ZONE ${zona} inicio,
          (((t AT TIME ZONE ${zona})::date+1)::timestamp AT TIME ZONE ${zona}) siguiente,
          (((t AT TIME ZONE ${anterior?.zona ?? 'UTC'})::date+1)::timestamp AT TIME ZONE ${anterior?.zona ?? 'UTC'}) previa,
          (((t AT TIME ZONE 'UTC')::date+1)::timestamp AT TIME ZONE 'UTC') utc FROM r)
      SELECT GREATEST(inicio,${anterior?.fin ?? new Date(0)}::timestamptz) inicio,
        GREATEST(siguiente,CASE WHEN ${!!anterior && anterior.zona !== zona} THEN previa ELSE siguiente END,
          CASE WHEN ${!anterior} AND COALESCE((SELECT consumidas FROM cuotas_asistente_diarias
            WHERE "usuarioId"=${usuario} AND "diaUTC"=(${ahora}::timestamptz AT TIME ZONE 'UTC')::date),0)>0 THEN utc ELSE siguiente END) fin,
        CASE WHEN ${!anterior} THEN LEAST(10,COALESCE((SELECT consumidas FROM cuotas_asistente_diarias
          WHERE "usuarioId"=${usuario} AND "diaUTC"=(${ahora}::timestamptz AT TIME ZONE 'UTC')::date),0)) ELSE 0 END::int heredadas FROM fechas`);
    if (!v || v.fin <= ahora || v.fin <= v.inicio) throw new ConsultaDurableIndisponible();
    const id = randomUUID();
    await tx.$executeRaw(Prisma.sql`INSERT INTO asistente_ventanas(id,"usuarioId",inicio,fin,zona,consumidas,heredadas)
      VALUES(${id}::uuid,${usuario},${v.inicio},${v.fin},${zona},${v.heredadas},${v.heredadas})`);
    return { id, inicio: v.inicio, fin: v.fin, zona, consumidas: v.heredadas };
  }
  private async recuperar(tx: TransaccionCuota17C, ventana: string, ahora: Date) {
    const r = await tx.$queryRaw<Array<{ clave: string }>>(Prisma.sql`UPDATE asistente_peticiones SET estado='LIBERADA'
      WHERE ventana=${ventana}::uuid AND estado='RESERVADA' AND "venceEn"<=${ahora} RETURNING clave::text`);
    if (r.length) await tx.$executeRaw(Prisma.sql`UPDATE asistente_ventanas SET consumidas=consumidas-${r.length} WHERE id=${ventana}::uuid`);
    return r.length;
  }
  async buscar(usuario: string, clave: string, huella: string): Promise<PeticionDurable | null> {
    validarClaveConsulta(clave);
    return this.tx(async tx => {
      const [r] = await tx.$queryRaw<PeticionDurable[]>(Prisma.sql`SELECT clave::text,huella,ventana::text,generacion::text,estado,contexto,resultado,"venceEn"
        FROM asistente_peticiones WHERE "usuarioId"=${usuario} AND clave=${clave}::uuid`);
      if (r && r.huella !== huella) throw new ConflictoConsulta(); return r ?? null;
    });
  }
  async gratuita(usuario:string,clave:string,huella:string,contexto:unknown,resultado:unknown){
    validarClaveConsulta(clave);
    return this.tx(async tx=>{
      const [r]=await tx.$queryRaw<PeticionDurable[]>(Prisma.sql`SELECT clave::text,huella,ventana::text,generacion::text,estado,contexto,resultado,"venceEn"
        FROM asistente_peticiones WHERE "usuarioId"=${usuario} AND clave=${clave}::uuid FOR UPDATE`);
      if(r&&r.huella!==huella)throw new ConflictoConsulta();
      if(r?.estado==='CONFIRMADA')return{pendiente:false as const,resultado:r.resultado,repetida:true};
      const ahora=await reloj(tx);
      if(r?.estado==='RESERVADA'&&r.venceEn>ahora)return{pendiente:true as const,retryAfterSegundos:1};
      if(r?.estado==='RESERVADA')await this.recuperar(tx,r.ventana,ahora);
      const v=await this.ventana(tx,usuario,ahora);
      await tx.$executeRaw(Prisma.sql`INSERT INTO asistente_peticiones("usuarioId",clave,huella,ventana,generacion,estado,"venceEn",contexto,resultado)
        VALUES(${usuario},${clave}::uuid,${huella},${v.id}::uuid,${randomUUID()}::uuid,'CONFIRMADA',${ahora},${JSON.stringify(contexto)}::jsonb,${JSON.stringify(resultado)}::jsonb)
        ON CONFLICT("usuarioId",clave) DO UPDATE SET estado='CONFIRMADA',resultado=EXCLUDED.resultado,contexto=EXCLUDED.contexto`);
      return{pendiente:false as const,resultado,repetida:false};
    });
  }
  async iniciar(usuario: string, clave: string, huella: string, contexto: unknown):Promise<PeticionDurable | (Omit<PeticionDurable,'estado'> & {estado:'NUEVA'})> {
    validarClaveConsulta(clave); if (!/^[a-f0-9]{64}$/.test(huella) || !usuario) throw new ConflictoConsulta();
    return this.tx(async tx => {
      const ahora = await reloj(tx);
      const [r] = await tx.$queryRaw<PeticionDurable[]>(Prisma.sql`SELECT clave::text,huella,ventana::text,generacion::text,estado,contexto,resultado,"venceEn"
        FROM asistente_peticiones WHERE "usuarioId"=${usuario} AND clave=${clave}::uuid FOR UPDATE`);
      if (r && r.huella !== huella) throw new ConflictoConsulta();
      if (r?.estado === 'CONFIRMADA' || r?.estado === 'RESERVADA' && r.venceEn > ahora) return r;
      if (r && JSON.stringify(r.contexto) !== JSON.stringify(contexto)) {
        // jsonb no conserva orden de claves: comparar estructura estable, no serialización arbitraria.
        const ordenar = (x: unknown): unknown => Array.isArray(x) ? x.map(ordenar) : x && typeof x === 'object'
          ? Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,ordenar(v)])) : x;
        if (JSON.stringify(ordenar(r.contexto)) !== JSON.stringify(ordenar(contexto))) throw new ConflictoConsulta();
      }
      if (r?.estado === 'RESERVADA') await this.recuperar(tx, r.ventana, ahora);
      const v = await this.ventana(tx, usuario, ahora); v.consumidas -= await this.recuperar(tx, v.id, ahora);
      if (v.consumidas >= 10) throw new CuotaAgotada17C(Math.max(1, Math.ceil((+v.fin - +ahora) / 1000)));
      const generacion = randomUUID(), vence = new Date(+ahora + 30000);
      const ctx = r?.contexto ?? contexto;
      await tx.$executeRaw(Prisma.sql`UPDATE asistente_ventanas SET consumidas=consumidas+1 WHERE id=${v.id}::uuid`);
      await tx.$executeRaw(Prisma.sql`INSERT INTO asistente_peticiones("usuarioId",clave,huella,ventana,generacion,estado,"venceEn",contexto)
        VALUES(${usuario},${clave}::uuid,${huella},${v.id}::uuid,${generacion}::uuid,'RESERVADA',${vence},${JSON.stringify(ctx)}::jsonb)
        ON CONFLICT("usuarioId",clave) DO UPDATE SET ventana=EXCLUDED.ventana,generacion=EXCLUDED.generacion,estado='RESERVADA',"venceEn"=EXCLUDED."venceEn"`);
      return { clave, huella, ventana: v.id, generacion, estado: 'NUEVA' as const, contexto: ctx, resultado: null, venceEn: vence };
    });
  }
  async liberar(usuario: string, r: Pick<PeticionDurable, 'clave' | 'generacion'>): Promise<void> {
    await this.tx(async tx => {
      const rows = await tx.$queryRaw<Array<{ ventana: string }>>(Prisma.sql`UPDATE asistente_peticiones SET estado='LIBERADA'
        WHERE "usuarioId"=${usuario} AND clave=${r.clave}::uuid AND generacion=${r.generacion}::uuid AND estado='RESERVADA' RETURNING ventana::text`);
      if (rows[0]) await tx.$executeRaw(Prisma.sql`UPDATE asistente_ventanas SET consumidas=consumidas-1 WHERE id=${rows[0].ventana}::uuid`);
    });
  }
  async confirmar(usuario: string, r: Pick<PeticionDurable, 'clave' | 'generacion'>, resultado: unknown,
    sesion?: { id: string; revision: number; alcance: unknown }, evidencia?: unknown): Promise<void> {
    await this.tx(async tx => {
      const rows = await tx.$queryRaw<Array<{ ventana: string }>>(Prisma.sql`UPDATE asistente_peticiones SET estado='CONFIRMADA',resultado=${JSON.stringify(resultado)}::jsonb,
        contexto=contexto || jsonb_build_object('evidencia',${JSON.stringify(evidencia ?? null)}::jsonb)
        WHERE "usuarioId"=${usuario} AND clave=${r.clave}::uuid AND generacion=${r.generacion}::uuid AND estado='RESERVADA'
          AND "venceEn">clock_timestamp() RETURNING ventana::text`);
      if (rows.length !== 1) throw new ConsultaDurableIndisponible();
      if (sesion) {
        const n = sesion.revision === 0 ? await tx.$executeRaw(Prisma.sql`INSERT INTO asistente_conversaciones("usuarioId",id,revision,alcance)
          VALUES(${usuario},${sesion.id}::uuid,1,${JSON.stringify(sesion.alcance)}::jsonb) ON CONFLICT DO NOTHING`) :
          await tx.$executeRaw(Prisma.sql`UPDATE asistente_conversaciones SET revision=revision+1,alcance=${JSON.stringify(sesion.alcance)}::jsonb,"actualizadaEn"=clock_timestamp()
            WHERE "usuarioId"=${usuario} AND id=${sesion.id}::uuid AND revision=${sesion.revision}
              AND "actualizadaEn">clock_timestamp()-interval '24 hours'`);
        if (n !== 1) throw new ConflictoConsulta();
      }
    });
  }
  async sesion(usuario: string, id: string): Promise<{ alcance: unknown; revision: number } | null> {
    validarClaveConsulta(id);
    return this.tx(async tx => {
      const [s] = await tx.$queryRaw<Array<{ alcance: unknown; revision: number }>>(Prisma.sql`SELECT alcance,revision FROM asistente_conversaciones
        WHERE "usuarioId"=${usuario} AND id=${id}::uuid AND "actualizadaEn">clock_timestamp()-interval '24 hours'`);
      return s ?? null;
    });
  }
  async historial(usuario: string, id: string, antes = 2147483647) {
    validarClaveConsulta(id);
    return this.tx(async tx => tx.$queryRaw<Array<{ pregunta: string; resultado: unknown; evidencia: unknown }>>(Prisma.sql`
      SELECT contexto->>'pregunta' pregunta,resultado,contexto->'evidencia' evidencia FROM asistente_peticiones
      WHERE "usuarioId"=${usuario} AND estado='CONFIRMADA' AND contexto->>'conversacionId'=${id}
        AND (resultado->>'turno')::int < ${antes}
      ORDER BY (resultado->>'turno')::int DESC LIMIT 21`));
  }
  async consumo(usuario: string) {
    return this.tx(async tx => {
      const ahora = await reloj(tx), v = await this.ventana(tx, usuario, ahora);
      v.consumidas -= await this.recuperar(tx, v.id, ahora);
      return { limite: 10, consumidas: v.consumidas, saldo: 10 - v.consumidas, zona: v.zona,
        inicio: v.inicio.toISOString(), refillEn: v.fin.toISOString(), retryAfterSegundos: Math.max(1, Math.ceil((+v.fin - +ahora) / 1000)) };
    });
  }
}
