import { Injectable, PipeTransform } from '@nestjs/common';
import type { Request } from 'express';
import { dtoInvalido17B2 } from './errores-17b2';

export interface Consulta17B2Dto { pregunta: string }
export function validarConsulta17B2(body: unknown): Consulta17B2Dto {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(body)) ||
    Reflect.ownKeys(body).length !== 1 || !Object.hasOwn(body, 'pregunta')) throw dtoInvalido17B2();
  const d = Object.getOwnPropertyDescriptor(body, 'pregunta');
  if (!d || !Object.hasOwn(d, 'value') || typeof d.value !== 'string' ||
    !d.value.trim() || d.value.length > 2000) throw dtoInvalido17B2();
  return { pregunta: d.value as string }; // No trim ni conversión; longitud UTF-16 deliberada.
}
export function validarTransporte17B2(req: Pick<Request, 'headers' | 'query'>): void {
  const contentType = req.headers['content-type'];
  if (typeof contentType !== 'string' || contentType.split(';')[0]?.trim().toLowerCase() !== 'application/json' ||
    !req.query || Reflect.ownKeys(req.query).length !== 0) throw dtoInvalido17B2();
}
@Injectable()
export class Consulta17B2Pipe implements PipeTransform<unknown, Consulta17B2Dto> {
  transform(body: unknown): Consulta17B2Dto { return validarConsulta17B2(body); }
}
