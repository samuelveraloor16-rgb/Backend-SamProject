import { ForbiddenException } from '@nestjs/common';
import type { CargaPersonaRepository, InstantaneaCarga, TareaCarga } from '../../dominio/puertos/carga-persona.repository';
import { compararTextoCarga } from '../../dominio/metricas/carga-persona';
import { PrismaService } from '../prisma/prisma.service';
import { errorLecturaAsistente } from './error-lectura-asistente';

const referencia = { id: true, proyectoId: true, tareaPadreId: true } as const;
const tareaSelect = { ...referencia, responsableId: true, estado: true, fechaLimite: true,
  tareaPadre: { select: referencia }, subtareas: { select: referencia } } as const;
const claves = (ids: string[]) => [...ids].sort(compararTextoCarga);
const mismosIds = (a: string[], b: string[]) => JSON.stringify(claves(a)) === JSON.stringify(claves(b));
const firmaTareas = (tareas: TareaCarga[]) => JSON.stringify([...tareas].sort((a, b) => compararTextoCarga(a.id, b.id))
  .map(t => ({ ...t, subtareas: [...t.subtareas].sort((a, b) => compararTextoCarga(a.id, b.id)) })));
const candidatosDe = (tareas: TareaCarga[], proyecto: string[]) => [...new Set([...proyecto,
  ...tareas.filter(t => t.subtareas.length === 0 && t.responsableId !== null).map(t => t.responsableId!)])];

/** Lecturas completas sin paginación. Sin DI pública ni escrituras. Testigos O(total tareas + vínculos). */
export class PrismaCargaPersonaRepository implements CargaPersonaRepository {
  constructor(private readonly prisma: PrismaService) {}

  async leerVisible(proyectoId: string, usuarioId: string, espacioId: string): Promise<InstantaneaCarga | null> {
    try {
      return await this.prisma.$transaction(async tx => {
        // Acreditar scope ANTES de leer/agregar población, incluso en la instantánea.
        const proyecto = await tx.proyecto.findFirst({ where: { id: proyectoId, espacioId, eliminadoEn: null,
          espacio: { membresias: { some: { usuarioId } } } },
        select: { espacioId: true, espacio: { select: { asistenteActivo: true } } } });
        if (!proyecto || proyecto.espacioId !== espacioId) return null;
        if (!proyecto.espacio.asistenteActivo) throw new ForbiddenException();
        const [reloj] = await tx.$queryRaw<{ corte: Date }[]>`SELECT statement_timestamp() AS corte`;
        if (!reloj || !(reloj.corte instanceof Date) || !Number.isFinite(reloj.corte.getTime())) throw new Error('Reloj no disponible');
        const tareas = await tx.tarea.findMany({ where: { proyectoId }, select: tareaSelect });
        const totalTareas = await tx.tarea.count({ where: { proyectoId } });
        const vinculos = await tx.proyectoMiembro.findMany({ where: { proyectoId }, select: { usuarioId: true } });
        const totalMiembrosProyecto = await tx.proyectoMiembro.count({ where: { proyectoId } });
        const miembrosProyecto = vinculos.map(m => m.usuarioId);
        const candidatos = candidatosDe(tareas, miembrosProyecto);
        const where = { espacioId, usuarioId: { in: candidatos } };
        // Solo la membresía vigente autoriza leer nombre; jamás Usuario global/histórico.
        const vigentes = await tx.membresia.findMany({ where, select: { usuario: { select: { id: true, nombre: true } } } });
        const totalMiembrosVigentes = await tx.membresia.count({ where });
        return { proyectoId, espacioId, calculadoEn: reloj.corte, tareas, totalTareas, miembrosProyecto,
          totalMiembrosProyecto, miembrosVigentes: vigentes.map(m => m.usuario), totalMiembrosVigentes };
      }, { isolationLevel: 'RepeatableRead' });
    } catch (error) { errorLecturaAsistente(error); }
  }

  async verificarActual(proyectoId: string, usuarioId: string, anterior: InstantaneaCarga): Promise<boolean> {
    try {
      // RAÍZ, fuera del RepeatableRead anterior. No calcula cifras ni refresca el payload.
      const proyecto = await this.prisma.proyecto.findFirst({ where: { id: proyectoId, espacioId: anterior.espacioId,
        eliminadoEn: null, espacio: { membresias: { some: { usuarioId } } } },
      select: { espacioId: true, espacio: { select: { asistenteActivo: true } } } });
      if (!proyecto || proyecto.espacioId !== anterior.espacioId || anterior.proyectoId !== proyectoId) return false;
      if (!proyecto.espacio.asistenteActivo) throw new ForbiddenException();
      // Toda la estructura: detecta movimientos, nuevas/borradas subtareas y padres excluidos.
      const actuales = await this.prisma.tarea.findMany({ where: { proyectoId }, select: tareaSelect });
      if (firmaTareas(actuales) !== firmaTareas(anterior.tareas)) return false;
      const vinculos = await this.prisma.proyectoMiembro.findMany({ where: { proyectoId }, select: { usuarioId: true } });
      if (!mismosIds(vinculos.map(m => m.usuarioId), anterior.miembrosProyecto)) return false;
      const candidatos = candidatosDe(anterior.tareas, anterior.miembrosProyecto);
      // Incluye negativos del snapshot: una incorporación cambiaría EXMIEMBROS/personas.
      const vigentes = await this.prisma.membresia.findMany({
        where: { espacioId: anterior.espacioId, usuarioId: { in: candidatos } }, select: { usuarioId: true } });
      return mismosIds(vigentes.map(m => m.usuarioId), anterior.miembrosVigentes.map(m => m.id));
    } catch (error) { errorLecturaAsistente(error); }
  }
}
