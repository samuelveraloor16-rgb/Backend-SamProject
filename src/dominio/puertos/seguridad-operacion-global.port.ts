import type { AuditoriaOperacionGlobalRepository } from './auditoria-operacion-global.repository';
import type { OperadorGlobalRepository } from './operador-global.repository';
import type { SesionOperacionGlobalRepository } from './sesion-operacion-global.repository';
import type { RegistroContextoTemporalGlobal, RegistroDesafioMfaGlobal, RegistroFactorTotp, SecretoServidorCifrado, ResumenSeguro } from '../operacion-global/registros-internos';

/** No adaptadores concretos, fallback a reloj cliente ni selección criptográfica. */
export interface RelojOperacionGlobal {
  /** UTC autoritativo (futuro adaptador BD); lanzar si su fiabilidad no es acreditable. */
  ahora(): Promise<Date>;
}
export type PropositoResumenGlobal = 'PREAUTH' | 'DESAFIO' | 'SESION' | 'CSRF' | 'IDENTIFICADOR' | 'ORIGEN_RED' | 'LECTURAS' | 'BOOTSTRAP';
export interface VinculoCsrfGlobal {
  readonly clase: 'PREAUTH' | 'DESAFIO_MFA' | 'SESION';
  readonly referenciaInterna: string;
  readonly versionEstado: number;
  readonly creadoMs: number;
  readonly expiraMs: number;
}
export type DominioAeadGlobal = VinculoCsrfGlobal['clase'] | 'sobre-totp';
export interface ClaveSelladoGlobal {
  readonly claveReferencia: string;
  readonly claveVersion: string;
  readonly dominio: DominioAeadGlobal;
}
/** Adaptador pendiente. Debe reservar/quemar ANTES del cifrado, en T1 con ACK
 * conocido, q<=65536 por clave derivada exacta, <=32 contadores/8 raíces por
 * fixture, incluidos abortos. No callback retry, reset, RAM ni ledger de nonces.
 * La intención T1 ancla cantidad/clave/dominio y presupuesto retenido común.
 * Un ACK desconocido deja gate cerrado y NO devuelve reserva. */
export interface ReservaDurableAeadGlobal {
  reservarConfirmada(clave: ClaveSelladoGlobal, cantidad: number, permiso?: PermisoSelladoGlobal): Promise<void>;
  /** Capacidad ligada a la MISMA T1, no solo a un contador ya incrementado.
   * Debe ser falsa antes de ACK, después de T3 y ante cualquier incertidumbre. */
  permisoVigente(permiso: PermisoSelladoGlobal): boolean;
}
/** Capacidad efímera no serializable, emitida tras ACK durable; no es contador. */
export interface PermisoSelladoGlobal { readonly clase: 'RESERVA_AEAD_CONFIRMADA' }
export interface PrimitivasOperacionGlobal {
  /** CSPRNG 256 bits completos; formato opaco acotado, NO JWT. */
  generarOpaco256(): Promise<string>;
  /** Resumen unidireccional con separación de propósitos, nunca material claro. */
  resumir(valor: string, proposito: PropositoResumenGlobal): Promise<ResumenSeguro>;
  /** Comparación en tiempo constante, sin volcar valor ni resumen. */
  coincide(valor: string, resumen: ResumenSeguro, proposito: PropositoResumenGlobal): Promise<boolean>;
  /** Cifrado autenticado servidor, clave externa/versionada. Nunca en logs. */
  reservarSellados(dominio: DominioAeadGlobal, cantidad: number): Promise<PermisoSelladoGlobal>;
  protegerSincronizador(valor: string, vinculo: VinculoCsrfGlobal, permiso: PermisoSelladoGlobal): Promise<SecretoServidorCifrado>;
  recuperarSincronizador(valor: SecretoServidorCifrado, vinculo: VinculoCsrfGlobal): Promise<string>;
  /** Buscar solo en anillo servidor finito, sin versión elegida por cookie. */
  resumenesConocidos(valor: string, proposito: PropositoResumenGlobal): Promise<readonly ResumenSeguro[]>;
}
export interface VerificadorTotpGlobal {
  /** Descifra internamente; devuelve pasos coincidentes, NUNCA semilla/código.
   * Perfil/algoritmo nuevo requiere elección explícita: no se presume SHA-1.
   */
  pasosCoincidentes(datos: {
    readonly factor: RegistroFactorTotp;
    readonly codigo: string;
    readonly ahora: Date;
    readonly digitos: 6;
    readonly pasoSegundos: 30;
    readonly ventanaPasos: 1;
  }): Promise<readonly number[]>;
}

