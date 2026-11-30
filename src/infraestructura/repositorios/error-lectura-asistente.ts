import { Prisma } from '@prisma/client';
import { LecturaAsistenteNoDisponible } from '../../dominio/puertos/resumen-proyecto-asistente.port';

/** No propaga detalles de conexión al resultado interno ni registra errores crudos. */
export function errorLecturaAsistente(error: unknown): never {
  if (error instanceof Prisma.PrismaClientInitializationError ||
    (error instanceof Prisma.PrismaClientKnownRequestError &&
      ['P1001', 'P1002', 'P1008', 'P1017', 'P2024', 'P2028', 'P2034', 'P2037'].includes(error.code))) {
    throw new LecturaAsistenteNoDisponible();
  }
  throw error;
}
