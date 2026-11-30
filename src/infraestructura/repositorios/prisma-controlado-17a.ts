import type { Control17A } from '../../aplicacion/asistente/orquestador-17a';
import { PrismaService } from '../prisma/prisma.service';

/** Proxy por operación: impide NUEVAS consultas tras vencimiento; no cancela SQL en curso. */
export function prismaControlado17A(prisma: PrismaService, control: Control17A): PrismaService {
  const envolver = (target: object): object => new Proxy(target, { get: (obj, key) => {
    control.comprobar();
    const v: unknown = Reflect.get(obj, key);
    if (key === '$transaction') return async (f: (tx: object) => Promise<unknown>, opciones: unknown) => {
      control.comprobar();
      const result: unknown = await (v as (f: (tx: object) => Promise<unknown>, o: unknown) => Promise<unknown>).call(obj,
        async tx => { control.comprobar(); const r = await f(envolver(tx)); control.comprobar(); return r; }, opciones);
      control.comprobar(); return result;
    };
    if (typeof v === 'function') return async (...args: unknown[]) => {
      control.comprobar(); const r: unknown = await v.apply(obj, args); control.comprobar(); return r;
    };
    return v && typeof v === 'object' ? envolver(v) : v;
  } });
  return envolver(prisma) as PrismaService;
}
