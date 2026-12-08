import type { PermisoSelladoGlobal, TransaccionSeguridadGlobal, UnidadSeguridadOperacionGlobal } from './seguridad-operacion-global.port';

/** Ensayo PROPUESTO, alcance limitado: NO satisface el puerto externo de produccion.
 * T1 durable distinta de T2; T2 recibo atomico; T3 sello conocido antes de resolver.
 * No recupera respuestas ni reemite credenciales; no retries ni takeover. */
export interface ProtocoloPgLocalSintetico extends UnidadSeguridadOperacionGlobal {
  ejecutar<T>(trabajo: (tx: TransaccionSeguridadGlobal) => Promise<T>, permiso?: PermisoSelladoGlobal): Promise<T>;
}

/** Solo especificacion de futura reconciliacion offline autorizada. NO hay
 * implementacion ni CLI. Ningun metodo libera gates ni devuelve credenciales.
 * Debe esperar lock en primario autoritativo hasta terminar T2/T3; ausencia en
 * snapshot no prueba rollback. Todo dictamen requiere acto independiente/diario. */
export interface ReconciliacionManualPgLocal {
  dictaminarSinReabrir(datos: {
    actoAutorizadoReferencia: string;
    intentoInternoReferencia: string;
    evidenciaNodoAutoritativoReferencia: string;
    evidenciaTxFinalizadaReferencia: string;
    evidenciaRevocacionYConsumosReferencia: string;
  }): Promise<{ estado: 'CONFIRMADA_BLOQUEADA' | 'FALLIDA_CONOCIDA_BLOQUEADA' | 'INCIERTA_BLOQUEADA'; auditoriaReferencia: string }>;
}
