import { Injectable } from '@nestjs/common';
import type { MetricasRepository } from '../../dominio/puertos/metricas.repository';
import { PrismaService } from '../prisma/prisma.service';
import { leerTareasContables, contarTareasFisicas } from './tareas-contables';
import { inicioVentanaSemanal } from '../../dominio/metricas/ritmo-semanal';
import { errorLecturaAsistente } from './error-lectura-asistente';

@Injectable()
export class PrismaMetricasRepository implements MetricasRepository {
  constructor(private readonly prisma: PrismaService) {}

  async leerInstantaneaVisible(proyectoId: string, usuarioId: string, proyeccion?: 'RESUMEN_ASISTENTE') {
    try {
      return await this.prisma.$transaction(async tx => {
        const [reloj] = await tx.$queryRaw<{ corte: Date }[]>`SELECT statement_timestamp() AT TIME ZONE 'UTC' AS corte`;
        if (!reloj) throw new Error('Reloj BD no disponible');
        const calculadoEn = reloj.corte;
        const proyecto = await tx.proyecto.findFirst({
          where: {
            id: proyectoId,
            eliminadoEn: null,
            espacio: { membresias: { some: { usuarioId } } },
          },
          select: { id: true, nombre: true, ...(proyeccion ? { espacioId: true, fechaInicio: true, fechaFin: true } : {}) },
        });
        if (!proyecto) return null;
        const resumenProyecto = proyeccion ? {
          espacioId: proyecto.espacioId,
          fechas: { fechaInicio: proyecto.fechaInicio, fechaFin: proyecto.fechaFin },
          miembros: (await tx.proyectoMiembro.findMany({
            where: { proyectoId: proyecto.id, usuario: { membresias: { some: { espacioId: proyecto.espacioId } } } },
            select: { usuario: { select: { id: true, nombre: true } } },
            orderBy: { usuarioId: 'asc' },
          })).map(({ usuario }) => ({ id: usuario.id, nombre: usuario.nombre })),
        } : undefined;
        const contables = await leerTareasContables(tx, proyecto.id);
        // §11 v1.8.2: conteos físicos en la MISMA transacción; segunda consulta
        // agregada válida, no lectura independiente ni N+1.
        const fisicos = await contarTareasFisicas(tx, proyecto.id);
        const frontera = await tx.fronteraHistorialFinalizaciones.findUnique({ where: { id: 1 }, select: { desde: true } });
        const inicio = inicioVentanaSemanal(calculadoEn);
        // Agregación acotada a cinco grupos, sin joins a tareas actuales (borrado/movimiento).
        // Devolver timestamp UTC sin zona, como el reloj, evita que pg/Prisma
        // desplace los inicios de semana al decodificar timestamptz localmente.
        const grupos = await tx.$queryRaw<{ inicio: Date; finalizaciones: number }[]>`
          SELECT date_trunc('week', "ocurridoEn" AT TIME ZONE 'UTC') AS inicio,
                 count(*)::integer AS finalizaciones
          FROM "eventos_finalizacion_tarea"
          WHERE "proyectoId" = ${proyecto.id}
            AND "tipo" = 'FINALIZADA' AND "contable" = true
             AND "ocurridoEn" >= ${inicio.toISOString()}::timestamptz AND "ocurridoEn" < ${calculadoEn.toISOString()}::timestamptz
          GROUP BY 1 ORDER BY 1 LIMIT 5`;
        return { proyecto: { id: proyecto.id, nombre: proyecto.nombre }, calculadoEn, contables, fisicos,
          ...(resumenProyecto ? { resumenProyecto } : {}), historial: {
            desde: frontera?.desde ?? null,
            // No hay evidencia persistida de activación continua de TODOS los escritores.
            coberturaAcreditada: false,
            evidencia: null,
            grupos,
          } };
      }, { isolationLevel: 'RepeatableRead' });
    } catch (error) {
      if (proyeccion) errorLecturaAsistente(error);
      throw error;
    }
  }
}
