import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { ProyectoConMiembros } from '../../dominio/puertos/proyecto.repository';
import type { EspacioRepository } from '../../dominio/puertos/espacio.repository';
import { ProyectosService } from '../../aplicacion/proyectos/proyectos.service';
import { ProyectosController } from '../../interfaces/http/proyectos.controller';
import { PrismaService } from '../prisma/prisma.service';
import { PrismaProyectoRepository } from './prisma-proyecto.repository';

const fecha = new Date('2026-11-01T00:00:00.000Z');
function proyecto(cambios: Partial<ProyectoConMiembros> = {}): ProyectoConMiembros {
  return { id: 'p1', espacioId: 'e1', nombre: 'Proyecto', descripcion: null,
    fechaInicio: null, fechaFin: null, archivado: false, esBandejaDeEntrada: false,
    creadoEn: fecha, actualizadoEn: fecha, eliminadoEn: null, miembros: [], ...cambios };
}

function preparar(p: ProyectoConMiembros | null = proyecto(), miembro = true) {
  const fila = p && { ...p, miembros: p.miembros.map(usuario => ({ usuario })) };
  // Doble de Prisma: inspecciona el filtro emitido por el adaptador REAL.
  // No ejecuta SQL ni acredita relaciones/aislamiento en PostgreSQL.
  const findFirst = jest.fn(async (consulta: unknown) => {
    expect(consulta).toEqual({
      where: { id: 'p1', eliminadoEn: null, espacio: { membresias: { some: { usuarioId: 'u1' } } } },
      include: { miembros: { include: { usuario: { select: { id: true, nombre: true, email: true } } } } },
    });
    return fila && fila.eliminadoEn === null && miembro ? fila : null;
  });
  const findUnique = jest.fn().mockResolvedValue(fila);
  const db = { proyecto: { findFirst, findUnique } } as unknown as PrismaService;
  const repo = new PrismaProyectoRepository(db);
  const tareas = jest.spyOn(repo, 'tareasContables').mockResolvedValue([
    { estado: 'HECHA', fechaLimite: null }, { estado: 'PENDIENTE', fechaLimite: null },
  ]);
  const membresia = jest.fn().mockResolvedValue(miembro ? {
    id: 'm1', usuarioId: 'u1', espacioId: 'e1', rol: 'ADMINISTRADOR', creadoEn: fecha,
  } : null);
  const espacios = { obtenerMembresia: membresia } as unknown as EspacioRepository;
  const service = new ProyectosService(repo, espacios);
  const controller = new ProyectosController(service);
  const usuario = { id: 'u1', email: 'u1@example.com', nombre: 'Usuario' };
  return { repo, service, controller, usuario, findFirst, findUnique, tareas, membresia };
}

