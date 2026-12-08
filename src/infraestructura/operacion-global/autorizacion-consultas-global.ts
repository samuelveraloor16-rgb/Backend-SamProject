import { ErrorSeguridadGlobal } from '../../aplicacion/operacion-global/error-seguridad-global';
import { SeguridadOperacionGlobal, type ContextoSolicitudGlobal, type CredencialSesionGlobal } from '../../aplicacion/operacion-global/seguridad-operacion-global';
import type { AutorizacionConsultasGlobal, CapacidadConsultaGlobal, VinculoLecturaGlobal } from '../../dominio/puertos/consultas-operacion-global.port';

/** Adaptador PRIVADO por petición; sin provider Nest ni handler HTTP.
 * La futura composición confiable aporta contexto de conexión y cookie exclusiva,
 * nunca claims/JWT/roles de workspace ni parámetros de directorio. Conserva solo
 * copias privadas no enumerables; no serializar/loguear contexto o credencial.
 */
export class AutorizacionPrivadaConsultasGlobal implements AutorizacionConsultasGlobal {
  readonly #seguridad: SeguridadOperacionGlobal;
  readonly #contexto: ContextoSolicitudGlobal;
  readonly #credencial: CredencialSesionGlobal;

  constructor(seguridad: SeguridadOperacionGlobal, contexto: ContextoSolicitudGlobal, credencial: CredencialSesionGlobal) {
    this.#seguridad = seguridad;
    this.#contexto = Object.freeze({ ...contexto });
    this.#credencial = Object.freeze({ ...credencial });
  }

  conLecturaAutorizada<T>(capacidad: CapacidadConsultaGlobal, categoria: 'PLATAFORMA' | 'USUARIO' | 'ESPACIO', leer: (vinculo: VinculoLecturaGlobal) => Promise<T>): Promise<T> {
    return this.#seguridad.autorizarLectura(this.#contexto, this.#credencial, capacidad, async (_operador, vinculo) => {
      const esperada = capacidad === 'plataforma:resumen:leer' ? 'PLATAFORMA'
        : capacidad === 'plataforma:usuarios:leer-mascarado' ? 'USUARIO'
        : capacidad === 'plataforma:espacios:leer-estructura' ? 'ESPACIO' : null;
      if (!esperada || categoria !== esperada) throw new ErrorSeguridadGlobal(503);
      return leer(vinculo);
    }); // Ningún GET presenta evidencia de actividad/refresh.
  }
}
