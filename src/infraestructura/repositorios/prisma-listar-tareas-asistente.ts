import { Prisma } from '@prisma/client';
import { ForbiddenException } from '@nestjs/common';
import type { ArgumentosListarTareas, ContextoTareaListado, InstantaneaListadoAsistente, ListarTareasAsistentePort } from '../../dominio/puertos/listar-tareas-asistente.port';
import { esVencida, inicioDelDia } from '../../dominio/metricas/progreso';
import { PrismaService } from '../prisma/prisma.service';
import { errorLecturaAsistente } from './error-lectura-asistente';

const contextoSelect = { id: true, proyectoId: true, tareaPadreId: true,
  tareaPadre: { select: { id: true, proyectoId: true, tareaPadreId: true } } } as const;
const contextoVisible = (t: ContextoTareaListado, proyectoId: string) => t.proyectoId === proyectoId &&
  (t.tareaPadreId === null ? t.tareaPadre === null :
    t.tareaPadre?.id === t.tareaPadreId && t.tareaPadre.proyectoId === proyectoId && t.tareaPadre.tareaPadreId === null);

/** Sin inyección/registro público. Selecciones mínimas, exclusivamente lecturas. */
export class PrismaListarTareasAsistente implements ListarTareasAsistentePort {
  constructor(private readonly prisma: PrismaService) {}

  async leerPagina(args: ArgumentosListarTareas, usuarioId: string, espacioId: string): Promise<InstantaneaListadoAsistente | null> {
    try {
      return await this.prisma.$transaction(async tx => {
        const proyecto = await tx.proyecto.findFirst({
          where: { id: args.proyectoId, espacioId, eliminadoEn: null,
            espacio: { membresias: { some: { usuarioId } } } },
          select: { espacioId: true, espacio: { select: { asistenteActivo: true } } },
        });
        if (!proyecto || proyecto.espacioId !== espacioId) return null;
        // Flag cambia entre guarda inicial y snapshot: no leer/count datos nuevos.
        if (!proyecto.espacio.asistenteActivo) throw new ForbiddenException();
        if (args.responsableId && !await tx.membresia.findFirst({
          where: { espacioId, usuarioId: args.responsableId }, select: { usuarioId: true },
        })) return null;
        const [reloj] = await tx.$queryRaw<{ corte: Date }[]>`SELECT statement_timestamp() AS corte`;
        if (!reloj || !Number.isFinite(reloj.corte.getTime())) throw new Error('Reloj no disponible');
        const corte = reloj.corte;
        const where: Prisma.TareaWhereInput = { proyectoId: args.proyectoId,
          ...(args.estado ? { estado: args.estado } : {}),
          ...(args.prioridad ? { prioridad: args.prioridad } : {}),
          ...(args.responsableId ? { responsableId: args.responsableId } : {}),
          ...(args.vencidas ? { fechaLimite: { lt: inicioDelDia(corte) },
            AND: [{ estado: { not: 'HECHA' } }] } : {}),
        };
        const total = await tx.tarea.count({ where });
        // Testigos de todas las filas usadas para count, no solo la página expuesta.
        const contextos = await tx.tarea.findMany({ where, select: contextoSelect });
        if (contextos.length !== total || contextos.some(t => !contextoVisible(t, args.proyectoId))) return null;
        const totalPaginas = Math.ceil(total / args.pageSize);
        // Página arbitrariamente grande válida: nunca enviar skip fuera del Int de Prisma.
        const filas = args.page > totalPaginas ? [] : await tx.tarea.findMany({ where,
          orderBy: [{ fechaLimite: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
          skip: (args.page - 1) * args.pageSize, take: args.pageSize,
          select: { id: true, titulo: true, estado: true, prioridad: true, fechaLimite: true,
            proyectoId: true, tareaPadreId: true, responsableId: true },
        });
        const ids = [...new Set(filas.flatMap(t => t.responsableId === null ? [] : [t.responsableId]))];
        // No buscar Usuario global: solo miembros vigentes del espacio, sin nombre histórico.
        const miembros = ids.length ? await tx.membresia.findMany({
          where: { espacioId, usuarioId: { in: ids } },
          select: { usuario: { select: { id: true, nombre: true } } },
        }) : [];
        const autorizados = new Map(miembros.map(m => [m.usuario.id, m.usuario]));
        return { espacioId, contextos, listado: {
          datos: filas.map(t => {
            const responsable = t.responsableId === null ? undefined : autorizados.get(t.responsableId);
            return { id: t.id, titulo: t.titulo, estado: t.estado, prioridad: t.prioridad,
              fechaLimite: t.fechaLimite === null ? null : t.fechaLimite.toISOString(),
              proyectoId: t.proyectoId, tareaPadreId: t.tareaPadreId,
              responsable: responsable ? { id: responsable.id, nombre: responsable.nombre } : null,
              vencida: esVencida(t, corte) };
          }),
          meta: { pagina: args.page, tamanoPagina: args.pageSize, total, totalPaginas },
        } };
      }, { isolationLevel: 'RepeatableRead' });
    } catch (error) { errorLecturaAsistente(error); }
  }

  async verificarRelacionesActuales(args: ArgumentosListarTareas, instantanea: InstantaneaListadoAsistente): Promise<boolean> {
    try {
      // Deliberadamente Prisma RAÍZ; nunca tx ni reutilización del snapshot autorizado.
      const actuales = instantanea.contextos.length ? await this.prisma.tarea.findMany({
        where: { id: { in: instantanea.contextos.map(t => t.id) } },
        select: { ...contextoSelect, responsableId: true },
      }) : [];
      if (actuales.length !== instantanea.contextos.length) return false;
      const porId = new Map(actuales.map(t => [t.id, t]));
      for (const anterior of instantanea.contextos) {
        const actual = porId.get(anterior.id);
        if (!actual || !contextoVisible(actual, args.proyectoId) || actual.tareaPadreId !== anterior.tareaPadreId) return false;
        if (args.responsableId && actual.responsableId !== args.responsableId) return false;
      }
      const expuestos = instantanea.listado.datos.filter(t => t.responsable !== null);
      if (expuestos.some(t => porId.get(t.id)?.responsableId !== t.responsable!.id)) return false;
      const miembrosIds = [...new Set([...expuestos.map(t => t.responsable!.id), ...(args.responsableId ? [args.responsableId] : [])])];
      if (miembrosIds.length) {
        const miembros = await this.prisma.membresia.findMany({
          where: { espacioId: instantanea.espacioId, usuarioId: { in: miembrosIds } }, select: { usuarioId: true },
        });
        const vigentes = new Set(miembros.map(m => m.usuarioId));
        if (miembrosIds.some(id => !vigentes.has(id))) return false;
      }
      return true;
    } catch (error) { errorLecturaAsistente(error); }
  }
}
