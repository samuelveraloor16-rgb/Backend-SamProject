import type { PrismaService } from '../prisma/prisma.service';
import type { FallbackUniversalPort } from '../../aplicacion/asistente/puertos-universal';

/** Registro process-scope acotado por la instancia Prisma del host. AppModule no
 * registra proveedor alguno; el host protegido puede añadirlo y retirarlo. */
const registros = new WeakMap<object, FallbackUniversalPort>();

export function registrarFallbackUniversal(db: PrismaService, fallback: FallbackUniversalPort): () => void {
  if (registros.has(db)) throw new Error('FALLBACK_UNIVERSAL_YA_REGISTRADO');
  registros.set(db, fallback);
  return () => { if (registros.get(db) === fallback) registros.delete(db); };
}

export function obtenerFallbackUniversal(db: PrismaService): FallbackUniversalPort | undefined {
  return registros.get(db);
}
