import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { CuotaAgotada17C, CuotaIndisponible17C, type CuotaAsistente17CPort } from '../../dominio/puertos/cuota-asistente-17c.port';
import { validarLimitesLocal, type LimitesConsumoLocal } from '../../aplicacion/asistente/politica-local-consumo';
import { lockCuota17C, reservaCuotaSql17C, type BaseCuota17C, type TransaccionCuota17C } from './prisma-cuota-asistente-17c';
import { liberarReservasExpiradas } from './prisma-cuota-reservas';
import { PrismaConsultaDurable } from './prisma-consulta-durable';
import type { LimitesCuentaGroq } from '../ia/config-groq';
import { disponibilidadGroqLocal, motivosCuentaGroq } from './disponibilidad-groq-local';
import { diagnosticoDisponibilidadAsistente } from '../../aplicacion/asistente/diagnostico-disponibilidad';

const opciones = { maxWait: 1000, timeout: 3000, isolationLevel: 'ReadCommitted' } as const;
async function bloquear(tx: TransaccionCuota17C) {
  await tx.$executeRaw(Prisma.sql`SET LOCAL lock_timeout = '1000ms'`);
  await tx.$executeRaw(Prisma.sql`SET LOCAL statement_timeout = '2000ms'`);
  await tx.$executeRaw(Prisma.sql`SET LOCAL synchronous_commit = on`);
  await tx.$executeRaw(lockCuota17C);
  await tx.$executeRaw(Prisma.sql`LOCK TABLE "asistente_tokens_dia_local", "asistente_reservas_local" IN SHARE ROW EXCLUSIVE MODE`);
}
interface Ventana { dia: string; refill: string; retry: number; instante: Date }
async function ventana(tx: TransaccionCuota17C): Promise<Ventana> {
  const rows = await tx.$queryRaw<Ventana[]>(Prisma.sql`WITH r AS (SELECT clock_timestamp() AS t)
    SELECT t AS instante, (t AT TIME ZONE 'UTC')::date::text AS dia,
      to_char(((t AT TIME ZONE 'UTC')::date + 1), 'YYYY-MM-DD') || 'T00:00:00.000Z' AS refill,
      GREATEST(1,CEIL(EXTRACT(EPOCH FROM ((((t AT TIME ZONE 'UTC')::date + 1)::timestamp AT TIME ZONE 'UTC')-t))))::int AS retry FROM r`);
  if (rows.length !== 1) throw new CuotaIndisponible17C(); return rows[0]!;
}

/** Configuración durable compartida, leída después del lock global de admisión.
 * La operación administrativa que la modifique debe tomar los mismos locks. */
async function cuarentena(tx: TransaccionCuota17C): Promise<number> {
  const r = await tx.$queryRaw<Array<{ segundos: number }>>(Prisma.sql`
    SELECT "cuarentenaSegundos" AS segundos FROM "asistente_politica_groq" WHERE id=1`);
  const n = r[0]?.segundos;
  if (r.length !== 1 || !Number.isSafeInteger(n) || n! < 300 || n! > 86400) throw new CuotaIndisponible17C();
  return n!;
}

/** El último inicio posible está acotado por creadaEn+15s (fencing existente).
 * No afirma que el proveedor haya finalizado; fechas imposibles fallan cerrado. */
function inciertaEn(ahora: Date, segundos: number): Prisma.Sql {
  return Prisma.sql`("ejecucionPendiente" AND ("creadaEn" IS NULL OR NOT isfinite("creadaEn") OR
    "creadaEn" + interval '15 seconds' + ${segundos} * interval '1 second' > ${ahora}::timestamptz))`;
}

/** Instancia POR operación. Cuota17C + reserva inicial atómicas. Legacy3caps o Groq
 * porLlamada: primer cap y ampliaciones commit-before-egress con usage válido. */
