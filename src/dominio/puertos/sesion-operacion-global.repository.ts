import type { RegistroContextoTemporalGlobal, RegistroLimiteGlobal, RegistroSesionGlobal, ResumenSeguro } from '../operacion-global/registros-internos';
import type { EventoAuditoriaOperacionGlobal } from './auditoria-operacion-global.repository';

export interface SesionOperacionGlobalRepository {
  buscarPorResumen(resumen: ResumenSeguro): Promise<RegistroSesionGlobal | null>;
  obtenerContexto(resumen: ResumenSeguro): Promise<RegistroContextoTemporalGlobal | null>;
  obtenerLimite(sujeto: ResumenSeguro, clase: RegistroLimiteGlobal['clase']): Promise<RegistroLimiteGlobal | null>;
  /** CAS indivisible; no selecciona semántica de ventana. */
  registrarLimiteAtomico(registro: RegistroLimiteGlobal, versionEsperada: number | null): Promise<boolean>;
  /** Revalidar identidad/grant/factor/versiones/tiempos; consumir contexto y
   * desafío5min/un uso/5intentos, paso TOTP sin replay concurrente por versión;
   * rotar sesión/CSRF anterior y auditar antes de habilitar. Sin código claro.
    * TOTP6dígitos/30s/±1, máximo coincidente>marca esperada. CAS perdido lanza503;
    * adaptador escalar/locks/schema siguen bloqueados, no se adaptan arrays.
   * Fallo/commit incierto no autoriza entrega ni replay permisivo.
   */
  confirmarMfaYRotarAtomico(datos: {
    readonly contextoReferencia: string;
    readonly desafioReferencia: string;
    readonly pasoTotpVerificado: number;
    /** CAS de marca escalar por versión; null también es valor esperado. */
    readonly marcaAnterior: number | null;
    readonly nuevaSesion: RegistroSesionGlobal;
    readonly sesionAnteriorReferencia: string | null;
    readonly requestId: string;
    /** Append durable en la misma frontera que emisión; nunca auditoría best-effort. */
    readonly auditoria: EventoAuditoriaOperacionGlobal;
  }): Promise<'CONFIRMADA' | 'RECHAZADA'>;
  /** CAS tras petición explícita exitosa/todos los controles; nunca polling,
   * GET indistinguible/error. Reloj servidor; vence ahora>=mínimo de
   * creación+3600s y actividad+900s; creación absoluta nunca se mueve.
   */
  registrarActividadValidaAtomica(referencia: string, versionEsperada: number): Promise<boolean>;
  /** Invalida inmediatamente resúmenes/CSRF y audita. Reset/grant/CLI: todas.
   * Residuo sin material utilizable: purga7d desde revocación/expiración.
   * No purga/scheduler funcional aquí.
   */
  invalidarAtomico(
    ambito: { readonly sesionReferencia: string } | { readonly operadorReferencia: string },
    requestId: string,
    auditoria: EventoAuditoriaOperacionGlobal,
  ): Promise<void>;
}
