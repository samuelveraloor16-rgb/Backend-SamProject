import type { Prisma, PrismaClient } from '../../../.artifacts/operacion-global-prisma/client';
import type { CorteDirectorioGlobal, EspacioDirectorioGlobal, PaginaInternaGlobal, PosicionDirectorioGlobal, TotalesStockGlobal, UsuarioDirectorioGlobal } from '../../dominio/operacion-global/consultas-globales';
import type { ConsultasOperacionGlobal, InstantaneaConsultasGlobal, MinimizacionConsultasGlobal } from '../../dominio/puertos/consultas-operacion-global.port';
import { ErrorSeguridadGlobal } from '../../aplicacion/operacion-global/error-seguridad-global';

export interface RelojBdConsultasGlobal {
  /** Reloj UTC BD dentro del tx recibido. RelojBdGlobal satisface este puerto;
   * sin reloj local/fallback ni consulta al construir/importar. */
  ahora(tx: Prisma.TransactionClient): Promise<Date>;
}
type Cliente = Pick<PrismaClient, '$transaction'>;
type FilaOrdenada = { id: string; creadoEn: Date };

/** SOLO lecturas de Usuario/EspacioDeTrabajo/Membresia/Proyecto actuales.
 * No PrismaService, conexión, SQL, constructor de PrismaClient, modelos G2,
 * provider Nest ni dependencia de tablas/grants de operadores como bypass.
 */
export class PrismaConsultasOperacionGlobal implements ConsultasOperacionGlobal {
  constructor(
    private readonly prisma: Cliente,
    private readonly reloj: RelojBdConsultasGlobal,
    private readonly minimizacion: MinimizacionConsultasGlobal,
  ) {}

  async enInstantanea<T>(leer: (tx: InstantaneaConsultasGlobal) => Promise<T>): Promise<T> {
    try {
      return await this.prisma.$transaction(async tx => {
        const ahora = await this.reloj.ahora(tx);
        if (!(ahora instanceof Date) || !Number.isFinite(ahora.getTime())) throw new ErrorSeguridadGlobal(503);
        return leer({
          ahora: new Date(ahora),
          resumen: () => this.resumen(tx, ahora),
          usuarios: corte => this.usuarios(tx, corte),
          espacios: (corte, esPersonal) => this.espacios(tx, corte, esPersonal),
        });
      }, { isolationLevel: 'RepeatableRead' });
    } catch (error) {
      if (error instanceof ErrorSeguridadGlobal) throw error;
      throw new ErrorSeguridadGlobal(503);
    }
  }

  private async resumen(tx: Prisma.TransactionClient, corte: Date): Promise<TotalesStockGlobal> {
    // Tres consultas de agregación, grupos acotados (2 espacios /4 proyectos).
    // No cargas de usuarios/espacios/proyectos ni joins que multipliquen stock.
    const usuarios = await tx.usuario.count({ where: { creadoEn: { lte: corte } } });
    const espacios = await tx.espacioDeTrabajo.groupBy({
      by: ['esPersonal'], where: { creadoEn: { lte: corte } }, _count: { _all: true },
    });
    const proyectos = await tx.proyecto.groupBy({
      by: ['archivado', 'esBandejaDeEntrada'],
      where: { eliminadoEn: null, creadoEn: { lte: corte } }, _count: { _all: true },
    });
    const personales = espacios.find(s => s.esPersonal)?._count._all ?? 0;
    const equipo = espacios.find(s => !s.esPersonal)?._count._all ?? 0;
    const contar = (archivado: boolean, bandeja: boolean) =>
      proyectos.find(p => p.archivado === archivado && p.esBandejaDeEntrada === bandeja)?._count._all ?? 0;
    const bandejasActivas = contar(false, true);
    const bandejasArchivadas = contar(true, true);
    return {
      usuariosRegistrados: usuarios, espaciosExistentes: personales + equipo,
      espaciosPersonales: personales, espaciosEquipo: equipo,
      proyectosActivos: contar(false, false), proyectosArchivados: contar(true, false),
      bandejasExistentes: bandejasActivas + bandejasArchivadas, bandejasActivas, bandejasArchivadas,
    };
  }

