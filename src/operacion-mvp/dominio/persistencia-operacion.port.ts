/** Puerto de UoW administrativa. Sin cliente generado, Nest ni conexión de negocio. */
export const PERSISTENCIA_OPERACION = Symbol('PERSISTENCIA_OPERACION_MVP');
/* eslint-disable @typescript-eslint/no-explicit-any */
export interface ClienteOperacion {
  $connect(): Promise<void>;
  $disconnect(): Promise<void>;
  $transaction<T>(fn: (tx: any) => Promise<T>, opciones?: { timeout?: number; isolationLevel?: 'RepeatableRead' }): Promise<T>;
  [modelo: string]: any;
}
export interface PersistenciaOperacion {
  readonly prisma: ClienteOperacion;
}
