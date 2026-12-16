import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { MetricasRepository } from '../../dominio/puertos/metricas.repository';
import type { TestigoEstimacion } from '../../dominio/puertos/estimacion-indisponible.port';
import { LecturaAsistenteNoDisponible } from '../../dominio/puertos/resumen-proyecto-asistente.port';
import { PrismaService } from '../prisma/prisma.service';
import { PrismaMetricasRepository } from './prisma-metricas.repository';
import { clonarInterno17A } from '../../aplicacion/asistente/datos-seguros-17a';

const ref = { id: true, proyectoId: true, tareaPadreId: true } as const;
const seleccion = { ...ref, estado: true, fechaLimite: true,
  tareaPadre: { select: ref }, subtareas: { select: ref } } as const;
const ordenar = <T extends { id: string }>(xs: T[]) => [...xs].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
function firma(xs: TestigoEstimacion[]): string {
  return JSON.stringify(ordenar(xs).map(t => ({ id: t.id, proyectoId: t.proyectoId, tareaPadreId: t.tareaPadreId,
    estado: t.estado, fechaLimite: t.fechaLimite?.toISOString() ?? null, tareaPadre: t.tareaPadre, subtareas: ordenar(t.subtareas) })));
}
function coherente(xs: TestigoEstimacion[], p: string): boolean {
  const mapa = new Map(xs.map(t => [t.id, t]));
  const hijos = new Map(xs.map(t => [t.id, new Set(t.subtareas.map(h => h.id))]));
  return mapa.size === xs.length && xs.every(t => t.proyectoId === p &&
    ['PENDIENTE', 'EN_CURSO', 'HECHA'].includes(t.estado) &&
    (t.fechaLimite === null || (t.fechaLimite instanceof Date && Number.isFinite(t.fechaLimite.getTime()))) &&
    (t.tareaPadreId === null ? t.tareaPadre === null : t.subtareas.length === 0 &&
      t.tareaPadre?.id === t.tareaPadreId && t.tareaPadre.proyectoId === p && t.tareaPadre.tareaPadreId === null &&
      hijos.get(t.tareaPadreId)?.has(t.id)) &&
    hijos.get(t.id)!.size === t.subtareas.length &&
    t.subtareas.every(h => h.proyectoId === p && h.tareaPadreId === t.id && mapa.get(h.id)?.tareaPadreId === t.id));
}
function exacto(actual: unknown, esperado: unknown): void {
  if (JSON.stringify(actual) !== JSON.stringify(esperado)) throw new LecturaAsistenteNoDisponible();
}

/** Instancia por invocación. Sidecar SOLO privado; la transacción real sigue siendo RF22. */
export class PrismaResumenRetenido17A implements MetricasRepository {
  #testigos?: TestigoEstimacion[];
  #miembros?: Array<{ id: string; nombre: string }>;
  #lecturas = 0;
  constructor(private readonly prisma: PrismaService, private readonly p: string,
    private readonly u: string, private readonly e: string) {}

