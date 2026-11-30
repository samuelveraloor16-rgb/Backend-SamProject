import { Prisma } from '@prisma/client';
import { ForbiddenException } from '@nestjs/common';
import type { ArgumentosProximosVencimientos, InstantaneaProximosVencimientos, ProximosVencimientosAsistentePort } from '../../dominio/puertos/proximos-vencimientos-asistente.port';
import { esVencida } from '../../dominio/metricas/progreso';
import { ventanaVencimientos } from '../../dominio/asistente/ventana-vencimientos';
import { PrismaService } from '../prisma/prisma.service';
import { errorLecturaAsistente } from './error-lectura-asistente';
import { PrismaListarTareasAsistente } from './prisma-listar-tareas-asistente';

/** Consulta específica de ventanas; reutiliza literalmente la guarda raíz16C sin alterar16C. */
export class PrismaProximosVencimientosAsistente implements ProximosVencimientosAsistentePort {
  constructor(private readonly prisma: PrismaService) {}

  async leerPagina(args: ArgumentosProximosVencimientos, usuarioId: string, espacioId: string): Promise<InstantaneaProximosVencimientos | null> {
    try {
      return await this.prisma.$transaction(async tx => {
        const proyecto = await tx.proyecto.findFirst({
          where: { id: args.proyectoId, espacioId, eliminadoEn: null,
            espacio: { membresias: { some: { usuarioId } } } },
          select: { espacioId: true, espacio: { select: { asistenteActivo: true } } },
        });
        if (!proyecto || proyecto.espacioId !== espacioId) return null;
        if (!proyecto.espacio.asistenteActivo) throw new ForbiddenException();
        const [reloj] = await tx.$queryRaw<{ corte: Date }[]>`SELECT statement_timestamp() AS corte`;
        if (!reloj || !Number.isFinite(reloj.corte.getTime())) throw new Error('Reloj no disponible');
        const corte = reloj.corte;
        const { desde, hastaExclusivo } = ventanaVencimientos(args.ventana, corte);
        const where: Prisma.TareaWhereInput = { proyectoId: args.proyectoId, estado: { not: 'HECHA' },
          fechaLimite: { not: null, gte: desde, lt: hastaExclusivo } };
        const total = await tx.tarea.count({ where });
        const contextos = await tx.tarea.findMany({ where, select: { id: true, proyectoId: true, tareaPadreId: true,
          tareaPadre: { select: { id: true, proyectoId: true, tareaPadreId: true } } } });
        if (contextos.length !== total || contextos.some(t => t.proyectoId !== args.proyectoId ||
          (t.tareaPadreId === null ? t.tareaPadre !== null : t.tareaPadre?.id !== t.tareaPadreId ||
            t.tareaPadre.proyectoId !== args.proyectoId || t.tareaPadre.tareaPadreId !== null))) return null;
        const totalPaginas = Math.ceil(total / args.pageSize);
        const filas = args.page > totalPaginas ? [] : await tx.tarea.findMany({ where,
          orderBy: [{ fechaLimite: 'asc' }, { id: 'asc' }],
          skip: (args.page - 1) * args.pageSize, take: args.pageSize,
          select: { id: true, titulo: true, estado: true, prioridad: true, fechaLimite: true,
            proyectoId: true, tareaPadreId: true, responsableId: true },
        });
        const ids = [...new Set(filas.flatMap(t => t.responsableId === null ? [] : [t.responsableId]))];
        const miembros = ids.length ? await tx.membresia.findMany({
          where: { espacioId, usuarioId: { in: ids } },
          select: { usuario: { select: { id: true, nombre: true } } },
        }) : [];
        const autorizados = new Map(miembros.map(m => [m.usuario.id, m.usuario]));
        return { espacioId, contextos, listado: {
          datos: filas.map(t => {
            // Comprobar invariantes, no filtrar después de paginar ni fabricar fechas/estados.
            if (t.fechaLimite === null || t.estado === 'HECHA') throw new Error('Proyección incoherente');
            const responsable = t.responsableId === null ? undefined : autorizados.get(t.responsableId);
            return { id: t.id, titulo: t.titulo, estado: t.estado, prioridad: t.prioridad,
              fechaLimite: t.fechaLimite.toISOString(), proyectoId: t.proyectoId, tareaPadreId: t.tareaPadreId,
              responsable: responsable ? { id: responsable.id, nombre: responsable.nombre } : null,
              vencida: esVencida(t, corte) };
          }),
          meta: { pagina: args.page, tamanoPagina: args.pageSize, total, totalPaginas },
          ventana: { tipo: args.ventana, zonaHoraria: 'UTC', desde: desde.toISOString(), hastaExclusivo: hastaExclusivo.toISOString() },
          calculadoEn: corte.toISOString(),
        } };
      }, { isolationLevel: 'RepeatableRead' });
    } catch (error) { errorLecturaAsistente(error); }
  }

  verificarRelacionesActuales(args: ArgumentosProximosVencimientos, instantanea: InstantaneaProximosVencimientos): Promise<boolean> {
    // Proyección16D es subtipo de listado16C; sin filtros16C, sin releer/recontar datos.
    return new PrismaListarTareasAsistente(this.prisma).verificarRelacionesActuales(
      { proyectoId: args.proyectoId, page: args.page, pageSize: args.pageSize }, instantanea);
  }
}
