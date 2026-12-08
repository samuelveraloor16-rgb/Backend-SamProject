import type { Prisma, PrismaClient, OperadorGlobal, ConcesionGlobal, FactorTotpGlobal, SesionOperacionGlobal, ContextoTemporalGlobal, LimiteGlobal, AdmisionAuthGlobal, PlazaIpAuthGlobal, IntervaloAuditoriaAuthGlobal, CapacidadOperacionGlobal as CapacidadPrisma } from '../../../.artifacts/operacion-global-prisma/client';
import type { CapacidadOperacionGlobal } from '../../dominio/operacion-global/capacidad-operacion-global';
import type { RelojOperacionGlobal } from '../../dominio/puertos/seguridad-operacion-global.port';
import { ErrorSeguridadGlobal } from '../../aplicacion/operacion-global/error-seguridad-global';
import type { TxRelojGlobal } from './reloj-bd-global';

// Firmas derivadas del cliente generado AISLADO; PrismaClient real las satisface.
// Se omite select/include/omit para que la fila completa tenga tipo acreditado.
type Completa<T> = Omit<T, 'select' | 'include' | 'omit'>;
export interface TxPrismaSeguridadGlobal extends TxRelojGlobal {
  intervaloAuditoriaAuthGlobal: {
    findUnique(args: Completa<Prisma.IntervaloAuditoriaAuthGlobalFindUniqueArgs>): Promise<IntervaloAuditoriaAuthGlobal | null>;
    create(args: { data: Prisma.IntervaloAuditoriaAuthGlobalCreateInput }): Promise<IntervaloAuditoriaAuthGlobal>;
    updateMany(args: Prisma.IntervaloAuditoriaAuthGlobalUpdateManyArgs): Promise<Prisma.BatchPayload>;
  };
  admisionAuthGlobal: {
    create(args: { data: Prisma.AdmisionAuthGlobalUncheckedCreateInput }): Promise<unknown>;
    findUnique(args: Completa<Prisma.AdmisionAuthGlobalFindUniqueArgs>): Promise<AdmisionAuthGlobal | null>;
    updateMany(args: Prisma.AdmisionAuthGlobalUpdateManyArgs): Promise<Prisma.BatchPayload>;
  };
  plazaIpAuthGlobal: {
    findMany(args: Completa<Prisma.PlazaIpAuthGlobalFindManyArgs>): Promise<PlazaIpAuthGlobal[]>;
    updateMany(args: Prisma.PlazaIpAuthGlobalUpdateManyArgs): Promise<Prisma.BatchPayload>;
    create(args: { data: Prisma.PlazaIpAuthGlobalCreateInput }): Promise<PlazaIpAuthGlobal>;
  };
  operadorGlobal: {
    findUnique(args: Completa<Prisma.OperadorGlobalFindUniqueArgs>): Promise<OperadorGlobal | null>;
    updateMany(args: Prisma.OperadorGlobalUpdateManyArgs): Promise<Prisma.BatchPayload>;
  };
  concesionGlobal: {
    findMany(args: Completa<Prisma.ConcesionGlobalFindManyArgs>): Promise<ConcesionGlobal[]>;
    updateMany(args: Prisma.ConcesionGlobalUpdateManyArgs): Promise<Prisma.BatchPayload>;
  };
  factorTotpGlobal: {
    findMany(args: Completa<Prisma.FactorTotpGlobalFindManyArgs>): Promise<FactorTotpGlobal[]>;
    updateMany(args: Prisma.FactorTotpGlobalUpdateManyArgs): Promise<Prisma.BatchPayload>;
  };
  sesionOperacionGlobal: {
    findUnique(args: Completa<Prisma.SesionOperacionGlobalFindUniqueArgs>): Promise<SesionOperacionGlobal | null>;
    create(args: { data: Prisma.SesionOperacionGlobalUncheckedCreateInput }): Promise<SesionOperacionGlobal>;
    updateMany(args: Prisma.SesionOperacionGlobalUpdateManyArgs): Promise<Prisma.BatchPayload>;
  };
  contextoTemporalGlobal: {
    findUnique(args: Completa<Prisma.ContextoTemporalGlobalFindUniqueArgs>): Promise<ContextoTemporalGlobal | null>;
    findMany(args: Completa<Prisma.ContextoTemporalGlobalFindManyArgs>): Promise<ContextoTemporalGlobal[]>;
    create(args: { data: Prisma.ContextoTemporalGlobalUncheckedCreateInput }): Promise<ContextoTemporalGlobal>;
    updateMany(args: Prisma.ContextoTemporalGlobalUpdateManyArgs): Promise<Prisma.BatchPayload>;
  };
  limiteGlobal: {
    findUnique(args: Completa<Prisma.LimiteGlobalFindUniqueArgs>): Promise<LimiteGlobal | null>;
    createMany(args: Prisma.LimiteGlobalCreateManyArgs): Promise<Prisma.BatchPayload>;
    updateMany(args: Prisma.LimiteGlobalUpdateManyArgs): Promise<Prisma.BatchPayload>;
  };
  eventoAuditoriaOperacionGlobal: {
    create(args: { data: Prisma.EventoAuditoriaOperacionGlobalUncheckedCreateInput; select: { id: true } }): Promise<{ id: string }>;
  };
}
export interface ClientePrismaSeguridadGlobal {
  $transaction<T>(trabajo: (tx: TxPrismaSeguridadGlobal) => Promise<T>, opciones: { isolationLevel: 'Serializable' }): Promise<T>;
}
/** Comprobacion ESTATICA (no se invoca): no any/cast/falso delegado Prisma. */
export function clienteGlobalCompatible(cliente: PrismaClient): ClientePrismaSeguridadGlobal { return cliente; }