/** Detalles G1.3 PROPUESTOS: configuración obligatoria, sin defaults de producto.
 * Ninguna instancia de esta política se registra en el monolito. Selección y
 * ratificación operativas siguen pendientes; los tests inyectan política de prueba.
 */
export interface PoliticaSeguridadOperacionGlobal {
  readonly referencia: string;
  readonly origenExactoHttps: string;
  readonly maxLongitudCsrf: number;
  readonly maxLongitudEntrada: number;
  readonly bootstrap: { readonly porOrigen: number; readonly porContexto: number; readonly periodoMs: number };
  readonly agregacionFallos: 'COMPARTIDA' | 'POR_FACTOR';
  readonly intentoDesafio: 'TODA_VERIFICACION' | 'SOLO_FALLO';
  /** Semántica de ventana pendiente: subconjunto de los eventos dados.
   * periodoMs es SIEMPRE 900000 para fallos o 60000 para lecturas (G0).
   */
  eventosEnVentana(eventos: readonly Date[], ahora: Date, periodoMs: number): readonly Date[];
  /** Atraso progresivo G0 <=30s, aplicado rechazando hasta plazo, sin sleep. */
  atrasoFalloMs(numeroFallos: number): number;
  /** Compatibilidad de fixtures históricos, sin autoridad B1: los casos eligen
   * siempre máximo>marca escalar y no invocan esta función. */
  seleccionarPaso(pasosAdmisibles: readonly number[]): number | null;
}

export interface SesionesSeguridadGlobal extends SesionOperacionGlobalRepository {
  obtenerContextoPorReferencia?(referencia: string): Promise<{ plazaIp: number | null } | null>;
  guardarPreauth(contexto: RegistroContextoTemporalGlobal): Promise<void>;
  obtenerDesafio(resumen: ResumenSeguro): Promise<RegistroDesafioMfaGlobal | null>;
  /** Lookup servidor acotado; no borrar padre mientras hijo tenga plazo propio. */
  obtenerDesafioDeContexto?(referencia: string): Promise<RegistroDesafioMfaGlobal | null>;
  /** CAS: consume preauth y guarda desafío; no puede reutilizar el navegador
   * para iniciar otro login, aunque aún sirve de vínculo del desafío emitido.
   */
  iniciarDesafioAtomico(contextoReferencia: string, desafio: RegistroDesafioMfaGlobal): Promise<boolean>;
  registrarIntentoDesafioAtomico(referencia: string, intentosEsperados: number): Promise<boolean>;
}
/** Extensión de admisión de la UOW/diario existentes. Sin implementación PG:
 * cada método exige slots/cupos/cobertura y reservas persistentes indivisibles.
 * No se satisface con un bool, caché, cookie ni contadores RAM de producción. */
