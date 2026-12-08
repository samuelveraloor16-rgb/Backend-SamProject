import type { OperadorGlobal } from './operador-global';
import type { SesionOperacionGlobal } from './sesion-operacion-global';

/** Interno, nunca DTO/log. Algoritmo de resumen pendiente; no valor claro. */
export interface ResumenSeguro {
  readonly resumen: string;
  readonly esquemaVersion: string;
}
/** Cifrado autenticado recuperable; no hash irreversible ni clave incluida. */
export interface SecretoServidorCifrado {
  readonly sobreCifrado: string;
  readonly formatoVersion: string;
  readonly claveReferencia: string;
  readonly claveVersion: string;
}
export type SecretoTotpCifrado = SecretoServidorCifrado;
export interface RegistroOperadorGlobal {
  readonly referencia: OperadorGlobal['referencia'];
  readonly identificadorInterno: string;
  /** Exclusivamente bcrypt cost12. */
  readonly passwordHash: string;
  readonly credencialVersion: number;
  readonly creadoEn: Date;
  readonly revocadoEn: Date | null;
}
export interface RegistroConcesionGlobal extends OperadorGlobal {
  readonly concesionReferencia: string;
  readonly version: number;
  readonly concedidaEn: Date;
  readonly revisadaEn: Date;
  readonly revocadaEn: Date | null;
}
export interface RegistroFactorTotp {
  readonly operadorReferencia: string;
  readonly version: number;
  readonly secreto: SecretoTotpCifrado | null;
  readonly creadoEn: Date;
  readonly confirmadoEn: Date | null;
  readonly revocadoEn: Date | null;
  /** Única autoridad por versión. null = nunca aceptado; NO array paralelo.
   * Contrato B1-a; cliente/esquema Prisma heredados incompatibles. */
  readonly ultimoPasoAceptado: number | null;
}
export interface RegistroSesionGlobal extends SesionOperacionGlobal {
  readonly referenciaInterna: string;
  /** null tras invalidación; ningún material utilizable en residuo. */
  readonly identificadorResumen: ResumenSeguro | null;
  readonly csrfResumen: ResumenSeguro | null;
  /** Recuperable solo por servidor para GET sesión; nunca identificador claro. */
  readonly csrfProtegido: SecretoServidorCifrado | null;
  /** Versión estable del vínculo, no versión de actividad. Ausencia legacy falla. */
  readonly versionVinculoCsrf?: number;
  readonly credencialVersion: number;
  readonly factorVersion: number;
  readonly concesionVersion: number;
  readonly expiraAbsolutaEn: Date;
  readonly invalidadaEn: Date | null;
}
/** Nunca sesión autenticada ni autoridad intermedia. */
export interface RegistroContextoTemporalGlobal {
  readonly referenciaInterna: string;
  readonly clase: 'PREAUTH' | 'DESAFIO_MFA' | 'ENROLAMIENTO_CLI';
  readonly identificadorResumen: ResumenSeguro | null;
  readonly csrfResumen: ResumenSeguro | null;
  /** Campos de contrato privados, NO mapeados a persistencia legacy. */
  readonly csrfProtegido?: SecretoServidorCifrado | null;
  readonly versionVinculoCsrf?: number;
  readonly creadoEn: Date;
  readonly expiraEn: Date;
  readonly consumidoEn: Date | null;
  readonly intentos: number;
}
/** Vínculo interno, no identidad aportada por el navegador ni concesión nueva. */
export interface RegistroDesafioMfaGlobal extends RegistroContextoTemporalGlobal {
  readonly clase: 'DESAFIO_MFA';
  readonly contextoReferencia: string;
  readonly navegadorResumen: ResumenSeguro;
  readonly operadorReferencia: string;
  readonly credencialVersion: number;
  readonly factorVersion: number;
  readonly concesionReferencia: string;
  readonly concesionVersion: number;
}
/** G0: 5fallos/15min identificador e IP; atraso hasta30s; 50lecturas/min.
 * Ventana móvil/agregación G1.3, umbrales bootstrap y TTL aún pendientes.
 */
export interface RegistroLimiteGlobal {
  readonly sujetoResumen: ResumenSeguro;
  readonly clase: 'IDENTIFICADOR' | 'ORIGEN_RED' | 'LECTURAS_OPERADOR' | 'BOOTSTRAP_CONTEXTO' | 'BOOTSTRAP_ORIGEN';
  readonly ocurrenciasEn: readonly Date[];
  readonly version: number;
}
