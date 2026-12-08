import { ErrorSeguridadGlobal } from '../../../aplicacion/operacion-global/error-seguridad-global';
import { identificadorGlobalValido, mfaGlobalValido, passwordGlobalValido, tokenGlobalCanonico } from '../../../dominio/operacion-global/entradas-auth-global';

/** DTO de transporte estricto sin coerción, defaults ni mensajes que reflejen input.
 * Las cotas pendientes G0 son configuración obligatoria, NO valores ratificados.
 */
function exacto(value: unknown, keys: readonly string[]): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype
    || Reflect.ownKeys(value).length !== keys.length || Reflect.ownKeys(value).some(k => typeof k !== 'string' || !keys.includes(k))
    || keys.some(k => typeof (value as Record<string, unknown>)[k] !== 'string' || !(value as Record<string, string>)[k]!.length)) throw new ErrorSeguridadGlobal(400);
  return value as Record<string, string>;
}
export class InicioHttpGlobalDto {
  static leer(value: unknown, _max: number): { identificador: string; contrasena: string } {
    const v = exacto(value, ['identificador', 'contrasena']);
    if (!identificadorGlobalValido(v.identificador) || !passwordGlobalValido(v.contrasena)) throw new ErrorSeguridadGlobal(400);
    return { identificador: v.identificador!, contrasena: v.contrasena! };
  }
}
export class MfaHttpGlobalDto {
  static leer(value: unknown, _max: number): { desafioId: string; respuestaMfa: string } {
    const v = exacto(value, ['desafioId', 'respuestaMfa']);
    if (!tokenGlobalCanonico(v.desafioId) || !mfaGlobalValido(v.respuestaMfa)) throw new ErrorSeguridadGlobal(400);
    return { desafioId: v.desafioId!, respuestaMfa: v.respuestaMfa! };
  }
}
