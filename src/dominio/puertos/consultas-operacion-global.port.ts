import type { CapacidadOperacionGlobal } from '../operacion-global/capacidad-operacion-global';
import type { CorteDirectorioGlobal, EspacioDirectorioGlobal, PaginaInternaGlobal, PosicionDirectorioGlobal, TotalesStockGlobal, UsuarioDirectorioGlobal } from '../operacion-global/consultas-globales';

export type CapacidadConsultaGlobal = Extract<CapacidadOperacionGlobal,
  'plataforma:resumen:leer' | 'plataforma:usuarios:leer-mascarado' | 'plataforma:espacios:leer-estructura' | 'plataforma:proyectos:leer-estructura'>;
export type RutaDirectorioGlobal = '/api/v1/operacion/usuarios' | '/api/v1/operacion/espacios' | '/api/v1/operacion/proyectos';
export interface VinculoLecturaGlobal {
  readonly operadorReferencia: string;
  /** Referencia técnica independiente; NO cookie, identificador ni hash de sesión. */
  readonly sesionReferencia: string;
}
export interface AutorizacionConsultasGlobal {
  /** Dependencia SERVIDOR obligatoria, ligada a UNA petición/sesión por composición
   * confiable, nunca recibida en query/DTO. ANTES de llamar leer: identidad operadora
   * independiente, sesión/audiencia/MFA/versiones/grant vigentes, capacidad EXACTA
   * y cuota agregada G0. Cada página revalida, sin caché ni autoridad workspace.
   * DESPUÉS: revalidar revocación/tiempos/capacidad y confirmar auditoría durable
   * LECTURA con actor, capacidad, categoría mínima, UTC/requestId servidor y código.
   * Auditar también rechazos/errores sin payload, filtros, correos, cursor o secretos.
   * No resolver ni entregar el valor del callback antes del commit de diario.
   * Autoridad/diario inciertos =>503, sin parciales. No renueva actividad por GET.
    * Adaptador privado disponible, sin persistencia/composición habilitada;
    * NO hay implementación permisiva ni provider default.
   */
  conLecturaAutorizada<T>(
    capacidad: CapacidadConsultaGlobal,
    categoria: 'PLATAFORMA' | 'USUARIO' | 'ESPACIO',
    leer: (vinculo: VinculoLecturaGlobal) => Promise<T>,
  ): Promise<T>;
}
export interface InstantaneaConsultasGlobal {
  /** UTC BD dentro de la misma transacción RepeatableRead, no Date.now(). */
  readonly ahora: Date;
  resumen(): Promise<TotalesStockGlobal>;
  usuarios(corte: CorteDirectorioGlobal): Promise<PaginaInternaGlobal<UsuarioDirectorioGlobal>>;
  espacios(corte: CorteDirectorioGlobal, esPersonal: boolean | null): Promise<PaginaInternaGlobal<EspacioDirectorioGlobal>>;
}
export interface ConsultasOperacionGlobal {
  enInstantanea<T>(leer: (instantanea: InstantaneaConsultasGlobal) => Promise<T>): Promise<T>;
}
export interface FiltrosCursorGlobal {
  readonly referencia: string | null;
  readonly esPersonal: boolean | null;
}
export interface EstadoCursorGlobal {
  readonly vinculo: VinculoLecturaGlobal;
  readonly capacidad: CapacidadConsultaGlobal;
  readonly ruta: RutaDirectorioGlobal;
  readonly filtros: FiltrosCursorGlobal;
  readonly limite: number;
  readonly corte: Date;
  readonly emitidoEn: Date;
  readonly posicion: PosicionDirectorioGlobal;
}
export interface CursorConsultasGlobal {
  /** Comprobación criptográfica antes de datos, sin caché permisiva. */
  verificarDisponibilidad(): Promise<void>;
  /** Autenticación E integridad/confidencialidad del estado; sin PII legible,
   * sin identificadores/cookies de sesión. null=inválido/manipulado; fallo de
   * dependencia lanza. Adaptador AEAD aislado disponible, custodia/composición
   * pendientes; no base64/JSON como sustituto. Aplicación comprueba vínculo
   * completo y plazo G0 de15min con el reloj BD del snapshot.
   */
  abrir(cursor: string): Promise<EstadoCursorGlobal | null>;
  sellar(estado: EstadoCursorGlobal): Promise<string>;
}
export interface MinimizacionConsultasGlobal {
  verificarDisponibilidad(): Promise<void>;
  /** Conversión exacta/indexable, sin escanear filas. Referencias opacas, no
   * exposición del ID interno ni credencial. El adaptador aislado usa AEAD
   * aleatorizado; no se exige determinismo ni se presume ID público autorizado. */
  referencia(categoria: 'USUARIO' | 'ESPACIO' | 'PROYECTO' | 'TAREA', id: string): Promise<string>;
  idDesdeReferencia(categoria: 'USUARIO' | 'ESPACIO' | 'PROYECTO', referencia: string): Promise<string | null>;
  /** Máscara exacta ***@*** aprobada PROVISIONALMENTE para directorios;
    * nunca correo original. No habilita integración ni custodia por sí sola.
   * No se presume anonimización. No registrar ni retener el argumento. */
  emailMascarado(email: string): Promise<string>;
}