  private async usuarios(tx: Prisma.TransactionClient, corte: CorteDirectorioGlobal): Promise<PaginaInternaGlobal<UsuarioDirectorioGlobal>> {
    this.validarCorte(corte);
    const filas = await tx.usuario.findMany({
      where: this.where(corte), orderBy: [{ creadoEn: 'asc' }, { id: 'asc' }], take: corte.limite + 1,
      select: { id: true, creadoEn: true, email: true, _count: { select: { membresias: true } } },
    });
    const visibles = filas.slice(0, corte.limite);
    const datos: UsuarioDirectorioGlobal[] = [];
    for (const fila of visibles) {
      const emailMascarado = await this.minimizacion.emailMascarado(fila.email);
      // Defensa contra adaptador omitido/identidad accidental, sin inventar máscara.
      if (typeof emailMascarado !== 'string' || !emailMascarado || emailMascarado.toLowerCase() === fila.email.toLowerCase()) throw new ErrorSeguridadGlobal(503);
      datos.push({ referencia: await this.referencia('USUARIO', fila.id), emailMascarado, totalEspacios: fila._count.membresias });
    }
    return { datos, siguiente: this.siguiente(filas, corte.limite) };
  }

  private async espacios(tx: Prisma.TransactionClient, corte: CorteDirectorioGlobal, esPersonal: boolean | null): Promise<PaginaInternaGlobal<EspacioDirectorioGlobal>> {
    this.validarCorte(corte);
    if (esPersonal !== null && typeof esPersonal !== 'boolean') throw new ErrorSeguridadGlobal(400);
    const filas = await tx.espacioDeTrabajo.findMany({
      where: { ...this.where(corte), ...(esPersonal === null ? {} : { esPersonal }) },
      orderBy: [{ creadoEn: 'asc' }, { id: 'asc' }], take: corte.limite + 1,
      select: { id: true, creadoEn: true, esPersonal: true, _count: { select: { membresias: true } } },
    });
    const visibles = filas.slice(0, corte.limite);
    // UNA agregación para la página, como máximo100 IDs/200 grupos. Archivados
    // incluidos; eliminadoEn=null; Bandeja separada. Nunca una query por espacio.
    const grupos = visibles.length ? await tx.proyecto.groupBy({
      by: ['espacioId', 'esBandejaDeEntrada'],
      where: { espacioId: { in: visibles.map(s => s.id) }, eliminadoEn: null }, _count: { _all: true },
    }) : [];
    const conteos = new Map<string, { ordinarios: number; bandejas: number }>();
    for (const g of grupos) {
      const acumulado = conteos.get(g.espacioId) ?? { ordinarios: 0, bandejas: 0 };
      if (g.esBandejaDeEntrada) acumulado.bandejas = g._count._all;
      else acumulado.ordinarios = g._count._all;
      conteos.set(g.espacioId, acumulado);
    }
    const datos: EspacioDirectorioGlobal[] = [];
    for (const fila of visibles) {
      const c = conteos.get(fila.id);
      datos.push({ referencia: await this.referencia('ESPACIO', fila.id), esPersonal: fila.esPersonal,
        totalMiembros: fila._count.membresias, totalProyectosOrdinarios: c?.ordinarios ?? 0, totalBandejas: c?.bandejas ?? 0 });
    }
    return { datos, siguiente: this.siguiente(filas, corte.limite) };
  }

  private where(c: CorteDirectorioGlobal) {
    return {
      ...(c.idExacto === null ? {} : { id: c.idExacto }), creadoEn: { lte: c.corte },
      ...(c.despues === null ? {} : { OR: [
        { creadoEn: { gt: c.despues.creadoEn } },
        { creadoEn: c.despues.creadoEn, id: { gt: c.despues.id } },
      ] }),
    };
  }
  private siguiente(filas: readonly FilaOrdenada[], limite: number): PosicionDirectorioGlobal | null {
    const ultima = filas[limite - 1];
    return filas.length > limite && ultima ? { id: ultima.id, creadoEn: new Date(ultima.creadoEn) } : null;
  }
  private async referencia(categoria: 'USUARIO' | 'ESPACIO', id: string) {
    const ref = await this.minimizacion.referencia(categoria, id);
    if (typeof ref !== 'string' || !ref || ref === id) throw new ErrorSeguridadGlobal(503);
    return ref;
  }
  private validarCorte(c: CorteDirectorioGlobal) {
    if (!Number.isInteger(c.limite) || c.limite < 1 || c.limite > 100
      || !(c.corte instanceof Date) || !Number.isFinite(c.corte.getTime())
      || (c.idExacto !== null && (typeof c.idExacto !== 'string' || !c.idExacto))
      || (c.despues !== null && (!(c.despues.creadoEn instanceof Date) || !Number.isFinite(c.despues.creadoEn.getTime())
        || c.despues.creadoEn > c.corte || typeof c.despues.id !== 'string' || !c.despues.id))) throw new ErrorSeguridadGlobal(400);
  }
}
