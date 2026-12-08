import type { Request, Response } from 'express';
import { ErrorSeguridadGlobal } from '../../../aplicacion/operacion-global/error-seguridad-global';
import { tokenGlobalCanonico } from '../../../dominio/operacion-global/entradas-auth-global';

export const COOKIE_SESION_GLOBAL = '__Host-samproject-operacion';
export const COOKIE_PREAUTH_GLOBAL = '__Host-samproject-preauth';
const atributos = { secure: true, httpOnly: true, sameSite: 'strict' as const, path: '/' };

/** Sin cookie-parser ni decodificación permisiva; duplicados no eligen credencial. */
export class CookieHttpGlobal {
  constructor(_max: number) {}
  leer(req: Pick<Request, 'headers' | 'rawHeaders'>, nombre: string): string | undefined {
    const raw = req.headers.cookie;
    if (raw === undefined) return undefined;
    let veces = 0;
    for (let i = 0; i < req.rawHeaders.length; i += 2) if (req.rawHeaders[i]?.toLowerCase() === 'cookie') veces++;
    if (typeof raw !== 'string' || Buffer.byteLength(raw) > 4096 || /[^\x20-\x7e]/.test(raw) || veces > 1) throw new ErrorSeguridadGlobal(nombre === COOKIE_PREAUTH_GLOBAL ? 403 : 401);
    const encontrados = raw.split(';').map(c => c.trim()).filter(c => c.split('=', 1)[0]!.trim() === nombre);
    if (!encontrados.length) return undefined;
    const valor = encontrados[0]!.slice(nombre.length + 1);
    if (encontrados.length !== 1 || !encontrados[0]!.startsWith(`${nombre}=`) || !tokenGlobalCanonico(valor)) throw new ErrorSeguridadGlobal(nombre === COOKIE_PREAUTH_GLOBAL ? 403 : 401);
    return valor;
  }
  emitir(res: Response, nombre: string, valor: string, expiraEn: string) {
    const expires = new Date(expiraEn);
    if (!Number.isFinite(expires.getTime()) || !tokenGlobalCanonico(valor)) throw new ErrorSeguridadGlobal(503);
    res.cookie(nombre, valor, { ...atributos, expires });
  }
  borrar(res: Response, nombre: string) { res.cookie(nombre, '', { ...atributos, expires: new Date(0) }); }
}