  async leerInstantaneaVisible(p: string, u: string, proyeccion?: 'RESUMEN_ASISTENTE') {
    if (++this.#lecturas !== 1 || p !== this.p || u !== this.u || proyeccion !== 'RESUMEN_ASISTENTE')
      throw new LecturaAsistenteNoDisponible();
    let transacciones = 0;
    let hojas: TestigoEstimacion[] | undefined;
    let miembros: Array<{ id: string; nombre: string }> | undefined;
    let proyectoLeido = false;
    const local = new Proxy(this.prisma, { get: (root, clave) => {
      if (clave !== '$transaction') throw new LecturaAsistenteNoDisponible();
      return async <T>(callback: (tx: Prisma.TransactionClient) => Promise<T>, opciones: unknown) => {
        exacto(opciones, { isolationLevel: 'RepeatableRead' });
        if (++transacciones !== 1) throw new LecturaAsistenteNoDisponible();
        return root.$transaction(async tx => {
          let raws = 0; let frontera = false; let corte: Date | undefined;
          const proyecto = new Proxy(tx.proyecto, { get: (delegate, metodo) => {
            if (metodo !== 'findFirst') throw new LecturaAsistenteNoDisponible();
            return async (args: Prisma.ProyectoFindFirstArgs) => {
              if (proyectoLeido) throw new LecturaAsistenteNoDisponible();
              proyectoLeido = true;
              exacto(args, { where: { id: p, eliminadoEn: null, espacio: { membresias: { some: { usuarioId: u } } } },
                select: { id: true, nombre: true, espacioId: true, fechaInicio: true, fechaFin: true } });
              const original = await delegate.findFirst(args);
              if (!original) return null;
              if (original.id !== p || original.espacioId !== this.e) throw new NotFoundException();
              const contexto = await tx.proyecto.findFirst({ where: { id: p, espacioId: this.e, eliminadoEn: null,
                espacio: { membresias: { some: { usuarioId: u } } } },
              select: { espacioId: true, espacio: { select: { asistenteActivo: true } } } });
              if (!contexto) throw new NotFoundException();
              if (contexto.espacioId !== this.e) throw new LecturaAsistenteNoDisponible();
              if (!contexto.espacio.asistenteActivo) throw new ForbiddenException();
              return original;
            };
          } });
          const proyectoMiembro = new Proxy(tx.proyectoMiembro, { get: (delegate, metodo) => {
            if (metodo !== 'findMany') throw new LecturaAsistenteNoDisponible();
            return async (args: Prisma.ProyectoMiembroFindManyArgs) => {
              if (!proyectoLeido || miembros) throw new LecturaAsistenteNoDisponible();
              exacto(args, { where: { proyectoId: p, usuario: { membresias: { some: { espacioId: this.e } } } },
                select: { usuario: { select: { id: true, nombre: true } } }, orderBy: { usuarioId: 'asc' } });
              const filas = await delegate.findMany({ where: args.where,
                select: { usuario: { select: { id: true, nombre: true } } }, orderBy: { usuarioId: 'asc' } });
              miembros = clonarInterno17A(filas.map(m => ({ id: m.usuario.id, nombre: m.usuario.nombre })));
              if (new Set(miembros.map(m => m.id)).size !== miembros.length) throw new LecturaAsistenteNoDisponible();
              return filas;
            };
          } });
          const tarea = new Proxy(tx.tarea, { get: (delegate, metodo) => {
            if (metodo !== 'findMany') throw new LecturaAsistenteNoDisponible();
            return async (args: Prisma.TareaFindManyArgs) => {
              if (!miembros || hojas) throw new LecturaAsistenteNoDisponible();
              exacto(args, { where: { proyectoId: p, subtareas: { none: {} } }, select: { estado: true, fechaLimite: true } });
              hojas = clonarInterno17A(await delegate.findMany({ where: args.where, select: seleccion }));
              return hojas.map(t => ({ estado: t.estado, fechaLimite: t.fechaLimite === null ? null : new Date(t.fechaLimite) }));
            };
          } });
          const txLocal = new Proxy(tx, { get: (target, key) => {
            if (key === 'proyecto') return proyecto;
            if (key === 'proyectoMiembro') return proyectoMiembro;
            if (key === 'tarea') return tarea;
            if (key === 'fronteraHistorialFinalizaciones') return { findUnique: async (args: unknown) => {
              if (frontera) throw new LecturaAsistenteNoDisponible(); frontera = true;
              exacto(args, { where: { id: 1 }, select: { desde: true } });
              return target.fronteraHistorialFinalizaciones.findUnique({ where: { id: 1 }, select: { desde: true } });
            } };
            if (key === '$queryRaw') return async (sql: TemplateStringsArray, ...args: unknown[]) => {
              const forma = sql.join('?').replace(/\s+/g, ' ').trim();
              if (++raws === 1) {
                if (forma !== "SELECT statement_timestamp() AT TIME ZONE 'UTC' AS corte" || args.length) throw new LecturaAsistenteNoDisponible();
                const r = await target.$queryRaw<{ corte: Date }[]>(sql);
                corte = r[0]?.corte;
                if (!(corte instanceof Date) || !Number.isFinite(corte.getTime())) throw new LecturaAsistenteNoDisponible();
                return r;
              }
              if (raws === 2) {
                const fisicos = `SELECT count(*) FILTER (WHERE "tareaPadreId" IS NULL)::integer AS "tareasPrincipales", count(*) FILTER (WHERE "tareaPadreId" IS NOT NULL)::integer AS "subtareas" FROM "tareas" WHERE "proyectoId" = ?`;
                if (!hojas || forma !== fisicos || args.length !== 1 || args[0] !== p) throw new LecturaAsistenteNoDisponible();
                return target.$queryRaw(sql, ...args);
              }
              const esperado = `SELECT date_trunc('week', "ocurridoEn" AT TIME ZONE 'UTC') AS inicio, count(*)::integer AS finalizaciones FROM "eventos_finalizacion_tarea" WHERE "proyectoId" = ? AND "tipo" = 'FINALIZADA' AND "contable" = true AND "ocurridoEn" >= ?::timestamptz AND "ocurridoEn" < ?::timestamptz GROUP BY 1 ORDER BY 1 LIMIT 5`;
              if (raws !== 3 || forma !== esperado || args.length !== 3 || args[0] !== p ||
                typeof args[1] !== 'string' || !Number.isFinite(Date.parse(args[1])) || args[2] !== corte?.toISOString()) throw new LecturaAsistenteNoDisponible();
              return target.$queryRaw(sql, ...args);
            };
            throw new LecturaAsistenteNoDisponible();
          } });
          const resultado = await callback(txLocal);
          if (resultado === null) return resultado;
          const todos = await tx.tarea.findMany({ where: { proyectoId: p }, select: seleccion });
          if (!hojas || !miembros || raws !== 3 || !frontera || !coherente(todos, p) || firma(hojas) !== firma(todos.filter(t => t.subtareas.length === 0)))
            throw new LecturaAsistenteNoDisponible();
          this.#testigos = clonarInterno17A(todos);
          this.#miembros = clonarInterno17A(miembros);
          return resultado;
        }, { isolationLevel: 'RepeatableRead' });
      };
    } });
    const resultado = await new PrismaMetricasRepository(local).leerInstantaneaVisible(p, u, proyeccion);
    if (resultado) {
      if (!this.#testigos || !this.#miembros || resultado.resumenProyecto?.espacioId !== this.e)
        throw new LecturaAsistenteNoDisponible();
      exacto(resultado.resumenProyecto.miembros, this.#miembros);
    }
    return resultado;
  }

  async verificarActual(): Promise<boolean> {
    if (!this.#testigos || !this.#miembros || this.#lecturas !== 1) return false;
    const actuales = await this.prisma.tarea.findMany({ where: { proyectoId: this.p }, select: seleccion });
    if (!coherente(actuales, this.p) || firma(actuales) !== firma(this.#testigos)) return false;
    const miembros = await this.prisma.proyectoMiembro.findMany({ where: { proyectoId: this.p,
      usuario: { membresias: { some: { espacioId: this.e } } } }, select: { usuarioId: true } });
    const ids = miembros.map(m => m.usuarioId).sort();
    return JSON.stringify(ids) === JSON.stringify(this.#miembros.map(m => m.id).sort());
  }
}
