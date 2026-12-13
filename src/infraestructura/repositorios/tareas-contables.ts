import type { Prisma } from '@prisma/client';
import type { TareaContable } from '../../dominio/metricas/progreso';

/** Selección RF11 compartida: una sola sentencia, sin lista de padres desfasada.
 * Incluye `tareaPadreId` para particionar en memoria (§11 aditiva v1.8.1) sin
 * segunda consulta; no cambia el filtro contable ni añade filas. */
export function leerTareasContables(
  db: Pick<Prisma.TransactionClient, 'tarea'>,
  proyectoId: string,
): Promise<TareaContable[]> {
  return db.tarea.findMany({
    where: { proyectoId, subtareas: { none: {} } },
    select: { estado: true, fechaLimite: true, tareaPadreId: true },
  });
}
