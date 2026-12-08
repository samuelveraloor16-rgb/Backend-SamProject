import { ErrorOperacion } from '../dominio/errores';
import { identificadorValido, mfaValido, passwordLoginValido, tokenCanonico } from '../dominio/validacion';

function exacto(value: unknown, keys: readonly string[]): Record<string, string> {
  if (
    !value || typeof value !== 'object' || Array.isArray(value)
    || Object.getPrototypeOf(value) !== Object.prototype
    || Reflect.ownKeys(value).length !== keys.length
    || Reflect.ownKeys(value).some((k) => typeof k !== 'string' || !keys.includes(k))
    || keys.some((k) => typeof (value as Record<string, unknown>)[k] !== 'string' || !(value as Record<string, string>)[k]!.length)
  ) {
    throw ErrorOperacion.entrada();
  }
  return value as Record<string, string>;
}

export function leerDtoInicio(body: unknown): { identificador: string; contrasena: string } {
  const v = exacto(body, ['identificador', 'contrasena']);
  if (!identificadorValido(v.identificador) || !passwordLoginValido(v.contrasena)) {
    throw ErrorOperacion.entrada();
  }
  return { identificador: v.identificador!, contrasena: v.contrasena! };
}

export function leerDtoMfa(body: unknown): { desafioId: string; respuestaMfa: string } {
  const v = exacto(body, ['desafioId', 'respuestaMfa']);
  if (!tokenCanonico(v.desafioId) || !mfaValido(v.respuestaMfa)) throw ErrorOperacion.entrada();
  return { desafioId: v.desafioId!, respuestaMfa: v.respuestaMfa! };
}