export class PrismaPresupuestoLocal implements CuotaAsistente17CPort {
  private id?: string;
  private usuario?: string;
  private envioIniciado = false;
  private deadline = 0;
  private envios = 0;
  private llamadaEnCurso = false;
  private usosConfirmados = 0;
  private inputConfirmado = 0;
  private outputConfirmado = 0;
  private reserva: number;
  constructor(private readonly db: BaseCuota17C, private readonly limites: LimitesConsumoLocal,
    private readonly preparacion?: { cuentaGroq: LimitesCuentaGroq; maxRoundtrips: number; deadlineMs: number; porLlamada?: boolean; egresoDisponible?: () => boolean; verificarConsentimiento?: (tx:TransaccionCuota17C, usuarioId:string)=>Promise<void>; observarAmpliacion?: (etapa: 'AMPLIACION_TPM' | 'AMPLIACION_TPD' | 'AMPLIACION_OTRO_LIMITE' | 'AMPLIACION_SALDO')=>void },
    private readonly cuotaExterna?: 'CUOTA_EXTERNA') {
    this.reserva = validarLimitesLocal(limites);
    if (preparacion?.porLlamada) this.reserva = limites.inputPorLlamada + limites.outputPorLlamada;
    if (preparacion && (!Object.values(preparacion.cuentaGroq).every(n => Number.isSafeInteger(n) && n > 0) ||
      !Number.isInteger(preparacion.maxRoundtrips) || preparacion.maxRoundtrips < 1 || preparacion.maxRoundtrips > 3 ||
      !Number.isInteger(preparacion.deadlineMs) || preparacion.deadlineMs < 1 || preparacion.deadlineMs > 15000)) throw new CuotaIndisponible17C();
  }
  /** Llamar inmediatamente antes de cualquier intento de egreso, incluso si luego falla. */
  marcarEnvio(): void {
    if (!this.id || !this.usuario) throw new CuotaIndisponible17C();
    // Groq solo puede salir por enviarConReserva: marcar un booleano no es fencing.
    if (this.preparacion) throw new CuotaIndisponible17C();
    this.envioIniciado = true;
  }
  /** El callback debe iniciar el transporte SIN await, retries ni trabajo diferido.
   * La DB vuelve a comprobar estado y lease bajo lock; el reloj monotónico arranca
   * ANTES de reservar, por lo que un proceso/commit retrasado nunca extiende el lease.
   * No se mantiene la transacción esperando respuesta de red.
   */
  async enviarConReserva<T>(iniciar: (vigente: () => void) => Promise<T>, entradaReservada?: number): Promise<T> {
    if (!this.preparacion?.porLlamada) return this.enviarReservado(iniciar, entradaReservada);
    if (this.llamadaEnCurso) throw new CuotaIndisponible17C();
    this.llamadaEnCurso = true;
    try { return await this.enviarReservado(iniciar, entradaReservada); }
    finally { this.llamadaEnCurso = false; }
  }
  private async enviarReservado<T>(iniciar: (vigente: () => void) => Promise<T>, entradaReservada?: number): Promise<T> {
    if (!this.preparacion || !this.id || !this.usuario) throw new CuotaIndisponible17C();
    const vigente = () => {
      if (performance.now() >= this.deadline) throw new CuotaIndisponible17C();
    };
    vigente();
    if (this.preparacion.porLlamada) {
      if (!Number.isSafeInteger(entradaReservada) || entradaReservada! < 1 || entradaReservada! > this.limites.inputPorLlamada) throw new CuotaIndisponible17C();
      // Ampliación COMMIT antes del transporte. No se reembolsa uso de turnos previos.
      // Un COMMIT incierto de ampliación NO permite iniciar otra llamada.
      await this.ampliar(entradaReservada! + this.limites.outputPorLlamada);
      vigente();
    }
    const salida = await this.db.$transaction(async tx => {
      await bloquear(tx);
      const rows = await tx.$queryRaw<Array<{ vigente: boolean }>>(Prisma.sql`
        SELECT ("estado"='RESERVADA' AND clock_timestamp()<"creadaEn" + ${this.preparacion!.deadlineMs} * interval '1 millisecond') AS vigente
        FROM "asistente_reservas_local" WHERE "id"=${this.id}::uuid AND "usuarioId"=${this.usuario}`);
      vigente();
      if (rows.length !== 1 || !rows[0]!.vigente || this.envios >= this.preparacion!.maxRoundtrips) throw new CuotaIndisponible17C();
      await this.preparacion!.verificarConsentimiento?.(tx,this.usuario!);
      vigente();
      this.envios++; this.envioIniciado = true;
      const respuesta = iniciar(vigente); // Sin await entre fencing y creación de request.
      // Evita rechazo no observado si COMMIT falla después de iniciar transporte.
      void respuesta.catch(() => undefined);
      return { respuesta };
    }, opciones);
    return salida.respuesta;
  }
  private async ampliar(siguiente: number): Promise<void> {
    await this.db.$transaction(async tx => {
      await bloquear(tx); const v = await ventana(tx); const segundos = await cuarentena(tx);
      const rows = await tx.$queryRaw<Array<{ tokens: bigint; dia: string; vigente: boolean }>>(Prisma.sql`
        SELECT tokens,"diaUTC"::text dia, (estado='RESERVADA' AND clock_timestamp()<"creadaEn"+interval '15 seconds') vigente
        FROM asistente_reservas_local WHERE id=${this.id}::uuid AND "usuarioId"=${this.usuario}`);
      const r = rows[0];
      if (!r?.vigente || performance.now() >= this.deadline || this.envios >= this.preparacion!.maxRoundtrips) throw new CuotaIndisponible17C();
      if(this.envios!==this.usosConfirmados) throw new CuotaIndisponible17C();
      // Reutiliza margen sobrante SOLO tras usage válido. Nunca devuelve dinero/tokens
      // a las bolsas antes de liquidar: retiene max(reserva previa, usage+próxima cota).
      const delta = Math.max(0, this.inputConfirmado + this.outputConfirmado + siguiente - Number(r.tokens));
      const rates = await tx.$queryRaw<Array<{ minuto: bigint; dia: bigint; requestsMinuto:number; requestsDia:number; inciertas:number; activas:number }>>(Prisma.sql`
        SELECT COALESCE(sum(tokens) FILTER(WHERE "creadaEn">${v.instante}::timestamptz-interval '75 seconds'),0)::bigint minuto,
        COALESCE(sum(tokens) FILTER(WHERE "creadaEn">${v.instante}::timestamptz-interval '24 hours 15 seconds'),0)::bigint dia,
        (3*count(*) FILTER(WHERE "creadaEn">${v.instante}::timestamptz-interval '75 seconds'))::int AS "requestsMinuto",
        (3*count(*) FILTER(WHERE "creadaEn">${v.instante}::timestamptz-interval '24 hours 15 seconds'))::int AS "requestsDia",
        count(*) FILTER(WHERE (estado='INCIERTA' AND ${inciertaEn(v.instante, segundos)}) OR "noAdmitirAntes">${v.instante}::timestamptz)::int inciertas,
        count(*) FILTER(WHERE estado='RESERVADA')::int activas FROM asistente_reservas_local`);
      const l = this.preparacion!.cuentaGroq; const rate = rates[0]!;
      if (Number(rate.minuto)+delta>l.tpm) { this.preparacion?.observarAmpliacion?.('AMPLIACION_TPM'); throw new CuotaIndisponible17C(); }
      if (Number(rate.dia)+delta>l.tpd) { this.preparacion?.observarAmpliacion?.('AMPLIACION_TPD'); throw new CuotaIndisponible17C(); }
      if (rate.inciertas>0 || rate.activas>l.maxConcurrency || rate.requestsMinuto>l.rpm || rate.requestsDia>l.rpd ||
        (l.itpm !== undefined && Number(rate.minuto)+delta>l.itpm) || (l.otpm !== undefined && Number(rate.minuto)+delta>l.otpm)) { this.preparacion?.observarAmpliacion?.('AMPLIACION_OTRO_LIMITE'); throw new CuotaIndisponible17C(); }
      // Commit previo al siguiente req.end: incluso si el proceso cae después
      // de despachar, jamás queda registrada como terminal la llamada anterior.
      await tx.$executeRaw(Prisma.sql`UPDATE asistente_reservas_local SET "ejecucionPendiente"=true WHERE id=${this.id}::uuid AND "usuarioId"=${this.usuario} AND estado='RESERVADA'`);
      if (!delta) return;
      const balances = await tx.$queryRaw<Array<{ ambito: string; tokens: bigint }>>(Prisma.sql`
        SELECT ambito,tokens FROM asistente_tokens_dia_local WHERE "diaUTC"=${r.dia}::date AND
        ((ambito='USUARIO' AND clave=${this.usuario}) OR (ambito='GLOBAL' AND clave='*'))`);
      if (balances.length!==2 || balances.some(b=>Number(b.tokens)+delta>(b.ambito==='USUARIO'?this.limites.tokensUsuarioDia:this.limites.tokensGlobalDia))) { this.preparacion?.observarAmpliacion?.('AMPLIACION_SALDO'); throw new CuotaAgotada17C(v.retry); }
      await tx.$executeRaw(Prisma.sql`UPDATE asistente_tokens_dia_local SET tokens=tokens+${delta} WHERE "diaUTC"=${r.dia}::date AND
        ((ambito='USUARIO' AND clave=${this.usuario}) OR (ambito='GLOBAL' AND clave='*'))`);
      await tx.$executeRaw(Prisma.sql`UPDATE asistente_reservas_local SET tokens=tokens+${delta} WHERE id=${this.id}::uuid`);
    }, opciones);
    // Releer después de COMMIT: ningún valor supuesto autoriza reembolso.
    const d = await this.diagnosticoReserva(); if (!d) throw new CuotaIndisponible17C(); this.reserva=d.reservados;
  }
  confirmarUsoLlamada(uso: { input: number; output: number }): void {
    if(!this.preparacion?.porLlamada || this.usosConfirmados>=this.envios ||
      !Number.isSafeInteger(uso.input) || !Number.isSafeInteger(uso.output) || uso.input<0 || uso.output<0 ||
      uso.input>this.limites.inputPorLlamada || uso.output>this.limites.outputPorLlamada ||
      this.inputConfirmado+this.outputConfirmado+uso.input+uso.output>this.reserva) throw new CuotaIndisponible17C();
    this.inputConfirmado+=uso.input; this.outputConfirmado+=uso.output; this.usosConfirmados++;
  }
  /** Solo tras respuesta HTTP completa. No implica usage ni devolución. */
  async confirmarRespuestaTerminal(restriccionSegundos?: number | null): Promise<void> {
    if (!this.preparacion?.porLlamada || !this.id || !this.usuario || !this.llamadaEnCurso) throw new CuotaIndisponible17C();
    if (restriccionSegundos !== undefined && restriccionSegundos !== null && (!Number.isSafeInteger(restriccionSegundos) || restriccionSegundos < 1 || restriccionSegundos > 86400)) throw new CuotaIndisponible17C();
    await this.db.$transaction(async tx => {
      await bloquear(tx);
      const hasta = restriccionSegundos === undefined ? Prisma.sql`"noAdmitirAntes"` : restriccionSegundos === null ? Prisma.sql`'infinity'::timestamptz` : Prisma.sql`GREATEST(COALESCE("noAdmitirAntes",'-infinity'::timestamptz),clock_timestamp()+${restriccionSegundos} * interval '1 second')`;
      const n = await tx.$executeRaw(Prisma.sql`UPDATE asistente_reservas_local SET "ejecucionPendiente"=false, "noAdmitirAntes"=${hasta}
        WHERE id=${this.id}::uuid AND "usuarioId"=${this.usuario} AND estado='RESERVADA'`);
      if (n !== 1) throw new CuotaIndisponible17C();
    }, opciones);
  }
  async reservar(usuarioId: string): Promise<void> {
    if (this.id || !usuarioId) throw new CuotaIndisponible17C();
    if(this.cuotaExterna&&this.limites.consultasDia<10){
      const comun=await new PrismaConsultaDurable(this.db).consumo(usuarioId);
      // La unidad de ESTA petición ya está reservada por la frontera común.
      if(comun.consumidas>this.limites.consultasDia)throw new CuotaAgotada17C(comun.retryAfterSegundos);
    }
    // Guardar antes del commit: un fallo incierto no debe reutilizar esta instancia.
    this.id = randomUUID(); this.usuario = usuarioId;
    this.deadline = performance.now() + (this.preparacion?.deadlineMs ?? 15000);
    try {
      await this.db.$transaction(async tx => {
        await bloquear(tx); await this.preparacion?.verificarConsentimiento?.(tx,usuarioId); const v = await ventana(tx);
        if (this.preparacion) {
          const segundos = await cuarentena(tx);
          // Recuperación conservadora durable: NO liquidar ni devolver tokens.
          // Estado auditable, usage permanece NULL; el día presupuestario no cambia.
          await tx.$executeRaw(Prisma.sql`UPDATE "asistente_reservas_local" SET "estado"='INCIERTA'
            WHERE "estado"='RESERVADA' AND "creadaEn"<=${v.instante}::timestamptz-interval '15 seconds'`);
          // Mismos locks y MISMO commit que cuota/tokens: admisión multinstancia antes de egreso.
          // Reserva 3 requests y todos los tokens por consulta; ventanas deslizantes conservadoras.
          const filas = await tx.$queryRaw<Array<{ minuto: number; dia: number; tokensMinuto: bigint; tokensDia: bigint; activas: number; inciertas: number }>>(Prisma.sql`
            SELECT count(*) FILTER (WHERE "creadaEn">${v.instante}::timestamptz-interval '75 seconds')::int AS minuto,
              count(*) FILTER (WHERE "creadaEn">${v.instante}::timestamptz-interval '24 hours 15 seconds')::int AS dia,
              COALESCE(sum("tokens") FILTER (WHERE "creadaEn">${v.instante}::timestamptz-interval '75 seconds'),0)::bigint AS "tokensMinuto",
              COALESCE(sum("tokens") FILTER (WHERE "creadaEn">${v.instante}::timestamptz-interval '24 hours 15 seconds'),0)::bigint AS "tokensDia",
              count(*) FILTER (WHERE "estado"='RESERVADA')::int AS activas,
              count(*) FILTER (WHERE ("estado"='INCIERTA' AND ${inciertaEn(v.instante, segundos)}) OR "noAdmitirAntes">${v.instante}::timestamptz)::int AS inciertas FROM "asistente_reservas_local"`);
          const r = filas[0]; const l = this.preparacion.cuentaGroq;
          // La cuarentena libera solo exclusión local, nunca acredita fin remoto ni usage.
          if (!r || r.inciertas > 0 || r.activas >= l.maxConcurrency || (r.minuto + 1) * 3 > l.rpm ||
            (r.dia + 1) * 3 > l.rpd || Number(r.tokensMinuto) + this.reserva > l.tpm ||
            Number(r.tokensDia) + this.reserva > l.tpd ||
            (l.itpm !== undefined && Number(r.tokensMinuto) + this.reserva > l.itpm) ||
            (l.otpm !== undefined && Number(r.tokensMinuto) + this.reserva > l.otpm)) throw new CuotaIndisponible17C();
        }
        const rows = await tx.$queryRaw<Array<{ ambito: string; tokens: bigint }>>(Prisma.sql`
          SELECT "ambito", "tokens" FROM "asistente_tokens_dia_local"
          WHERE "diaUTC" = ${v.dia}::date AND (("ambito"='USUARIO' AND "clave"=${usuarioId}) OR ("ambito"='GLOBAL' AND "clave"='*'))`);
        const usado = (a: string) => Number(rows.find(r => r.ambito === a)?.tokens ?? 0);
        if (usado('USUARIO') + this.reserva > this.limites.tokensUsuarioDia || usado('GLOBAL') + this.reserva > this.limites.tokensGlobalDia) throw new CuotaAgotada17C(v.retry);
        if (!this.cuotaExterna) {
          const cuota = await tx.$queryRaw<Array<{ admitida: boolean; retryAfterSegundos: number }>>(reservaCuotaSql17C(usuarioId, this.limites.consultasDia, v.instante));
          if (!cuota[0]?.admitida) throw new CuotaAgotada17C(v.retry);
        }
        for (const [ambito, clave] of [['USUARIO', usuarioId], ['GLOBAL', '*']]) {
          await tx.$executeRaw(Prisma.sql`INSERT INTO "asistente_tokens_dia_local" ("ambito","clave","diaUTC","tokens")
            VALUES (${ambito},${clave},${v.dia}::date,${this.reserva})
            ON CONFLICT ("ambito","clave","diaUTC") DO UPDATE SET "tokens"="asistente_tokens_dia_local"."tokens" + ${this.reserva}`);
        }
        if (this.preparacion?.porLlamada) {
          await tx.$executeRaw(Prisma.sql`INSERT INTO "asistente_reservas_local" ("id","usuarioId","diaUTC","tokens","estado","ejecucionPendiente")
            VALUES (${this.id}::uuid,${usuarioId},${v.dia}::date,${this.reserva},'RESERVADA',false)`);
        } else {
          await tx.$executeRaw(Prisma.sql`INSERT INTO "asistente_reservas_local" ("id","usuarioId","diaUTC","tokens","estado")
            VALUES (${this.id}::uuid,${usuarioId},${v.dia}::date,${this.reserva},'RESERVADA')`);
        }
      }, opciones);
    } catch (e) { if (e instanceof CuotaAgotada17C) throw e; throw new CuotaIndisponible17C(); }
  }
  /** Uso agregado confirmado de TODAS las llamadas. Incertidumbre/error => sin devolución.
   * cancelar solo antes de cualquier envío; devuelve tokens pero NUNCA consulta17C.
   */
  async finalizar(resultado: { estado: 'FINALIZADA'; input: number; output: number } | { estado: 'INCIERTA' | 'CANCELADA' }): Promise<void> {
    if (!this.id || !this.usuario) throw new CuotaIndisponible17C();
    let total = this.reserva;
    if (resultado.estado === 'FINALIZADA') {
      if(this.preparacion?.porLlamada && (this.usosConfirmados!==this.envios || resultado.input!==this.inputConfirmado || resultado.output!==this.outputConfirmado)) throw new CuotaIndisponible17C();
      if (![resultado.input, resultado.output].every(n => Number.isSafeInteger(n) && n >= 0) || resultado.input + resultado.output > this.reserva) throw new CuotaIndisponible17C();
      total = resultado.input + resultado.output;
    } else if (resultado.estado === 'CANCELADA') {
      if (this.envioIniciado) throw new CuotaIndisponible17C();
      total = 0;
    }
    try {
      await this.db.$transaction(async tx => {
        await bloquear(tx);
        const rows = await tx.$queryRaw<Array<{ dia: string; estado: string; expirada: boolean }>>(Prisma.sql`SELECT "diaUTC"::text AS dia,"estado",
          clock_timestamp()>="creadaEn"+interval '15 seconds' AS expirada FROM "asistente_reservas_local" WHERE "id"=${this.id}::uuid AND "usuarioId"=${this.usuario}`);
        if (rows.length !== 1) throw new CuotaIndisponible17C();
        if (rows[0]!.estado !== 'RESERVADA') return; // Idempotente, nunca devolver dos veces.
        if (resultado.estado === 'CANCELADA' && this.envioIniciado) throw new CuotaIndisponible17C();
        if (this.preparacion && (rows[0]!.expirada || performance.now() >= this.deadline)) {
          await tx.$executeRaw(Prisma.sql`UPDATE "asistente_reservas_local" SET "estado"='INCIERTA' WHERE "id"=${this.id}::uuid`);
          return; // Settlement máximo conservado; no devolución por TTL/late success.
        }
        await tx.$executeRaw(Prisma.sql`UPDATE "asistente_reservas_local" SET "estado"=${resultado.estado},
          "inputReal"=${resultado.estado === 'FINALIZADA' ? resultado.input : null},
          "outputReal"=${resultado.estado === 'FINALIZADA' ? resultado.output : null} WHERE "id"=${this.id}::uuid`);
        await tx.$executeRaw(Prisma.sql`UPDATE "asistente_tokens_dia_local" SET "tokens"="tokens"-${this.reserva - total}
          WHERE "diaUTC"=${rows[0]!.dia}::date AND (("ambito"='USUARIO' AND "clave"=${this.usuario}) OR ("ambito"='GLOBAL' AND "clave"='*'))`);
      }, opciones);
    } catch { throw new CuotaIndisponible17C(); }
  }
  /** Diagnóstico privado del ensayo: solo la reserva de ESTA instancia, sin IDs. */
  async diagnosticoReserva() {
    if (!this.id || !this.usuario) return null;
    return this.db.$transaction(async tx => {
      const rows = await tx.$queryRaw<Array<{ estado: string; tokens: bigint; input: bigint | null; output: bigint | null }>>(Prisma.sql`
        SELECT "estado", "tokens", "inputReal" AS input, "outputReal" AS output
        FROM "asistente_reservas_local" WHERE "id"=${this.id}::uuid AND "usuarioId"=${this.usuario}`);
      const r = rows[0];
      return r ? { estado: r.estado, reservados: Number(r.tokens),
        input: r.input === null ? null : Number(r.input), output: r.output === null ? null : Number(r.output) } : null;
    }, opciones);
  }
  /** Lectura propia por identidad servidor; sin reserva, proveedor, tools ni detalles globales. */
  async consumo(usuarioId: string) {
    if (!usuarioId) throw new CuotaIndisponible17C();
    try {
      const consultasComunes=await new PrismaConsultaDurable(this.db).consumo(usuarioId);
      return await this.db.$transaction(async tx => {
        await bloquear(tx); const v = await ventana(tx);
        await tx.$executeRaw(Prisma.sql`LOCK TABLE "cuotas_asistente_reservas" IN SHARE ROW EXCLUSIVE MODE`);
        await liberarReservasExpiradas(tx, usuarioId, v.dia);
        const rows = await tx.$queryRaw<Array<{ consultas: number; usuario: bigint; global: bigint; inciertas: number; confirmados: bigint }>>(Prisma.sql`
          SELECT COALESCE((SELECT "consumidas" FROM "cuotas_asistente_diarias" WHERE "usuarioId"=${usuarioId} AND "diaUTC"=${v.dia}::date),0)::int AS consultas,
            COALESCE((SELECT "tokens" FROM "asistente_tokens_dia_local" WHERE "ambito"='USUARIO' AND "clave"=${usuarioId} AND "diaUTC"=${v.dia}::date),0)::bigint AS usuario,
            COALESCE((SELECT "tokens" FROM "asistente_tokens_dia_local" WHERE "ambito"='GLOBAL' AND "clave"='*' AND "diaUTC"=${v.dia}::date),0)::bigint AS global,
            (SELECT count(*) FROM "asistente_reservas_local" WHERE "usuarioId"=${usuarioId} AND "diaUTC"=${v.dia}::date AND "estado" IN ('RESERVADA','INCIERTA'))::int AS inciertas,
            COALESCE((SELECT sum("inputReal"+"outputReal") FROM "asistente_reservas_local" WHERE "usuarioId"=${usuarioId} AND "diaUTC"=${v.dia}::date AND "estado"='FINALIZADA'),0)::bigint AS confirmados`);
        const r = rows[0]; if (!r) throw new CuotaIndisponible17C();
        r.consultas=consultasComunes.consumidas;
        const minima = this.preparacion?.porLlamada ? this.limites.inputPorLlamada+this.limites.outputPorLlamada : this.reserva;
        const limiteRemoto = Math.min(this.limites.consultasDia, 10);
        const restantes = Math.max(0, Math.min(limiteRemoto-r.consultas,
          Math.floor((this.limites.tokensUsuarioDia-Number(r.usuario))/minima),
          Math.floor((this.limites.tokensGlobalDia-Number(r.global))/minima)));
        let estado = { proveedorActivo: false, invocacionDisponible: false, motivo: 'PROVEEDOR_OFF' };
        let motivosCuenta: string[] = [];
        const egreso = this.preparacion?.porLlamada === true && this.preparacion.egresoDisponible?.() === true;
        if (egreso) {
          const segundos = await cuarentena(tx);
          const rates = await tx.$queryRaw<Array<{ minuto:number; dia:number; tokensMinuto:bigint; tokensDia:bigint; activas:number; inciertas:number;
            cuarentenas:number; retryAfter:number; restriccionesSinPlazo:number }>>(Prisma.sql`
            SELECT count(*) FILTER (WHERE "creadaEn">${v.instante}::timestamptz-interval '75 seconds')::int AS minuto,
              count(*) FILTER (WHERE "creadaEn">${v.instante}::timestamptz-interval '24 hours 15 seconds')::int AS dia,
              COALESCE(sum(tokens) FILTER (WHERE "creadaEn">${v.instante}::timestamptz-interval '75 seconds'),0)::bigint AS "tokensMinuto",
              COALESCE(sum(tokens) FILTER (WHERE "creadaEn">${v.instante}::timestamptz-interval '24 hours 15 seconds'),0)::bigint AS "tokensDia",
              count(*) FILTER (WHERE estado='RESERVADA' AND "creadaEn">${v.instante}::timestamptz-interval '15 seconds')::int AS activas,
              count(*) FILTER (WHERE ((estado='INCIERTA' OR (estado='RESERVADA' AND "creadaEn"<=${v.instante}::timestamptz-interval '15 seconds')) AND ${inciertaEn(v.instante, segundos)}) OR "noAdmitirAntes">${v.instante}::timestamptz)::int AS inciertas,
              count(*) FILTER (WHERE (estado='INCIERTA' OR (estado='RESERVADA' AND "creadaEn"<=${v.instante}::timestamptz-interval '15 seconds')) AND ${inciertaEn(v.instante, segundos)})::int AS cuarentenas,
              count(*) FILTER (WHERE isfinite("noAdmitirAntes") AND "noAdmitirAntes">${v.instante}::timestamptz)::int AS "retryAfter",
              count(*) FILTER (WHERE NOT isfinite("noAdmitirAntes") AND "noAdmitirAntes">${v.instante}::timestamptz)::int AS "restriccionesSinPlazo"
              FROM asistente_reservas_local`);
          if (rates.length !== 1) throw new CuotaIndisponible17C();
          estado = disponibilidadGroqLocal(true, restantes, minima, this.preparacion.cuentaGroq, rates[0]!);
          motivosCuenta = motivosCuentaGroq(minima, this.preparacion.cuentaGroq, rates[0]!);
        }
        return { version: this.preparacion?.porLlamada ? 'groq-por-llamada-v2' : 'local-freemium-v1', unidad: 'tokens_proveedor', diaUTC: v.dia, refillEn: consultasComunes.refillEn,
              ventanaConsultas:consultasComunes,
             ...estado,
             ...(this.preparacion?.porLlamada ? { disponibilidad: diagnosticoDisponibilidadAsistente({
                limiteConsultas: 10, consumidas: r.consultas,
               tokensUsuario: Number(r.usuario), limiteUsuario: this.limites.tokensUsuarioDia,
               tokensGlobal: Number(r.global), limiteGlobal: this.limites.tokensGlobalDia,
               reserva: minima, egreso, motivosCuenta,
             }) } : {}),
              politicaComercialRatificada: false, consultas: { limite: 10,
            consumidas: r.consultas, saldoEfectivo: restantes },
          tokens: { refillEn:v.refill, limiteUsuarioDia: this.limites.tokensUsuarioDia, cargadosOReservados: Number(r.usuario),
            realesConfirmados: Number(r.confirmados), totalReal: r.inciertas > 0 ? null : Number(r.confirmados), incertidumbre: r.inciertas > 0,
            ...(this.preparacion?.porLlamada ? {pendientesOInciertas:r.inciertas} : {}) },
          porInvocacion: { maxProviderRoundtrips: this.preparacion?.maxRoundtrips ?? 3, deadlineMs: this.preparacion?.deadlineMs ?? 15000,
            inputPorLlamada: this.limites.inputPorLlamada, outputPorLlamada: this.limites.outputPorLlamada,
            inputPorConsulta: (this.preparacion?.maxRoundtrips ?? 3) * this.limites.inputPorLlamada, outputPorConsulta: (this.preparacion?.maxRoundtrips ?? 3) * this.limites.outputPorLlamada,
             ...(this.preparacion?.porLlamada ? {reservaMinimaAdmision:minima,saldoEsAdmisionInicial:true} : {}) },
        };
      }, opciones);
    } catch { throw new CuotaIndisponible17C(); }
  }
}
