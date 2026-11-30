import { ForbiddenException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { MetricasService } from '../../aplicacion/metricas/metricas.service';
import type { EstimacionIndisponiblePort, LecturaEstimacion, TestigoEstimacion } from '../../dominio/puertos/estimacion-indisponible.port';
import { PrismaService } from '../prisma/prisma.service';
import { PrismaMetricasRepository } from './prisma-metricas.repository';
import { errorLecturaAsistente } from './error-lectura-asistente';

const referencia = { id: true, proyectoId: true, tareaPadreId: true } as const;
const seleccion = { ...referencia, estado: true, fechaLimite: true,
  tareaPadre: { select: referencia }, subtareas: { select: referencia } } as const;
const ordenar = <T extends { id: string }>(xs: T[]) => [...xs].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const firma = (xs: TestigoEstimacion[]) => JSON.stringify(ordenar(xs).map(t => ({
  id: t.id, proyectoId: t.proyectoId, tareaPadreId: t.tareaPadreId, estado: t.estado,
  fechaLimite: t.fechaLimite?.toISOString() ?? null, tareaPadre: t.tareaPadre,
  subtareas: ordenar(t.subtareas),
})));

/** Acredita estructura/selección, NO calcula ningún contador RF22. */
function coherente(xs: TestigoEstimacion[], proyectoId: string): boolean {
  const porId = new Map(xs.map(t => [t.id, t]));
  const hijos = new Map(xs.map(t => [t.id, new Set(t.subtareas.map(h => h.id))]));
  if (porId.size !== xs.length) return false;
  return xs.every(t => t.proyectoId === proyectoId &&
    ['PENDIENTE', 'EN_CURSO', 'HECHA'].includes(t.estado) &&
    (t.fechaLimite === null || (t.fechaLimite instanceof Date && Number.isFinite(t.fechaLimite.getTime()))) &&
    (t.tareaPadreId === null ? t.tareaPadre === null :
      t.tareaPadre?.id === t.tareaPadreId && t.tareaPadre.proyectoId === proyectoId &&
      t.tareaPadre.tareaPadreId === null && hijos.get(t.tareaPadreId)?.has(t.id)) &&
    hijos.get(t.id)!.size === t.subtareas.length &&
    t.subtareas.every(h => h.proyectoId === proyectoId && h.tareaPadreId === t.id &&
      porId.get(h.id)?.tareaPadreId === t.id) &&
    !(t.tareaPadreId !== null && t.subtareas.length > 0));
}

/** Composición privada: RF22 ejecuta SU transacción/consulta/cálculo originales.
 * El proxy local solo amplía select de esa consulta con testigos; conserva where.
 * No sustituye la BD ni suprime/nida transacciones. No se registra en DI pública. */
export class PrismaEstimacionIndisponible implements EstimacionIndisponiblePort {
  constructor(private readonly prisma: PrismaService) {}

  async leer(proyectoId: string, usuarioId: string, espacioId: string): Promise<LecturaEstimacion | null> {
    try {
      let testigos: TestigoEstimacion[] | undefined;
      let capturadas: TestigoEstimacion[] | undefined;
      let transacciones = 0;
      const prismaLocal = new Proxy(this.prisma, { get: (root, clave) => {
        if (clave !== '$transaction') throw new Error('Acceso RF22 no previsto');
        return async <T>(leer: (tx: Prisma.TransactionClient) => Promise<T>, opciones: { isolationLevel?: string }) => {
          if (++transacciones !== 1 || typeof leer !== 'function' || opciones?.isolationLevel !== 'RepeatableRead') throw new Error('Transacción RF22 incompatible');
          return root.$transaction(async tx => {
            const tarea = new Proxy(tx.tarea, { get: (delegate, metodo) => {
              if (metodo !== 'findMany') throw new Error('Consulta RF22 no prevista');
              return async (args: Prisma.TareaFindManyArgs) => {
                // Fail closed ante cualquier evolución de la selección RF22. Nunca reemplazar where.
                if (capturadas || JSON.stringify(args) !== JSON.stringify({
                  where: { proyectoId, subtareas: { none: {} } }, select: { estado: true, fechaLimite: true },
                })) throw new Error('Población RF22 incompatible');
                capturadas = await delegate.findMany({ ...args, select: seleccion });
                return capturadas;
              };
            } });
            const txLocal = new Proxy(tx, { get: (target, key) => {
              if (key === 'tarea') return tarea;
              const valor: unknown = Reflect.get(target, key);
              return typeof valor === 'function' ? valor.bind(target) : valor;
            } });
            const resultado = await leer(txLocal);
            if (resultado === null) return resultado;
            const contexto = await tx.proyecto.findFirst({ where: { id: proyectoId, espacioId, eliminadoEn: null,
              espacio: { membresias: { some: { usuarioId } } } },
            select: { espacioId: true, espacio: { select: { asistenteActivo: true } } } });
            if (!contexto || contexto.espacioId !== espacioId) throw new Error('Contexto RF22 incompatible');
            if (!contexto.espacio.asistenteActivo) throw new ForbiddenException();
            testigos = await tx.tarea.findMany({ where: { proyectoId }, select: seleccion });
            if (!capturadas || !coherente(testigos, proyectoId) ||
              firma(capturadas) !== firma(testigos.filter(t => t.subtareas.length === 0))) throw new Error('Testigos RF22 incoherentes');
            return resultado;
          }, { isolationLevel: 'RepeatableRead' });
        };
      } });
      const metricas = await new MetricasService(new PrismaMetricasRepository(prismaLocal)).obtener(proyectoId, usuarioId);
      if (!testigos || transacciones !== 1) throw new Error('Testigos ausentes');
      return { proyectoId, espacioId, metricas, testigos };
    } catch (error) { errorLecturaAsistente(error); }
  }

  async verificarActual(proyectoId: string, usuarioId: string, lectura: LecturaEstimacion): Promise<boolean> {
    try {
      if (lectura.proyectoId !== proyectoId || lectura.metricas.proyectoId !== proyectoId) return false;
      // RAÍZ actual, independiente de la instantánea anterior. No refresca/recalcula métricas.
      const p = await this.prisma.proyecto.findFirst({ where: { id: proyectoId, espacioId: lectura.espacioId,
        eliminadoEn: null, espacio: { membresias: { some: { usuarioId } } } },
      select: { espacioId: true, espacio: { select: { asistenteActivo: true } } } });
      if (!p || p.espacioId !== lectura.espacioId) return false;
      if (!p.espacio.asistenteActivo) throw new ForbiddenException();
      const actuales = await this.prisma.tarea.findMany({ where: { proyectoId }, select: seleccion });
      return coherente(actuales, proyectoId) && firma(actuales) === firma(lectura.testigos);
    } catch (error) { errorLecturaAsistente(error); }
  }
}