describe('RF27 corrección aislada GET /proyectos/:id', () => {
  it.each([
    ['activo', {}], ['archivado', { archivado: true }],
    ['Bandeja', { esBandejaDeEntrada: true }],
  ] as const)('permite %s sin exigir ProyectoMiembro ni administrador', async (_nombre, cambios) => {
    const h = preparar(proyecto(cambios));
    // La autorización del GET está en el filtro de membresía, sin condición de rol.
    h.membresia.mockRejectedValue(new Error('No debe consultar una guarda adicional'));
    expect(await h.controller.obtener(h.usuario, 'p1')).toEqual({
      id: 'p1', espacioId: 'e1', nombre: 'Proyecto', descripcion: null,
      fechaInicio: null, fechaFin: null, archivado: false, esBandejaDeEntrada: false,
      creadoEn: fecha, actualizadoEn: fecha, miembros: [], progreso: 50, ...cambios,
    });
    expect(h.findFirst).toHaveBeenCalledTimes(1);
    expect(h.findUnique).not.toHaveBeenCalled();
    expect(h.membresia).not.toHaveBeenCalled();
    expect(h.tareas).toHaveBeenCalledWith('p1');
  });

  it.each([
    ['inexistente', null, true], ['eliminado', proyecto({ eliminadoEn: fecha }), true],
    ['ajeno', proyecto(), false], ['eliminado ajeno', proyecto({ eliminadoEn: fecha }), false],
    ['archivado ajeno', proyecto({ archivado: true }), false],
    ['Bandeja ajena', proyecto({ esBandejaDeEntrada: true }), false],
  ] as const)('devuelve el mismo 404 genérico para %s sin leer progreso', async (_nombre, p, miembro) => {
    const h = preparar(p, miembro);
    const error: unknown = await h.controller.obtener(h.usuario, 'p1').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(NotFoundException);
    expect((error as NotFoundException).getStatus()).toBe(404);
    expect((error as NotFoundException).getResponse()).toEqual({
      statusCode: 404, message: 'Proyecto no encontrado', error: 'Not Found',
    });
    expect(h.findFirst).toHaveBeenCalledTimes(1);
    expect(h.findUnique).not.toHaveBeenCalled();
    expect(h.tareas).not.toHaveBeenCalled();
  });

  it('propaga fallo del adaptador sin fallback al método compartido ni éxito vacío', async () => {
    const h = preparar();
    const fallo = new Error('Fallo simulado');
    h.findFirst.mockRejectedValue(fallo);
    await expect(h.service.obtener('p1', 'u1')).rejects.toBe(fallo);
    expect(h.findUnique).not.toHaveBeenCalled();
    expect(h.tareas).not.toHaveBeenCalled();
  });

  it('conserva buscarPorId compartido sin filtro nuevo, incluso ante eliminado', async () => {
    const p = proyecto({ eliminadoEn: fecha });
    const h = preparar(p);
    expect(await h.repo.buscarPorId('p1')).toEqual(p);
    expect(h.findUnique).toHaveBeenCalledWith({ where: { id: 'p1' },
      include: { miembros: { include: { usuario: { select: { id: true, nombre: true, email: true } } } } } });
    expect(h.findFirst).not.toHaveBeenCalled();
  });

  it('progreso mantiene la guarda y el método compartidos sin usar el GET dedicado', async () => {
    const h = preparar(proyecto({ eliminadoEn: fecha }));
    expect(await h.service.progreso('p1', 'u1')).toMatchObject({ total: 2, progreso: 50 });
    expect(h.findUnique).toHaveBeenCalledTimes(1);
    expect(h.membresia).toHaveBeenCalledWith('e1', 'u1');
    expect(h.findFirst).not.toHaveBeenCalled();
  });

  it('edición conserva el método y operación previos sin usar el GET dedicado', async () => {
    const h = preparar();
    const actualizar = jest.spyOn(h.repo, 'actualizarAutorizado').mockResolvedValue(proyecto({ nombre: 'Nuevo' }));
    expect(await h.service.actualizar('p1', 'u1', { nombre: 'Nuevo' })).toMatchObject({ nombre: 'Nuevo' });
    expect(actualizar).toHaveBeenCalledWith('p1', 'u1', { nombre: 'Nuevo' }, undefined);
    expect(h.findUnique).toHaveBeenCalledTimes(1);
    expect(h.membresia).toHaveBeenCalledWith('e1', 'u1');
    expect(h.findFirst).not.toHaveBeenCalled();
  });

  it('archivo conserva el método y operación previos sin usar el GET dedicado', async () => {
    const h = preparar();
    const actualizar = jest.spyOn(h.repo, 'actualizar').mockResolvedValue(proyecto({ archivado: true }));
    expect(await h.service.archivar('p1', 'u1', { archivado: true })).toMatchObject({ archivado: true });
    expect(actualizar).toHaveBeenCalledWith('p1', { archivado: true }, 'u1');
    expect(h.findUnique).toHaveBeenCalledTimes(1);
    expect(h.findFirst).not.toHaveBeenCalled();
  });

  it('borrado conserva guarda administrador y operación previas, sin consulta dedicada', async () => {
    const h = preparar();
    const eliminar = jest.spyOn(h.repo, 'eliminar').mockResolvedValue();
    await h.service.eliminar('p1', 'u1');
    expect(eliminar).toHaveBeenCalledWith('p1', 'u1');
    expect(h.findUnique).toHaveBeenCalledTimes(1);
    expect(h.membresia).toHaveBeenCalledWith('e1', 'u1');
    expect(h.findFirst).not.toHaveBeenCalled();
  });

  it.each(['archivar', 'eliminar'] as const)('conserva prohibición de %s Bandeja', async operacion => {
    const h = preparar(proyecto({ esBandejaDeEntrada: true }));
    const escritura = jest.spyOn(h.repo, operacion === 'archivar' ? 'actualizar' : 'eliminar');
    const promesa = operacion === 'archivar'
      ? h.service.archivar('p1', 'u1', { archivado: true }) : h.service.eliminar('p1', 'u1');
    await expect(promesa).rejects.toBeInstanceOf(BadRequestException);
    expect(escritura).not.toHaveBeenCalled();
    expect(h.findFirst).not.toHaveBeenCalled();
  });
});
