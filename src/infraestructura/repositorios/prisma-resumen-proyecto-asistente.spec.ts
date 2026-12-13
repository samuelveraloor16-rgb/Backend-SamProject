import { Prisma } from '@prisma/client';
import { JwtService } from '@nestjs/jwt';
import { MetricasService } from '../../aplicacion/metricas/metricas.service';
import { ObtenerResumenProyecto } from '../../aplicacion/asistente/obtener-resumen-proyecto';
import { LecturaAsistenteNoDisponible } from '../../dominio/puertos/resumen-proyecto-asistente.port';
import type { UsuarioEntity } from '../../dominio/puertos/usuario.repository';
import { PrismaService } from '../prisma/prisma.service';
import { JwtIdentidadAsistente } from '../seguridad/jwt-identidad-asistente';
import { PrismaAccesoResumenProyecto } from './prisma-acceso-resumen-proyecto';
import { PrismaMetricasRepository } from './prisma-metricas.repository';

const corte = new Date('2026-11-28T12:30:00Z');
describe('16B adaptadores y composición (dobles contractuales, NO evidencia PostgreSQL)', () => {
  let actual: { espacioId: string; asistenteActivo: boolean; visible: boolean; version: number; usuarioExiste: boolean };
  let rootFind: jest.Mock;
  let snapshotFind: jest.Mock;
  let miembrosFind: jest.Mock;
  let transaction: jest.Mock;
  let db: PrismaService;
  let metricas: MetricasService;
  let tool: ObtenerResumenProyecto;
  let duranteLectura: () => void;
  beforeEach(() => {
    actual = { espacioId: 'e1', asistenteActivo: true, visible: true, version: 0, usuarioExiste: true };
    duranteLectura = () => {};
    rootFind = jest.fn(async ({ where, select }) => {
      expect(where).toEqual({ id: 'p1', eliminadoEn: null, espacio: { membresias: { some: { usuarioId: 'consultante' } } } });
      expect(select).toEqual({ espacioId: true, espacio: { select: { asistenteActivo: true } } });
      return actual.visible ? { espacioId: actual.espacioId, espacio: { asistenteActivo: actual.asistenteActivo } } : null;
    });
    snapshotFind = jest.fn(async ({ select }) => {
      expect(select).toEqual({ id: true, nombre: true, espacioId: true, fechaInicio: true, fechaFin: true });
      return { id: 'p1', nombre: 'Bandeja o archivado', espacioId: 'e1', fechaInicio: null, fechaFin: corte };
    });
    miembrosFind = jest.fn(async ({ where, select, orderBy, take }) => {
      expect(where).toEqual({ proyectoId: 'p1', usuario: { membresias: { some: { espacioId: 'e1' } } } });
      expect(select).toEqual({ usuario: { select: { id: true, nombre: true } } });
      expect(orderBy).toEqual({ usuarioId: 'asc' }); expect(take).toBeUndefined();
      // Dobles aplican semántica esperada del predicado; no prueban join SQL.
      const relacionesProyecto = [
        { usuarioId: 'vigente', nombre: 'Nombre actual', espacios: ['e1'] },
        { usuarioId: 'exmiembro', nombre: 'Excluir', espacios: ['e2'] },
        { usuarioId: 'sinMembresia', nombre: 'Excluir', espacios: [] },
      ];
      return relacionesProyecto.filter(u => u.espacios.includes(where.usuario.membresias.some.espacioId))
        .map(u => ({ usuario: { id: u.usuarioId, nombre: u.nombre } }));
    });
    const tx = {
      proyecto: { findFirst: snapshotFind }, proyectoMiembro: { findMany: miembrosFind },
      tarea: { findMany: jest.fn(async () => {
        duranteLectura();
        return [{ estado: 'HECHA', fechaLimite: null }, { estado: 'PENDIENTE', fechaLimite: null }];
      }) },
      fronteraHistorialFinalizaciones: { findUnique: jest.fn(async () => ({ desde: null })) },
      $queryRaw: jest.fn(async (sql: TemplateStringsArray) => {
        const query = sql.join('');
        if (query.includes('statement_timestamp')) return [{ corte }];
        if (query.includes('tareaPadreId')) return [{ tareasPrincipales: 2, subtareas: 0 }];
        return [];
      }),
    };
    transaction = jest.fn(async (fn, options) => {
      expect(options).toEqual({ isolationLevel: 'RepeatableRead' }); return fn(tx);
    });
    db = { $transaction: transaction, proyecto: { findFirst: rootFind } } as unknown as PrismaService;
    metricas = new MetricasService(new PrismaMetricasRepository(db));
    const jwt = new JwtService({ secret: 'solo-16b-offline' });
    const token = jwt.sign({ sub: 'consultante', tokenVersion: 0 }, { expiresIn: 60 });
    const identidad = new JwtIdentidadAsistente(jwt, {
      buscarPorId: async () => actual.usuarioExiste ? { id: 'consultante', tokenVersion: actual.version } as UsuarioEntity : null,
    }, () => token);
    tool = new ObtenerResumenProyecto(metricas, identidad, new PrismaAccesoResumenProyecto(db));
  });

  it('una instantánea/corte para fechas, miembros y cifras; guardas root independientes antes/después', async () => {
    const r = await tool.ejecutar({ proyectoId: 'p1' });
    expect(r).toEqual({ ok: true, datos: { proyectoId: 'p1', calculadoEn: corte.toISOString(),
      metricas: { proyectoId: 'p1', calculadoEn: corte.toISOString(), total: 2, hechas: 1, pendientes: 1,
        enCurso: 0, trabajoPendiente: 1, vencidas: 0, progreso: 50, tareasPrincipales: 2, subtareas: 0,
        ritmo: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } },
      fechas: { fechaInicio: null, fechaFin: corte.toISOString() }, miembros: [{ id: 'vigente', nombre: 'Nombre actual' }] } });
    expect(transaction).toHaveBeenCalledTimes(1); expect(snapshotFind).toHaveBeenCalledTimes(1);
    expect(miembrosFind).toHaveBeenCalledTimes(1); expect(rootFind).toHaveBeenCalledTimes(2);
    expect(rootFind.mock.invocationCallOrder[0]).toBeLessThan(transaction.mock.invocationCallOrder[0]!);
    expect(rootFind.mock.invocationCallOrder[1]).toBeGreaterThan(miembrosFind.mock.invocationCallOrder[0]!);
  });

  it.each(['archivado', 'bandeja'])('%s permitido, sin exigir ProyectoMiembro al consultante', async () => {
    expect((await tool.ejecutar({ proyectoId: 'p1' })).ok).toBe(true);
    const where = snapshotFind.mock.calls[0][0].where;
    expect(where).not.toHaveProperty('archivado'); expect(where).not.toHaveProperty('esBandejaDeEntrada');
    expect(where).not.toHaveProperty('miembros');
  });

  it.each(['flag', 'membresia', 'eliminado', 'movido', 'tokenVersion', 'usuarioEliminado'])(
    'cambio %s durante lectura no queda escondido en RepeatableRead', async cambio => {
      duranteLectura = () => {
        if (cambio === 'flag') actual.asistenteActivo = false;
        if (['membresia', 'eliminado'].includes(cambio)) actual.visible = false;
        if (cambio === 'movido') actual.espacioId = 'e2';
        if (cambio === 'tokenVersion') actual.version++;
        if (cambio === 'usuarioEliminado') actual.usuarioExiste = false;
      };
      const r = await tool.ejecutar({ proyectoId: 'p1' });
      const tipo = cambio === 'flag' ? 'NO_PERMITIDO' :
        ['tokenVersion', 'usuarioEliminado'].includes(cambio) ? 'NO_AUTENTICADO' : 'NO_ENCONTRADO';
      expect(r).toMatchObject({ ok: false, error: { tipo } }); expect(r).not.toHaveProperty('datos');
      expect(transaction).toHaveBeenCalledTimes(1);
    });
  it('identidad inicialmente revocada no toca proyecto ni snapshot', async () => {
    actual.version++;
    expect(await tool.ejecutar({ proyectoId: 'p1' })).toMatchObject({ ok: false, error: { tipo: 'NO_AUTENTICADO' } });
    expect(rootFind).not.toHaveBeenCalled(); expect(transaction).not.toHaveBeenCalled();
  });
  it('falla de lectura miembros nunca se publica como [] o resumen parcial', async () => {
    miembrosFind.mockRejectedValue(new Error('SQL privado'));
    expect(await tool.ejecutar({ proyectoId: 'p1' })).toEqual({ ok: false, error: { tipo: 'INTERNO', mensaje: 'No se pudo completar la solicitud' } });
  });
  it('dependency error en snapshot o guarda root se traduce sin filtrar detalles', async () => {
    transaction.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('SQL privado', { code: 'P2024', clientVersion: 'test' }));
    expect(await tool.ejecutar({ proyectoId: 'p1' })).toEqual({ ok: false, error: { tipo: 'NO_DISPONIBLE', mensaje: 'Servicio no disponible' } });
    rootFind.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('SQL privado', { code: 'P1001', clientVersion: 'test' }));
    await expect(new PrismaAccesoResumenProyecto(db).leerActual('p1', 'consultante')).rejects.toBeInstanceOf(LecturaAsistenteNoDisponible);
  });
  it('valores del snapshot no se sustituyen por lecturas actuales de datos', async () => {
    duranteLectura = () => {
      // Cambiar el doble disponible para otra lectura no debe reconstruir la proyección actual.
      snapshotFind.mockResolvedValue({ id: 'p1', nombre: 'Cambiado', espacioId: 'e1', fechaInicio: corte, fechaFin: null });
      miembrosFind.mockResolvedValue([]);
    };
    const r = await tool.ejecutar({ proyectoId: 'p1' });
    expect(r.ok && r.datos.fechas).toEqual({ fechaInicio: null, fechaFin: corte.toISOString() });
    expect(r.ok && r.datos.miembros).toEqual([{ id: 'vigente', nombre: 'Nombre actual' }]);
    expect(snapshotFind).toHaveBeenCalledTimes(1); expect(miembrosFind).toHaveBeenCalledTimes(1);
  });
});
