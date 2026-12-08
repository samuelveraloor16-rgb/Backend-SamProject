import type { CapacidadOperacionGlobal } from '../operacion-global/capacidad-operacion-global';

export const CATEGORIAS_RECHAZO_GLOBAL = ['TRANSPORTE_ORIGEN', 'ENTRADA', 'CONTEXTO_CSRF', 'CUOTA', 'CAPACIDAD_ADMISION', 'DEPENDENCIA_NO_VERIFICABLE'] as const;
export type CategoriaRechazoGlobal = typeof CATEGORIAS_RECHAZO_GLOBAL[number];
export type ConteosRechazoGlobal = readonly [bigint, bigint, bigint, bigint, bigint, bigint];
/** Cantidad aproximada RAM, NO evidencia durable por paquete. Dos tuplas máximo
 * en adaptador futuro: activa y pendiente. Sin claves desde tráfico. */
export function contarRechazoGlobal(actual: ConteosRechazoGlobal, categoria: CategoriaRechazoGlobal): ConteosRechazoGlobal {
  const i = CATEGORIAS_RECHAZO_GLOBAL.indexOf(categoria);
  const max = (1n << 64n) - 1n;
  if (i < 0 || actual.length !== 6 || actual.some(n => typeof n !== 'bigint' || n < 0n || n > max)) throw Error('DIARIO_GLOBAL_NO_VERIFICABLE');
  const siguiente: [bigint, bigint, bigint, bigint, bigint, bigint] = [...actual];
  siguiente[i] = actual[i]! < max ? actual[i]! + 1n : max;
  return siguiente;
}
/** Solo cálculo de presupuesto lógico; NO WAL/disco ni reserva persistida.
 * Canonización de registros/cobertura y contabilidad CAS siguen pendientes. */
export function margenDiarioGlobal(filas: number, bytes: number, agregarFilas: number, agregarBytes: number, cierre = false): boolean {
  if ([filas, bytes, agregarFilas, agregarBytes].some(n => !Number.isSafeInteger(n) || n < 0)) return false;
  return filas + agregarFilas <= 100000 - (cierre ? 0 : 16)
    && bytes + agregarBytes <= 256 * 1024 * 1024 - (cierre ? 0 : 65536);
}
export interface CoberturaRechazosGlobal {
  readonly tipo: 'COBERTURA_PRE_CORE';
  readonly instanciaReferencia: string;
  readonly politicaReferencia: string;
  readonly inicioMs: number;
  readonly finMs: number;
}
export interface AgregadoRechazosGlobal {
  readonly tipo: 'AGREGADO_PRE_CORE';
  readonly instanciaReferencia: string;
  readonly inicioMs: number;
  readonly finMs: number;
  readonly conteos: readonly [string, string, string, string, string, string];
  readonly exactitud: 'MEJOR_ESFUERZO';
}
/** Contrato futuro dentro de UOW/diario existentes, no pipeline adicional:
 * apertura/rollover bajo intención T1, un activo/un pendiente, ACK antes de core,
 * retención90d desde fin conocido. Incertidumbre sin fin no purgable por inicio.
 * No auto reconciliación; cuota conocida no crea gate terminal. */
export interface IntervalosAuditoriaGlobal {
  confirmarCobertura(registro: CoberturaRechazosGlobal): Promise<void>;
  confirmarRollover(anterior: AgregadoRechazosGlobal, siguiente: CoberturaRechazosGlobal | null): Promise<void>;
}

/** Diario separado de RF34: allowlist sin payload ni texto libre. */
export interface EventoAuditoriaOperacionGlobal {
  readonly actor: { readonly operadorReferencia: string } | { readonly preauthReferenciaNoReversible: string };
  readonly operacion: 'PREAUTH' | 'SESION' | 'INICIO' | 'MFA' | 'LOGOUT' | 'PROVISION' | 'REVOCACION' | 'RECUPERACION_CLI' | 'LECTURA' | 'MANTENIMIENTO_CLI';
  readonly capacidad: CapacidadOperacionGlobal | null;
  readonly ocurridoEn: Date;
  readonly ambito: {
    readonly categoria: 'AUTENTICACION' | 'OPERADOR' | 'USUARIO' | 'ESPACIO' | 'PROYECTO' | 'PLATAFORMA' | 'SISTEMA';
    readonly referenciaOpaca: string | null;
  };
  readonly resultado: 'ACEPTADO' | 'RECHAZADO' | 'NO_VERIFICABLE';
  readonly codigo: 200 | 202 | 204 | 400 | 401 | 403 | 404 | 429 | 500 | 503;
  readonly requestId: string;
  readonly actoCli: {
    readonly actoReferencia: string;
    readonly autorizacionReferencia: string;
    readonly ejecutorReferencia: string;
  } | null;
}
export interface AuditoriaOperacionGlobalRepository {
  purgarAutorizado?(acto: string, requestId: string, autoridad: AutoridadMantenimientoGlobal): Promise<number>;
  confirmarCobertura?(registro: CoberturaRechazosGlobal): Promise<void>;
  confirmarRollover?(anterior: AgregadoRechazosGlobal, siguiente: CoberturaRechazosGlobal | null): Promise<void>;
  /** Append-only durable antes de liberar lectura; fallo503 sin datos.
   * UTC/requestId servidor. Sin emails/IP clara/password/hash/token/resumen,
   * TOTP/QR/URI, consultas/respuestas ni texto de negocio.
   * G0§7: diario90d desde evento, grants revocados90d desde revocación,
   * backups máximo90d/restauración sin resucitar autoridad. Sin consulta
   * pública/capacidad nueva/purga automática. Formatos/custodia y frontera
   * auditoría-entrega requieren aún diseño/verificación.
   */
  anexar(evento: EventoAuditoriaOperacionGlobal): Promise<void>;
}
/** Acto independiente, servidor; no bool/header/rol workspace ni CLI nueva. */
export interface AutoridadMantenimientoGlobal {
  verificar(acto: string, requestId: string): Promise<NonNullable<EventoAuditoriaOperacionGlobal['actoCli']> | null>;
}
