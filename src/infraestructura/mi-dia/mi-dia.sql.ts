import { Prisma } from '@prisma/client';
import type { ConsultaMiDia } from '../../dominio/puertos/mi-dia.port';

/** Una selección autorizada; count y página comparten statement/snapshot/reloj.
 * DateTime legacy es timestamp SIN zona que almacena UTC: convertir límites, no datos.
 * Dos medianoches civiles independientes; nunca sumar 24 horas a un timestamptz.
 */
export function consultaMiDia(usuarioId: string, q: ConsultaMiDia) {
  return Prisma.sql`
    WITH reloj AS (SELECT now() AS corte), limites AS (
      SELECT corte,
        ((corte AT TIME ZONE ${q.zona})::date::timestamp AT TIME ZONE ${q.zona}) AS hoy,
        (((corte AT TIME ZONE ${q.zona})::date + 1)::timestamp AT TIME ZONE ${q.zona}) AS manana
      FROM reloj
    ), elegibles AS (
      SELECT t.id, t.titulo, t.prioridad, t.estado, t."fechaLimite", t."tareaPadreId",
        p.id AS proyecto_id, p.nombre AS proyecto_nombre, e.id AS espacio_id, e.nombre AS espacio_nombre
      FROM tareas t JOIN proyectos p ON p.id = t."proyectoId"
      JOIN espacios_de_trabajo e ON e.id = p."espacioId"
      CROSS JOIN limites l
      WHERE t."responsableId" = ${usuarioId} AND t.estado <> 'HECHA'
        AND p."eliminadoEn" IS NULL AND NOT p.archivado
        ${q.soloAsistente ? Prisma.sql`AND e."asistenteActivo"=true` : Prisma.empty}
        ${q.proyectos ? q.proyectos.length ? Prisma.sql`AND p.id IN (${Prisma.join(q.proyectos)})` : Prisma.sql`AND false` : Prisma.empty}
        AND EXISTS (SELECT 1 FROM membresias m WHERE m."espacioId" = e.id AND m."usuarioId" = ${usuarioId})
        AND (t."tareaPadreId" IS NULL OR EXISTS (
          SELECT 1 FROM tareas padre WHERE padre.id = t."tareaPadreId"
            AND padre."proyectoId" = p.id AND padre."tareaPadreId" IS NULL))
        AND CASE ${q.grupo}
          WHEN 'VENCIDAS' THEN t."fechaLimite" < (l.hoy AT TIME ZONE 'UTC')
          WHEN 'HOY' THEN t."fechaLimite" >= (l.hoy AT TIME ZONE 'UTC') AND t."fechaLimite" < (l.manana AT TIME ZONE 'UTC')
          WHEN 'PROXIMAS' THEN t."fechaLimite" >= (l.manana AT TIME ZONE 'UTC') OR t."fechaLimite" IS NULL
          ELSE false END
    ), pagina AS (
      SELECT * FROM elegibles ORDER BY "fechaLimite" ASC NULLS LAST, id ASC
      LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}::bigint
    )
    SELECT l.corte, l.hoy, l.manana, (SELECT count(*)::text FROM elegibles) AS total,
      COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', x.id, 'titulo', x.titulo, 'prioridad', x.prioridad, 'estado', x.estado,
        'fechaLimite', x."fechaLimite" AT TIME ZONE 'UTC',
        'vencida', COALESCE(x."fechaLimite" < (l.hoy AT TIME ZONE 'UTC'), false),
        'tareaPadreId', x."tareaPadreId",
        'proyecto', jsonb_build_object('id', x.proyecto_id, 'nombre', x.proyecto_nombre),
        'espacio', jsonb_build_object('id', x.espacio_id, 'nombre', x.espacio_nombre)
      ) ORDER BY x."fechaLimite" ASC NULLS LAST, x.id ASC) FROM pagina x), '[]'::jsonb) AS items
    FROM limites l`;
}
