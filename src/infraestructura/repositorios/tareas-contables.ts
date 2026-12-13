import type { Prisma } from '@prisma/client';
import type { ConteoFisicoTareas, TareaContable } from '../../dominio/metricas/progreso';

/** Selección RF11 compartida: una sola sentencia, sin lista de padres desfasada.
 * El filtro contable (proyecto + sin subtareas) no cambia; solo se proyectan los
 * campos de estado/fecha que usa `calcularProgreso`. */
export function leerTareasContables(
  db: Pick<Prisma.TransactionClient, 'tarea'>,
  proyectoId: string,
): Promise<TareaContable[]> {
  return db.tarea.findMany({
    where: { proyectoId, subtareas: { none: {} } },
    select: { estado: true, fechaLimite: true },
  });
}

/** §11 aditiva v1.8.2: conteos físicos del proyecto en UNA consulta agregada.
 * Cuenta todas las filas (incluidos padres con subtareas): principales = nivel
 * superior; subtareas = con `tareaPadreId`. No modifica la selección contable ni
 * añade N+1. Debe ejecutarse con la misma conexión/transacción que la lectura. */
export async function contarTareasFisicas(
  db: Pick<Prisma.TransactionClient, '$queryRaw'>,
  proyectoId: string,
): Promise<ConteoFisicoTareas> {
  const [fila] = await db.$queryRaw<ConteoFisicoTareas[]>`
    SELECT count(*) FILTER (WHERE "tareaPadreId" IS NULL)::integer AS "tareasPrincipales",
           count(*) FILTER (WHERE "tareaPadreId" IS NOT NULL)::integer AS "subtareas"
    FROM "tareas" WHERE "proyectoId" = ${proyectoId}`;
  if (!fila) throw new Error('Conteo físico de tareas no disponible');
  return { tareasPrincipales: Number(fila.tareasPrincipales), subtareas: Number(fila.subtareas) };
}