/** Adaptador RelojBdGlobal disponible; no Date.now como fallback.
 * Debe muestrear hora UTC actual (no transaction_timestamp congelado) en ESTE tx.
 */
export interface TiempoBdSeguridadGlobal { ahora(tx: TxPrismaSeguridadGlobal): Promise<Date> }

/** Gate OBLIGATORIO externo, durable y exclusivo entre procesos/reinicios.
 * adquirir persiste el cierre ANTES de entrar en PG y rechaza si ya esta cerrado.
 * No TTL/lease que vuelva a abrir por tiempo, ni mutex local suficiente.
 * Solo confirmarCommit tras commit conocido libera. Ante cualquier error queda
 * cerrado hasta reconciliacion administrativa de sesiones/pasos/revocaciones.
 * Adaptador local one-shot disponible; no provider/default ni acreditacion operativa.
 */
export interface BarreraDurableSeguridadGlobal {
  adquirir(): Promise<{ confirmarCommit(): Promise<void> }>;
}

export const capacidadesPrisma = {
  'plataforma:resumen:leer': 'RESUMEN_LEER',
  'plataforma:usuarios:leer-mascarado': 'USUARIOS_LEER_MASCARADO',
  'plataforma:espacios:leer-estructura': 'ESPACIOS_LEER_ESTRUCTURA',
  'plataforma:proyectos:leer-estructura': 'PROYECTOS_LEER_ESTRUCTURA',
  'plataforma:salud:leer': 'SALUD_LEER',
} as const satisfies Record<CapacidadOperacionGlobal, CapacidadPrisma>;
export function capacidadDominio(c: string): CapacidadOperacionGlobal {
  switch (c) {
    case 'RESUMEN_LEER': return 'plataforma:resumen:leer';
    case 'USUARIOS_LEER_MASCARADO': return 'plataforma:usuarios:leer-mascarado';
    case 'ESPACIOS_LEER_ESTRUCTURA': return 'plataforma:espacios:leer-estructura';
    case 'PROYECTOS_LEER_ESTRUCTURA': return 'plataforma:proyectos:leer-estructura';
    case 'SALUD_LEER': return 'plataforma:salud:leer';
    default: throw new ErrorSeguridadGlobal(503);
  }
}
export function fechaValida(d: unknown): d is Date { return d instanceof Date && Number.isFinite(d.getTime()) && d.getTime() >= 0; }
export function versionValida(v: number): boolean { return Number.isSafeInteger(v) && v > 0 && v < 2147483647; }
export function referenciaValida(v: unknown): v is string { return typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v); }
export function exigir(valor: unknown): asserts valor { if (!valor) throw new ErrorSeguridadGlobal(503); }

/** Vida de tx y reloj compartidos por TODOS los repositorios, sin cache temporal. */
export class ContextoTxSeguridadGlobal implements RelojOperacionGlobal {
  private activa = true;
  private anterior = -1;
  escrituras = false;
  eventos = 0;
  ultimoRecibo: { auditoriaReferencia: string; actorReferencia: string; ambitoReferencia: string | null;
    operacion: string; codigo: number; capacidad: CapacidadOperacionGlobal | null; requestId: string } | null = null;
  testigoEntrega: { referencia: string; version: number; pasoTotp?: number } | null = null;
  fallida = false;
  intencionReferencia: string | null = null;
  readonly emisionesReservadas = new Map<string, number>();
  readonly alFinal: (() => Promise<void>)[] = [];
  constructor(readonly tx: TxPrismaSeguridadGlobal, private readonly tiempo: TiempoBdSeguridadGlobal) {}
  verificar() { exigir(this.activa); }
  cerrar() { this.activa = false; }
  async ahora() {
    this.verificar();
    const d = await this.tiempo.ahora(this.tx);
    this.verificar(); exigir(fechaValida(d) && d.getTime() >= this.anterior);
    this.anterior = d.getTime(); return new Date(d);
  }
  escribir() { this.verificar(); this.escrituras = true; }
  /** El contador compartido es SQL/transaccional, no calculado desde esta RAM.
   * Se verifica antes de efectos y al final; triggers reservan el delta canónico
   * de cada INSERT/UPDATE/DELETE en ESA misma T1/T2/T3 (sin rollback ficticio). */
  async verificarPresupuesto() {
    this.verificar();
    const filas = await this.tx.$queryRaw<{ verificable: boolean; margen: boolean }[]>`SELECT * FROM public.auth_b1_presupuesto_verificar()`;
    exigir(filas.length === 1 && filas[0]?.verificable === true);
    return filas[0]!.margen;
  }
}
