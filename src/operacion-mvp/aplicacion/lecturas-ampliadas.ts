import { ErrorOperacion } from '../dominio/errores';

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Counts físicos, distintos del denominador de progreso RF11. Sin joins de membresías. */
export async function contarFilasTareas(tx: any, where: Record<string, unknown>) {
  const [raices, subtareas] = await Promise.all([
    tx.tarea.count({where:{...where,tareaPadreId:null}}),
    tx.tarea.count({where:{...where,tareaPadreId:{not:null}}}),
  ]);
  return {raices,subtareas,totalFisicas:raices+subtareas};
}

/** Mismo ledger que PrismaPresupuestoLocal.consumo, sin cuotas/admisión/proveedor.
 * No son llamadas facturadas: una reserva puede abarcar varias llamadas. */
export async function consumoIaAgregado(tx: any, asOf: string) {
  const [r] = await tx.$queryRawUnsafe(`SELECT
    count(*)::text AS registros,
    count(*) FILTER (WHERE estado='FINALIZADA')::text AS finalizadas,
    count(*) FILTER (WHERE estado='FINALIZADA' AND ("inputReal" IS NULL OR "outputReal" IS NULL))::text AS "finalizadasSinUso",
    count(*) FILTER (WHERE estado IN ('RESERVADA','INCIERTA'))::text AS sinConfirmar,
    COALESCE(sum("inputReal") FILTER (WHERE estado='FINALIZADA' AND "inputReal" IS NOT NULL AND "outputReal" IS NOT NULL),0)::text AS entrada,
    COALESCE(sum("outputReal") FILTER (WHERE estado='FINALIZADA' AND "inputReal" IS NOT NULL AND "outputReal" IS NOT NULL),0)::text AS salida
    FROM asistente_reservas_local WHERE "creadaEn" <= $1::timestamptz`, asOf);
  const decimal = (v: unknown): string => {
    if (typeof v !== 'string' || !/^(0|[1-9][0-9]*)$/.test(v)) throw ErrorOperacion.noDisponible();
    return v;
  };
  return {asOf,definicionVersion:'global-consumo-ledger-v1',fuente:'asistente_reservas_local',
    periodo:'HISTORIAL_PERSISTIDO_HASTA_CORTE',registros:decimal(r.registros),finalizadas:decimal(r.finalizadas),
    sinConfirmar:decimal(r.sinconfirmar),finalizadasSinUso:decimal(r.finalizadasSinUso),tokensConfirmados:{entrada:decimal(r.entrada),salida:decimal(r.salida)},
    costo:{disponibilidad:'NO_DISPONIBLE',motivo:'SIN_LEDGER_MONETARIO'}};
}
