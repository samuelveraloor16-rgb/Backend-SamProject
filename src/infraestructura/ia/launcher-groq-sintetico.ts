import { resolve } from 'node:path';
import type { Client } from 'pg';
import { Prisma } from '@prisma/client';
import { leerConfigGroq } from './config-groq';
import { obtenerMedidorGroqLocal, medirEntradaGroqLocal, BLOQUEO_TOKENIZER_GROQ, type MedicionGroqLocal } from './tokenizer-groq-local';
import { ejecutarFixtureGroq } from './smoke-groq-optin';
import { TransporteGroqHttps, verificarHeadersCuentaGroq, type EstadoLimitesGroq } from './transporte-groq-https';
import { PrismaPresupuestoLocal } from '../repositorios/prisma-presupuesto-local';
import type { BaseCuota17C, TransaccionCuota17C } from '../repositorios/prisma-cuota-asistente-17c';
import { codificarArgumentosB3 } from './codec-argumentos-b3';
import type { NombreTool17A } from '../../dominio/puertos/lectura-retenida-17a.port';

const flags = ['--autorizar-ensayo-sintetico-groq', '--confirmar-egreso-groq', '--solo-sinteticos',
  '--free-privacidad-limites-aprobados'];
/** No bootstrap Nest, .env, lecturas de tools DB ni cuentas nuevas. CLI autónoma:
 * compone DB sandbox con identidad fija, presupuesto durable y transporte HTTPS.
 * No hay parámetros de endpoint, módulos, preguntas, tools, actor o clave en argv.
 */
