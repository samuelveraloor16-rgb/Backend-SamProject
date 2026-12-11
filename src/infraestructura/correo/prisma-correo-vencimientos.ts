import type { CandidatoVencimiento } from '../../dominio/puertos/vencimientos.repository';
import type { PrismaService } from '../prisma/prisma.service';
import { PrismaVencimientosRepository } from '../repositorios/prisma-vencimientos.repository';
import { registrarCorreo } from './prisma-correo-outbox';

/** Barrido independiente: no invoca registrarAviso, push ni SOLO_INAPP. */
export class PrismaCorreoVencimientos {
  private cursor: string | undefined;
  constructor(private readonly prisma: PrismaService) {}

  async ejecutar(): Promise<void> {
    const [{ ahora }] = await this.prisma.$queryRaw<[{ ahora: Date }]>`SELECT clock_timestamp() AT TIME ZONE 'UTC' AS ahora`;
    const candidatos = await new PrismaVencimientosRepository(this.prisma).candidatos(ahora, this.cursor, 100);
    for (const candidato of candidatos) await this.encolar(candidato);
    this.cursor = candidatos.length === 100 ? candidatos[99]!.id : undefined;
  }

  async encolar(c: CandidatoVencimiento): Promise<boolean> {
    return this.prisma.$transaction(async tx => {
      const filas = await tx.$queryRaw<{ fechaLimite: Date }[]>`SELECT t."fechaLimite" FROM "tareas" t
        JOIN "proyectos" p ON p."id" = t."proyectoId"
        JOIN "membresias" m ON m."espacioId" = p."espacioId" AND m."usuarioId" = ${c.responsableId}
        WHERE t."id" = ${c.id} AND t."responsableId" = ${c.responsableId}
          AND t."fechaLimite" = ${c.fechaLimite} AND t."estado" <> 'HECHA'
          AND NOT p."archivado" AND p."eliminadoEn" IS NULL FOR SHARE OF p, t, m`;
      if (!filas.length) return false;
      const [{ ahora }] = await tx.$queryRaw<[{ ahora: Date }]>`SELECT clock_timestamp() AT TIME ZONE 'UTC' AS ahora`;
      if (c.fechaLimite.getTime() - 86400000 > ahora.getTime()) return false;
      const vencida = c.fechaLimite <= ahora;
      return registrarCorreo(tx, {
        claveUnica: `${vencida ? 'vencfin' : 'venc24'}:${c.id}:${c.responsableId}:${c.fechaLimite.toISOString()}`,
        usuarioId: c.responsableId, tareaId: c.id,
        tipo: vencida ? 'TAREA_VENCIDA' : 'TAREA_POR_VENCER',
        ocurridoEn: new Date(c.fechaLimite.getTime() - (vencida ? 0 : 86400000)),
      });
    });
  }
}
