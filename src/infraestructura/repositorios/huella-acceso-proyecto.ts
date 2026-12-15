import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';

/** Testigo privado conservador de replay legacy; no contiene texto, tokens ni secretos. */
export async function huellaAccesoProyecto(db:PrismaService, proyecto:string, usuario:string, espacio:string):Promise<string>{
  const [r]=await db.$queryRaw<Array<{relaciones:unknown}>>(Prisma.sql`
    SELECT jsonb_build_object(
      'proyecto',p.id,'espacio',p."espacioId",'archivado',p.archivado,
      'tareas',COALESCE((SELECT jsonb_agg(jsonb_build_array(t.id,t."proyectoId",t."tareaPadreId",t."responsableId") ORDER BY t.id)
        FROM tareas t WHERE t."proyectoId"=p.id),'[]'::jsonb),
      'miembros',COALESCE((SELECT jsonb_agg(m."usuarioId" ORDER BY m."usuarioId") FROM membresias m WHERE m."espacioId"=p."espacioId"),'[]'::jsonb),
      'miembrosProyecto',COALESCE((SELECT jsonb_agg(m."usuarioId" ORDER BY m."usuarioId") FROM proyecto_miembros m WHERE m."proyectoId"=p.id),'[]'::jsonb)
    ) relaciones FROM proyectos p JOIN espacios_de_trabajo e ON e.id=p."espacioId"
    WHERE p.id=${proyecto} AND p."espacioId"=${espacio} AND p."eliminadoEn" IS NULL AND e."asistenteActivo"
      AND EXISTS(SELECT 1 FROM membresias m WHERE m."espacioId"=e.id AND m."usuarioId"=${usuario})`);
  if(!r)throw Error('CONTEXTO_REPLAY_NO_VIGENTE');
  return createHash('sha256').update(JSON.stringify(r.relaciones)).digest('hex');
}
