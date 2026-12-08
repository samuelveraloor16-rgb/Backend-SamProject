import { Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ErrorOperacion } from '../dominio/errores';
import { tokenCanonico } from '../dominio/validacion';

const ATRIBUTOS = { secure: true, httpOnly: true, sameSite: 'strict' as const, path: '/' };

@Injectable()
export class CookieOperacion {
  /** Cookie ausente => undefined. Estrictamente una, sin decodificación permisiva. */
  leer(req: Pick<Request, 'headers' | 'rawHeaders'>, nombre: string): string | undefined {
    const raw = req.headers.cookie;
    if (raw === undefined) return undefined;
    let veces = 0;
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      if (req.rawHeaders[i]?.toLowerCase() === 'cookie') veces++;
    }
    if (typeof raw !== 'string' || Buffer.byteLength(raw) > 4096 || /[^\x20-\x7e]/.test(raw) || veces > 1) {
      throw ErrorOperacion.noAutenticado();
    }
    const encontrados = raw
      .split(';')
      .map((c) => c.trim())
      .filter((c) => c.split('=', 1)[0]!.trim() === nombre);
    if (encontrados.length === 0) return undefined;
    if (encontrados.length !== 1 || !encontrados[0]!.startsWith(`${nombre}=`)) {
      throw ErrorOperacion.noAutenticado();
    }
    const valor = encontrados[0]!.slice(nombre.length + 1);
    if (!tokenCanonico(valor)) throw ErrorOperacion.noAutenticado();
    return valor;
  }

  leerOpcional(req: Pick<Request, 'headers' | 'rawHeaders'>, nombre: string): string | undefined {
    try {
      return this.leer(req, nombre);
    } catch {
      return undefined;
    }
  }

  emitir(res: Response, nombre: string, valor: string, expiraEn: Date): void {
    if (!tokenCanonico(valor) || !Number.isFinite(expiraEn.getTime())) throw ErrorOperacion.noDisponible();
    res.cookie(nombre, valor, { ...ATRIBUTOS, expires: expiraEn });
  }

  borrar(res: Response, nombre: string): void {
    res.cookie(nombre, '', { ...ATRIBUTOS, expires: new Date(0) });
  }
}
