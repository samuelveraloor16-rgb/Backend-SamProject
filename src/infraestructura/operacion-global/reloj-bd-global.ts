import { ErrorSeguridadGlobal } from '../../aplicacion/operacion-global/error-seguridad-global';

/** Frontera estructural comun al cliente compartido y al cliente privado.
 * Tagged template sin entradas interpoladas. Nunca se captura otro cliente. */
export interface TxRelojGlobal {
  $queryRaw<T = unknown>(query: TemplateStringsArray, ...values: unknown[]): Promise<T>;
}
export class RelojBdGlobal {
  async ahora(tx: TxRelojGlobal): Promise<Date> {
    try {
      // timestamptz => Date UTC (instante), independiente de timezone de sesion.
      const filas = await tx.$queryRaw<unknown>`SELECT pg_catalog.clock_timestamp() AS ahora`;
      if (!Array.isArray(filas) || filas.length !== 1 || !filas[0]
        || Object.keys(filas[0]).join(',') !== 'ahora') throw new Error();
      const d: unknown = filas[0].ahora;
      if (!(d instanceof Date) || !Number.isFinite(d.getTime()) || d.getTime() < 0) throw new Error();
      return new Date(d.getTime());
    } catch { throw new ErrorSeguridadGlobal(503); }
  }
}