export interface AdmisionAuthGlobal {
  /** Una vez por petición en el adaptador, namespace120/min y técnicas30/IP/min.
   * Idempotente solo durante la misma petición/requestId generado en servidor
   * (GET sesion+bootstrap no suma dos). No ledger ilimitado de requestIds.
   * Cobertura vigente ACK antes del core, pool300 IP sin evicción vigente.
   * Incluye negativas pre-core por seis categorías; no write por cada503. */
  admitirSolicitud(requestId: string, origenRedConfiable: string, lectura: boolean, referenciaPeticion?: object): Promise<void>;
  prepararOperacion?(referenciaPeticion: object, dominio: DominioAeadGlobal | undefined): Promise<void>;
  referenciaEmision?(referenciaPeticion: object): string;
  tiemposEmision?(referenciaPeticion: object): { creadoEn: Date; expiraEn: Date };
  finalizarSolicitud?(referenciaPeticion: object): Promise<void>;
  /** 10/IP/5min + 5/contexto servidor/5min +60global/min, plazas300/10.
   * Vincular la reserva al contexto al persistir; abortar no reinicia cuotas. */
  reservarEmision(tx: TransaccionSeguridadGlobal, contextoReferencia: string, origenRedConfiable: string): Promise<void>;
  /** Conserva plaza del padre, cap desafíos300/10; CAS en misma UOW de transición. */
  transicionarDesafio(tx: TransaccionSeguridadGlobal, padre: string, desafio: RegistroDesafioMfaGlobal): Promise<boolean>;
}
export interface TransaccionSeguridadGlobal {
  readonly operadores: OperadorGlobalRepository;
  readonly sesiones: SesionesSeguridadGlobal;
  readonly auditoria: AuditoriaOperacionGlobalRepository;
  readonly reloj: RelojOperacionGlobal;
  /** Kernel persistente interno; no sustituye cobertura/ACK de la admisión exterior. */
  readonly admision?: {
    admitirSolicitud(aliasServidor: readonly ResumenSeguro[], lectura: boolean): Promise<number>;
    reservarEmision(referenciaServidor: string, plazaIp: number): Promise<void>;
  };
}
export interface UnidadSeguridadOperacionGlobal {
  /** Frontera REQUERIDA al futuro adaptador, no atomicidad acreditada con mocks:
   * serializar lecturas/actualizaciones de operador, grant, factor/pasos, contexto,
   * sesión, límites y revocación durante TODO el callback. Relecturas no usan caché.
   * Commit durable de escrituras y diario antes de resolver; rollback ante fallo.
   * confirmarMfaYRotarAtomico revalida con reloj autoritativo y consume indivisiblemente
   * paso+desafío+contexto, invalida sesión anterior, anexa su evento y habilita nueva.
    * Si falla auditoría/emisión o commit incierto: ninguna entrega y gate durable
    * T1 cerrado hasta reconciliación independiente. Un rollback T2 revierte marca,
    * desafío/sesión/diario; NO fingir quemas que sobreviven a ese rollback.
   * invalidarAtomico anexa diario y anula también csrfProtegido. Ámbito operador
   * incrementa/revoca grant y anula desafíos/contextos/sesiones, sin recuperarlo.
   * CAS actividad revalida tiempos/versiones, actualiza solo últimaActividad y
   * versión, nunca creación/expiraAbsoluta; fallos no cuentan como actividad.
   * No liberar datos del callback antes del commit. No prometer retirar lo entregado
   * ni atomicidad con red. Ningún adaptador persistente implementado en esta capa.
   */
  ejecutar<T>(trabajo: (tx: TransaccionSeguridadGlobal) => Promise<T>, permiso?: PermisoSelladoGlobal,
    rollover?: TransicionDiarioGlobal): Promise<T>;
}
export type TransicionDiarioGlobal = { instanciaReferencia: string; politicaReferencia: string; inicioEn: Date }
  | { actoMantenimiento: string };

export interface AutoridadRevocacionGlobal {
  /** Verificación administrativa independiente, NO claims/rol del solicitante.
   * Se llama dentro de la frontera; el adaptador debe impedir TOCTOU de autoridad.
   * No implementa recuperación, provisión, reenrolamiento ni autoconcesión.
   */
  verificar(actoReferencia: string, operadorReferencia: string, requestId: string): Promise<{
    readonly actoReferencia: string;
    readonly autorizacionReferencia: string;
    readonly ejecutorReferencia: string;
  } | null>;
}
export interface ActividadExplicitaGlobal {
  /** Evidencia SERVIDOR distinguible, no header/bool aportado por cliente.
   * Si no existe tal evidencia, devuelve false: ningún GET renueva inactividad.
   */
  verificar(referenciaAccionServidor: string, requestId: string): Promise<boolean>;
}
