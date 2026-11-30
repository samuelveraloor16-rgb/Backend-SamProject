import type { PuertoProveedorIA } from '../../dominio/puertos/proveedor-ia-17a.port';

/** OFF incondicional: sin parámetros retenidos, SDK, red, env ni fallback ficticio. */
export class ProveedorNoConfigurado17B2 implements PuertoProveedorIA {
  responder(): Promise<unknown> { return Promise.reject(new Error('Servicio no disponible')); }
}