export async function mainGroqSintetico(args: readonly string[], env: NodeJS.ProcessEnv = process.env, soloPreflight = false) {
  const exigirAutorizacion = () => {
    if (args.length !== flags.length || !flags.every(f => args.includes(f))) throw new Error('SMOKE_BLOQUEADO_AUTORIZACION');
  };
  exigirAutorizacion();
  const c = leerConfigGroq(env);
  if (c.provider !== 'groq') throw new Error('SMOKE_BLOQUEADO_CONFIG');
  const mediciones: MedicionGroqLocal[] = [];
  const comparaciones: unknown[] = [];
  const medidor = obtenerMedidorGroqLocal(m => mediciones.push(m));
  if (!medidor) throw new Error(BLOQUEO_TOKENIZER_GROQ); // Antes de DB, clave o socket.
  // Comprueba runtime/native wheel/template con un dato público fijo ANTES de
  // reservar o leer clave; no se cuenta como request ni medición de proveedor.
  await medirEntradaGroqLocal('{"messages":[{"role":"user","content":"Preflight sintético local"}]}');
  // Destino local FIJO existente, verificado en CADA conexión y transacción.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const sandbox = require(resolve('scripts/asistente-local-sandbox.cjs')) as {
    conectar(): Promise<{ client: Client }>; verificarDestino(c: Client): Promise<unknown>;
  };
  const db: BaseCuota17C = { $transaction: async fn => {
    const { client } = await sandbox.conectar();
    try {
      await client.query('BEGIN'); await sandbox.verificarDestino(client);
      const tx: TransaccionCuota17C = {
        $executeRaw: async (s: Prisma.Sql) => (await client.query(s.text, s.values)).rowCount ?? 0,
        $queryRaw: async <T>(s: Prisma.Sql) => (await client.query(s.text, s.values)).rows as T,
      };
      try { const r = await fn(tx); await client.query('COMMIT'); return r; }
      catch (e) { await client.query('ROLLBACK'); throw e; }
    } finally { await client.end(); }
  } };
  const { client } = await sandbox.conectar();
  let actor: string;
  try {
    // Solo ID en memoria para FK de cuota; nunca se transmite ni modifica cuenta.
    const r = await client.query<{ id: string }>('SELECT id FROM usuarios ORDER BY id LIMIT 1');
    if (!r.rows[0]) throw new Error('SMOKE_BLOQUEADO_ACTOR_EXISTENTE');
    actor = r.rows[0].id;
  } finally { await client.end(); }
  const cuota = new PrismaPresupuestoLocal(db, c.limites,
    { cuentaGroq: c.rateLimits, maxRoundtrips: c.maxRoundtrips, deadlineMs: c.timeoutMs });
  const saldo = async () => {
    const s = await cuota.consumo(actor);
    return { consultasConsumidas: s.consultas.consumidas, saldoEfectivo: s.consultas.saldoEfectivo,
      cargadosOReservados: s.tokens.cargadosOReservados, realesConfirmados: s.tokens.realesConfirmados,
      totalReal: s.tokens.totalReal, incertidumbre: s.tokens.incertidumbre };
  };
  const antes = await saldo();
  if (soloPreflight) {
    // Solo SELECT. No reservar, liquidar, limpiar filas ni leer clave. La admisión
    // real volverá a validar atómicamente las mismas ventanas bajo fencing.
    const { client: lectura } = await sandbox.conectar();
    let cuenta: { minuto: number; dia: number; tokensMinuto: string; tokensDia: string; activas: number; cooldownSegundos: number };
    try {
      cuenta = (await lectura.query(`SELECT
        count(*) FILTER (WHERE "creadaEn">clock_timestamp()-interval '75 seconds')::int AS minuto,
        count(*) FILTER (WHERE "creadaEn">clock_timestamp()-interval '24 hours 15 seconds')::int AS dia,
        COALESCE(sum(tokens) FILTER (WHERE "creadaEn">clock_timestamp()-interval '75 seconds'),0)::text AS "tokensMinuto",
        COALESCE(sum(tokens) FILTER (WHERE "creadaEn">clock_timestamp()-interval '24 hours 15 seconds'),0)::text AS "tokensDia",
        count(*) FILTER (WHERE estado='RESERVADA' AND "creadaEn">clock_timestamp()-interval '15 seconds')::int AS activas,
        COALESCE(ceil(max(EXTRACT(EPOCH FROM ("creadaEn"+interval '24 hours 15 seconds'-clock_timestamp())))
          FILTER (WHERE estado IN ('RESERVADA','INCIERTA') AND "creadaEn">clock_timestamp()-interval '24 hours 15 seconds')),0)::int AS "cooldownSegundos"
        FROM asistente_reservas_local`)).rows[0] as typeof cuenta;
    } finally { await lectura.end(); }
    const reserva = 3 * (c.limites.inputPorLlamada + c.limites.outputPorLlamada);
    const t = Number(cuenta.tokensMinuto) + reserva;
    const admisible = antes.saldoEfectivo > 0 && cuenta.cooldownSegundos === 0 && cuenta.activas < c.rateLimits.maxConcurrency &&
      (cuenta.minuto + 1) * 3 <= c.rateLimits.rpm && (cuenta.dia + 1) * 3 <= c.rateLimits.rpd &&
      t <= c.rateLimits.tpm && Number(cuenta.tokensDia) + reserva <= c.rateLimits.tpd &&
      (c.rateLimits.itpm === undefined || t <= c.rateLimits.itpm) && (c.rateLimits.otpm === undefined || t <= c.rateLimits.otpm);
    // Reusa el escenario real del launcher y tokenizer, con HTTPS DOBLE INERTE.
    // Dos/tres turnos completos, cinco schemas y schema final, cero datos DB.
    let n = 0;
    await ejecutarFixtureGroq({ env, leerClave: () => { throw new Error('PREFLIGHT_SIN_CLAVE'); },
      medirEntradaExacta: medidor, reservar: async () => {}, marcarEnvio: () => {}, finalizar: async () => {} }, {
      enviar: async () => {
        const final = ++n === c.maxRoundtrips;
        return { estado: 200, cabeceras: {}, cuerpo: JSON.stringify({ id: `local-${n}`, object: 'chat.completion', created: 1,
          model: c.model, usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
          choices: [{ index: 0, finish_reason: final ? 'stop' : 'tool_calls', message: final ? { role: 'assistant',
            content: JSON.stringify({ tipo: 'final', referencias: [{ resultado: 0, ruta: ['estimacion'] }] }) }
            : { role: 'assistant', content: null, tool_calls: [{ id: `local-call-${n}`, type: 'function', function: {
              name: 'estimar_termino', arguments: JSON.stringify(codificarArgumentosB3('estimar_termino',
                { proyectoId: 'proyecto:actual' }, 'proyecto:actual')) } }] } }] }) };
      },
    });
    return { ok: admisible, estado: 'PREFLIGHT_LOCAL', datosEnviados: false, mediciones, antes,
      cuenta: { ...cuenta, tokensMinuto: Number(cuenta.tokensMinuto), tokensDia: Number(cuenta.tokensDia) },
      reserva, consumoRealTotal: null };
  }
  const herramientas: NombreTool17A[] = [];
  const respuestas: Array<{ estado: number; limites: EstadoLimitesGroq }> = [];
  let verificarLease: () => void = () => { throw new Error('LEASE_NO_ADQUIRIDO'); };
  const leerClave = () => {
    exigirAutorizacion();
    const key = env.AI_API_KEY;
    if (typeof key !== 'string' || !/^[A-Za-z0-9_-]{20,256}$/.test(key)) throw new Error('SMOKE_BLOQUEADO_CLAVE');
    return key;
  };
  const http = new TransporteGroqHttps({ leerClave, exigirAutorizacion,
    verificarLease: () => verificarLease(), observarLimites: (s, h) => {
      respuestas.push({ estado: s, limites: h }); verificarHeadersCuentaGroq(c, s, h);
    } });
  let resultado: Awaited<ReturnType<typeof ejecutarFixtureGroq>>;
   try { resultado = await ejecutarFixtureGroq({ env, leerClave, medirEntradaExacta: medidor,
    observarHerramienta: nombre => herramientas.push(nombre),
    observarUso: u => { const local = mediciones[comparaciones.length]!; comparaciones.push({ ...local, ...u,
      deltaHarmony: u.inputProveedor - local.harmonyLocal, deltaWire: u.inputProveedor - local.wireLocal }); },
    reservar: () => cuota.reservar(actor), marcarEnvio: () => { throw new Error('FENCING_OBLIGATORIO'); },
    enviarConReserva: iniciar => cuota.enviarConReserva(vigente => {
      verificarLease = vigente; return iniciar(vigente);
    }), finalizar: r => cuota.finalizar(r) }, http); }
  catch {
    const despues = await saldo().catch(() => null);
    const liquidacion = await cuota.diagnosticoReserva().catch(() => null);
    throw Object.assign(new Error('SMOKE_NO_CONFIRMADO'), { reporte: {
      ok: false, estado: 'NO_CONFIRMADO', mediciones, comparaciones, herramientas, respuestas, antes, despues, liquidacion, consumoRealTotal: null,
    } });
  }
  const despues = await saldo(); const liquidacion = await cuota.diagnosticoReserva();
  if (liquidacion?.estado !== 'FINALIZADA') throw Object.assign(new Error('SMOKE_NO_CONFIRMADO'), { reporte: {
    ok: false, estado: 'NO_CONFIRMADO', mediciones, comparaciones, herramientas, respuestas, antes, despues, liquidacion, consumoRealTotal: null,
  } });
  return { ...resultado, comparaciones, herramientas, respuestas, antes, despues, liquidacion, consumoRealTotal: resultado.input + resultado.output };
}

if (require.main === module) {
  void mainGroqSintetico(process.argv.slice(2)).then(r => {
    console.log(JSON.stringify({ ok: r.ok, consumoRealTotal: r.consumoRealTotal }));
  }).catch(e => {
    // Solo diagnóstico de gate conocido, nunca causa/body/config/secretos.
    console.error(e instanceof Error && e.message === BLOQUEO_TOKENIZER_GROQ ? BLOQUEO_TOKENIZER_GROQ : 'SMOKE_BLOQUEADO_O_NO_CONFIRMADO');
    if (e instanceof Error && e.message === 'SMOKE_NO_CONFIRMADO' && 'reporte' in e) console.error(JSON.stringify(e.reporte));
    process.exitCode = 1;
  });
}
