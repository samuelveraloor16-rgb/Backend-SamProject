import {
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TareasService, ordenarTareas } from './tareas.service';
import {
  TAREA_REPOSITORY,
  type TareaRepository,
  type TareaCompleta,
} from '../../dominio/puertos/tarea.repository';
import {
  ETIQUETA_REPOSITORY,
  type EtiquetaRepository,
} from '../../dominio/puertos/etiqueta.repository';
import {
  PROYECTO_REPOSITORY,
  type ProyectoRepository,
  type ProyectoConMiembros,
} from '../../dominio/puertos/proyecto.repository';
import {
  ESPACIO_REPOSITORY,
  type EspacioRepository,
  type MembresiaEntity,
  type EspacioEntity,
} from '../../dominio/puertos/espacio.repository';

function tarea(parcial: Partial<TareaCompleta> = {}): TareaCompleta {
  return {
    id: 'tar-1',
    titulo: 'Redactar notas',
    descripcion: null,
    estado: 'PENDIENTE',
    prioridad: 'MEDIA',
    fechaLimite: null,
    fechaFinalizacion: null,
    proyectoId: 'proy-1',
    responsableId: null,
    tareaPadreId: null,
    creadoEn: new Date('2026-11-10T00:00:00.000Z'),
    actualizadoEn: new Date('2026-11-10T00:00:00.000Z'),
    responsable: null,
    etiquetas: [],
    totalSubtareas: 0,
    ...parcial,
  };
}

function proyecto(parcial: Partial<ProyectoConMiembros> = {}): ProyectoConMiembros {
  return {
    id: 'proy-1',
    nombre: 'Lanzamiento',
    descripcion: null,
    fechaInicio: null,
    fechaFin: null,
    archivado: false,
    esBandejaDeEntrada: false,
    espacioId: 'esp-1',
    creadoEn: new Date('2026-11-01T00:00:00.000Z'),
    actualizadoEn: new Date('2026-11-01T00:00:00.000Z'),
    eliminadoEn: null,
    miembros: [],
    ...parcial,
  };
}

function membresia(parcial: Partial<MembresiaEntity> = {}): MembresiaEntity {
  return {
    id: 'mem-1',
    usuarioId: 'user-1',
    espacioId: 'esp-1',
    rol: 'MIEMBRO',
    creadoEn: new Date('2026-11-01T00:00:00.000Z'),
    ...parcial,
  };
}

function espacioPersonal(): { espacio: EspacioEntity; miRol: 'ADMINISTRADOR'; totalMiembros: number } {
  return {
    espacio: {
      id: 'esp-personal',
      nombre: 'Espacio de Ana',
      esPersonal: true,
      asistenteActivo: true,
      creadoEn: new Date('2026-01-01T00:00:00.000Z'),
      actualizadoEn: new Date('2026-01-01T00:00:00.000Z'),
    },
    miRol: 'ADMINISTRADOR',
    totalMiembros: 1,
  };
}

const FILTROS_BASE = { page: 1, pageSize: 20, orden: 'creadoEn' as const, archivados: undefined };

describe('TareasService', () => {
  let service: TareasService;
  let tareas: jest.Mocked<TareaRepository>;
  let etiquetas: jest.Mocked<EtiquetaRepository>;
  let proyectos: jest.Mocked<ProyectoRepository>;
  let espacios: jest.Mocked<EspacioRepository>;

  beforeEach(async () => {
    tareas = {
      listarCalendario: jest.fn().mockResolvedValue([]),
      listar: jest.fn().mockResolvedValue([]),
      buscarPorId: jest.fn(),
      listarSubtareas: jest.fn().mockResolvedValue([]),
      crear: jest.fn(),
      crearSubtareaAutorizada: jest.fn(),
      actualizar: jest.fn(),
      cambiarEstado: jest.fn(),
      eliminar: jest.fn(),
      moverConSubtareas: jest.fn().mockResolvedValue(tarea()),
    };
    etiquetas = {
      listarPorEspacio: jest.fn(),
      crear: jest.fn(),
      buscarPorIdsEnEspacio: jest.fn().mockResolvedValue([]),
      existeNombreEnEspacio: jest.fn(),
    };
    proyectos = {
      listarPorEspacio: jest.fn(),
      actualizarAutorizado: jest.fn(),
      buscarPorId: jest.fn().mockResolvedValue(proyecto()),
      buscarDetalleVisible: jest.fn(),
      filtrarIdsMiembrosDelEspacio: jest.fn().mockResolvedValue([]),
      crear: jest.fn(),
      actualizar: jest.fn(),
      reemplazarMiembros: jest.fn(),
      eliminar: jest.fn(),
      obtenerBandeja: jest.fn(),
      tareasContables: jest.fn().mockResolvedValue([]),
    };
    espacios = {
      listarDeUsuario: jest.fn().mockResolvedValue([espacioPersonal()]),
      buscarPorId: jest.fn(),
      obtenerMembresia: jest.fn().mockResolvedValue(membresia()),
      crearConAdmin: jest.fn(),
      actualizar: jest.fn(),
      contarMiembros: jest.fn(),
      contarAdministradores: jest.fn(),
      buscarUsuarioPorEmail: jest.fn(),
      crearInvitacion: jest.fn(),
      listarInvitacionesPendientes: jest.fn(),
      buscarInvitacionPorTokenHash: jest.fn(),
      resolverInvitacion: jest.fn(),
      listarMiembros: jest.fn(),
      gestionarMembresia: jest.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        TareasService,
        { provide: TAREA_REPOSITORY, useValue: tareas },
        { provide: ETIQUETA_REPOSITORY, useValue: etiquetas },
        { provide: PROYECTO_REPOSITORY, useValue: proyectos },
        { provide: ESPACIO_REPOSITORY, useValue: espacios },
      ],
    }).compile();

    service = moduleRef.get(TareasService);
  });

  describe('listarPorProyecto (RF-16)', () => {
    it('pasa filtros al repo y pagina el envelope', async () => {
      tareas.listar.mockResolvedValue([tarea(), tarea({ id: 'tar-2' })]);
      const resp = await service.listarPorProyecto('proy-1', 'user-1', {
        ...FILTROS_BASE,
        estado: 'PENDIENTE',
        q: ' notas ',
      });
      expect(tareas.listar).toHaveBeenCalledWith(
        'proy-1',
        expect.objectContaining({ estado: 'PENDIENTE', q: 'notas' }),
      );
      expect(resp.meta.total).toBe(2);
      expect(resp.datos).toHaveLength(2);
    });

    it('404 si el proyecto es ajeno', async () => {
      proyectos.buscarPorId.mockResolvedValue(null);
      await expect(
        service.listarPorProyecto('proy-x', 'user-1', { ...FILTROS_BASE }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('crear (RF-12)', () => {
    it('crea con prioridad MEDIA por defecto', async () => {
      tareas.crear.mockImplementation(async (datos) => tarea({ ...datos, id: 'tar-9' }) as TareaCompleta);
      const resp = await service.crear('proy-1', 'user-1', { titulo: 'Nueva tarea' });
      expect(tareas.crear).toHaveBeenCalledWith(
        expect.objectContaining({ prioridad: 'MEDIA', titulo: 'Nueva tarea', proyectoId: 'proy-1' }),
        'user-1',
      );
      expect(resp.id).toBe('tar-9');
    });

    it('400 si el proyecto está archivado', async () => {
      proyectos.buscarPorId.mockResolvedValue(proyecto({ archivado: true }));
      await expect(
        service.crear('proy-1', 'user-1', { titulo: 'X' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(tareas.crear).not.toHaveBeenCalled();
    });

    it('400 si el responsable no es miembro del espacio', async () => {
      proyectos.filtrarIdsMiembrosDelEspacio.mockResolvedValue([]); // no encontrado
      await expect(
        service.crear('proy-1', 'user-1', { titulo: 'X', responsableId: 'user-9' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('400 si alguna etiqueta es de otro espacio', async () => {
      proyectos.filtrarIdsMiembrosDelEspacio.mockResolvedValue(['user-1']);
      etiquetas.buscarPorIdsEnEspacio.mockResolvedValue([]); // ninguna del espacio
      await expect(
        service.crear('proy-1', 'user-1', { titulo: 'X', etiquetas: ['et-ajena'] }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('obtener (RF-12)', () => {
    it('expone vencida como booleano calculado (RF-15)', async () => {
      const ayer = new Date(Date.now() - 24 * 60 * 60 * 1000);
      tareas.buscarPorId.mockResolvedValue(tarea({ fechaLimite: ayer, estado: 'PENDIENTE' }));
      const resp = await service.obtener('tar-1', 'user-1');
      expect(resp.vencida).toBe(true);
      expect(resp).toHaveProperty('subtareasDetalle');
    });

    it('una tarea HECHA con fecha pasada NO está vencida', async () => {
      const ayer = new Date(Date.now() - 24 * 60 * 60 * 1000);
      tareas.buscarPorId.mockResolvedValue(tarea({ fechaLimite: ayer, estado: 'HECHA' }));
      const resp = await service.obtener('tar-1', 'user-1');
      expect(resp.vencida).toBe(false);
    });
  });

  describe('actualizar (RF-12)', () => {
    it('400 si no hay campos', async () => {
      tareas.buscarPorId.mockResolvedValue(tarea());
      await expect(service.actualizar('tar-1', 'user-1', {})).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('fechaLimite: null limpia la fecha', async () => {
      tareas.buscarPorId.mockResolvedValue(tarea({ fechaLimite: new Date() }));
      tareas.actualizar.mockImplementation(async (_id, datos) => tarea({ ...datos } as Partial<TareaCompleta>));
      await service.actualizar('tar-1', 'user-1', { fechaLimite: null });
      expect(tareas.actualizar).toHaveBeenCalledWith(
        'tar-1',
        expect.objectContaining({ fechaLimite: null }),
        'user-1',
      );
    });

    it('responsableId: null desasigna sin validar contra el espacio', async () => {
      tareas.buscarPorId.mockResolvedValue(tarea({ responsableId: 'user-1' }));
      tareas.actualizar.mockImplementation(async (_id, datos) => tarea({ ...datos } as Partial<TareaCompleta>));
      await service.actualizar('tar-1', 'user-1', { responsableId: null });
      expect(proyectos.filtrarIdsMiembrosDelEspacio).not.toHaveBeenCalled();
      expect(tareas.actualizar).toHaveBeenCalledWith(
        'tar-1',
        expect.objectContaining({ responsableId: null }),
        'user-1',
      );
    });

    it('400 si el proyecto está archivado', async () => {
      tareas.buscarPorId.mockResolvedValue(tarea());
      proyectos.buscarPorId.mockResolvedValue(proyecto({ archivado: true }));
      await expect(
        service.actualizar('tar-1', 'user-1', { titulo: 'Otro' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('crearSubtarea (RF-12)', () => {
    it('valida y transmite etiquetas del espacio sin duplicados', async () => {
      tareas.buscarPorId.mockResolvedValue(tarea({ id: 'padre' }));
      etiquetas.buscarPorIdsEnEspacio.mockResolvedValue([{ id: 'et-1', nombre: 'Etiqueta', color: null, espacioId: 'esp-1', creadoEn: new Date() }]);
      tareas.crearSubtareaAutorizada.mockResolvedValue(tarea({ tareaPadreId: 'padre' }));
      await service.crearSubtarea('padre', 'user-1', { titulo: 'Sub', etiquetas: ['et-1', 'et-1'] });
      expect(etiquetas.buscarPorIdsEnEspacio).toHaveBeenCalledWith('esp-1', ['et-1']);
      expect(tareas.crearSubtareaAutorizada).toHaveBeenCalledWith(expect.objectContaining({ etiquetasIds: ['et-1'] }), 'user-1');
    });

    it('rechaza etiquetas ajenas antes de crear', async () => {
      tareas.buscarPorId.mockResolvedValue(tarea({ id: 'padre' }));
      await expect(service.crearSubtarea('padre', 'user-1', { titulo: 'Sub', etiquetas: ['ajena'] })).rejects.toBeInstanceOf(BadRequestException);
      expect(tareas.crearSubtareaAutorizada).not.toHaveBeenCalled();
    });

    it('400 si la tarea padre ya es una subtarea (un solo nivel)', async () => {
      tareas.buscarPorId.mockResolvedValue(tarea({ tareaPadreId: 'padre' }));
      await expect(
        service.crearSubtarea('tar-1', 'user-1', { titulo: 'Sub' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('la subtarea hereda proyectoId del padre', async () => {
      tareas.buscarPorId.mockResolvedValue(tarea({ id: 'padre', proyectoId: 'proy-42' }));
      proyectos.buscarPorId.mockResolvedValue(proyecto({ id: 'proy-42' }));
      tareas.crearSubtareaAutorizada.mockImplementation(async (datos) => tarea({ ...datos, id: 'sub-1', tareaPadreId: 'padre' }) as TareaCompleta);
      const resp = await service.crearSubtarea('padre', 'user-1', { titulo: 'Sub tarea' });
      expect(tareas.crearSubtareaAutorizada).toHaveBeenCalledWith(
        expect.objectContaining({ proyectoId: 'proy-42', tareaPadreId: 'padre' }), 'user-1',
      );
      expect(resp.tareaPadreId).toBe('padre');
    });
  });

  describe('cambiarEstado (RF-14/RF-22)', () => {
    it('delega la transición al repositorio transaccional, no a actualizar', async () => {
      const finalizacion = new Date('2026-11-26T12:00:00.000Z');
      tareas.buscarPorId.mockResolvedValue(tarea({ estado: 'PENDIENTE' }));
      tareas.cambiarEstado.mockResolvedValue(
        tarea({ estado: 'HECHA', fechaFinalizacion: finalizacion }),
      );
      const resp = await service.cambiarEstado('tar-1', 'user-1', { estado: 'HECHA' });
      expect(tareas.cambiarEstado).toHaveBeenCalledWith('tar-1', 'HECHA', 'user-1');
      expect(tareas.actualizar).not.toHaveBeenCalled();
      expect(resp).toMatchObject({ estado: 'HECHA', fechaFinalizacion: finalizacion });
    });

    it('salir de HECHA delega la reapertura y conserva el shape público', async () => {
      tareas.buscarPorId.mockResolvedValue(
        tarea({ estado: 'HECHA', fechaFinalizacion: new Date() }),
      );
      tareas.cambiarEstado.mockResolvedValue(
        tarea({ estado: 'EN_CURSO', fechaFinalizacion: null }),
      );
      const resp = await service.cambiarEstado('tar-1', 'user-1', { estado: 'EN_CURSO' });
      expect(tareas.cambiarEstado).toHaveBeenCalledWith('tar-1', 'EN_CURSO', 'user-1');
      expect(resp.fechaFinalizacion).toBeNull();
    });

    it('HECHA repetida se delega; el repositorio decide el no-op sin reescribir la fecha', async () => {
      const original = new Date('2026-11-20T08:00:00.000Z');
      tareas.buscarPorId.mockResolvedValue(
        tarea({ estado: 'HECHA', fechaFinalizacion: original }),
      );
      tareas.cambiarEstado.mockResolvedValue(
        tarea({ estado: 'HECHA', fechaFinalizacion: original }),
      );
      const resp = await service.cambiarEstado('tar-1', 'user-1', { estado: 'HECHA' });
      expect(tareas.cambiarEstado).toHaveBeenCalledWith('tar-1', 'HECHA', 'user-1');
      expect(resp.fechaFinalizacion).toBe(original);
    });

    it('transición DISPARADA: PENDIENTE → HECHA está permitida (orden de UI, no restricción)', async () => {
      tareas.buscarPorId.mockResolvedValue(tarea({ estado: 'PENDIENTE' }));
      tareas.cambiarEstado.mockResolvedValue(tarea({ estado: 'HECHA' }));
      await expect(
        service.cambiarEstado('tar-1', 'user-1', { estado: 'HECHA' }),
      ).resolves.toBeDefined();
    });

    it('400 si el proyecto está archivado, sin invocar al repositorio', async () => {
      tareas.buscarPorId.mockResolvedValue(tarea());
      proyectos.buscarPorId.mockResolvedValue(proyecto({ archivado: true }));
      await expect(
        service.cambiarEstado('tar-1', 'user-1', { estado: 'EN_CURSO' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(tareas.cambiarEstado).not.toHaveBeenCalled();
    });
  });

  describe('rapida (RF-13)', () => {
    const bandeja = proyecto({ id: 'proy-bandeja', esBandejaDeEntrada: true });

    it('sin espacioId usa la Bandeja del espacio personal, prioridad MEDIA, PENDIENTE', async () => {
      proyectos.obtenerBandeja.mockResolvedValue(bandeja);
      tareas.crear.mockImplementation(async (datos) => tarea({ ...datos, id: 'tar-rapida' }) as TareaCompleta);
      const resp = await service.rapida('user-1', { titulo: 'Comprar SSL' });
      expect(tareas.crear).toHaveBeenCalledWith(
        expect.objectContaining({
          proyectoId: 'proy-bandeja',
          prioridad: 'MEDIA',
          tareaPadreId: null,
        }),
        'user-1',
      );
      expect(resp.prioridad).toBe('MEDIA');
      expect(resp.estado).toBe('PENDIENTE');
    });

    it('con espacioId ajeno → 404', async () => {
      espacios.obtenerMembresia.mockResolvedValue(null);
      await expect(
        service.rapida('user-1', { titulo: 'X', espacioId: 'esp-ajeno' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('con espacioId propio usa la Bandeja de ESE espacio', async () => {
      proyectos.obtenerBandeja.mockResolvedValue({ ...bandeja, espacioId: 'esp-equipo' });
      tareas.crear.mockImplementation(async (datos) => tarea({ ...datos }) as TareaCompleta);
      await service.rapida('user-1', { titulo: 'X', espacioId: 'esp-equipo' });
      expect(proyectos.obtenerBandeja).toHaveBeenCalledWith('esp-equipo');
    });
  });

  describe('mover (RF-13)', () => {
    it('no revela que es subtarea si no está autorizado', async () => {
      tareas.buscarPorId.mockResolvedValue(tarea({ tareaPadreId: 'padre' }));
      espacios.obtenerMembresia.mockResolvedValue(null);
      await expect(service.mover('tar-1', 'user-x', { proyectoId: 'proy-2' })).rejects.toBeInstanceOf(NotFoundException);
      expect(tareas.moverConSubtareas).not.toHaveBeenCalled();
    });
    it('rechaza mover hija independientemente, pero permite no-op', async () => {
      tareas.buscarPorId.mockResolvedValue(tarea({ tareaPadreId: 'padre' }));
      proyectos.buscarPorId.mockImplementation(async id => proyecto({ id }));
      await expect(service.mover('tar-1', 'user-1', { proyectoId: 'proy-2' })).rejects.toBeInstanceOf(BadRequestException);
      expect(tareas.moverConSubtareas).not.toHaveBeenCalled();
      await service.mover('tar-1', 'user-1', { proyectoId: 'proy-1' });
      expect(tareas.moverConSubtareas).toHaveBeenCalledWith('tar-1', 'proy-1', 'user-1');
    });
    it('400 entre espacios distintos', async () => {
      tareas.buscarPorId.mockResolvedValue(tarea({ proyectoId: 'proy-1' }));
      proyectos.buscarPorId.mockImplementation(async (id: string) =>
        id === 'proy-1'
          ? proyecto({ id: 'proy-1', espacioId: 'esp-1' })
          : proyecto({ id: 'proy-2', espacioId: 'esp-2' }),
      );
      await expect(
        service.mover('tar-1', 'user-1', { proyectoId: 'proy-2' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('400 si el destino está archivado', async () => {
      tareas.buscarPorId.mockResolvedValue(tarea({ proyectoId: 'proy-1' }));
      proyectos.buscarPorId.mockImplementation(async (id: string) =>
        id === 'proy-1'
          ? proyecto({ id: 'proy-1', espacioId: 'esp-1' })
          : proyecto({ id: 'proy-2', espacioId: 'esp-1', archivado: true }),
      );
      await expect(
        service.mover('tar-1', 'user-1', { proyectoId: 'proy-2' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('mueve la tarea y sus subtareas en el caso feliz', async () => {
      tareas.buscarPorId
        .mockResolvedValueOnce(tarea({ proyectoId: 'proy-1' })) // para validar origen
        .mockResolvedValueOnce(tarea({ proyectoId: 'proy-2' })); // re-fetch tras mover
      proyectos.buscarPorId.mockImplementation(async (id: string) =>
        proyecto({ id, espacioId: 'esp-1' }),
      );
      tareas.moverConSubtareas.mockResolvedValue(tarea({ proyectoId: 'proy-2' }));
      const resp = await service.mover('tar-1', 'user-1', { proyectoId: 'proy-2' });
      expect(tareas.moverConSubtareas).toHaveBeenCalledWith('tar-1', 'proy-2', 'user-1');
      expect(tareas.buscarPorId).toHaveBeenCalledTimes(1);
      expect(resp.proyectoId).toBe('proy-2');
    });
  });

  describe('listarBandeja (RF-13)', () => {
    it('incluye proyectoId en meta', async () => {
      proyectos.obtenerBandeja.mockResolvedValue(proyecto({ id: 'proy-bandeja', esBandejaDeEntrada: true }));
      const resp = await service.listarBandeja('esp-1', 'user-1', { ...FILTROS_BASE });
      expect(resp.meta).toEqual(
        expect.objectContaining({ proyectoId: 'proy-bandeja', total: 0 }),
      );
    });
  });
  describe('recurrencia experimental', () => {
    it('traslada configuración opcional al puerto y devuelve la regla sin calcularla', async () => {
      const regla = { frecuencia: 'DIARIA' as const, zonaHoraria: 'UTC', diaAncla: 1, horaAncla: '10:00:00.000' };
      tareas.crear.mockResolvedValue(tarea({ recurrencia: regla }));
      const r = await service.crear('proy-1', 'user-1', { titulo: 'QA', recurrencia: 'DIARIA', zonaHoraria: 'UTC', fechaLimite: '2026-01-01T10:00:00Z' });
      expect(tareas.crear).toHaveBeenCalledWith(expect.objectContaining({ recurrenciaFrecuencia: 'DIARIA', zonaHoraria: 'UTC', fechaLimite: new Date('2026-01-01T10:00:00Z') }), 'user-1');
      expect(r.recurrencia).toEqual(regla);
    });
    it('rechaza fecha sin offset al crear o editar recurrencia activa', async () => {
      await expect(service.crear('proy-1', 'user-1', { titulo: 'QA', recurrencia: 'DIARIA', zonaHoraria: 'UTC', fechaLimite: '2026-01-01' })).rejects.toBeInstanceOf(BadRequestException);
      tareas.buscarPorId.mockResolvedValue(tarea({ recurrencia: { frecuencia: 'DIARIA', zonaHoraria: 'UTC', diaAncla: 1, horaAncla: '10:00:00.000' } }));
      await expect(service.actualizar('tar-1', 'user-1', { fechaLimite: '2026-01-01T10:00:00' })).rejects.toBeInstanceOf(BadRequestException);
      expect(tareas.crear).not.toHaveBeenCalled(); expect(tareas.actualizar).not.toHaveBeenCalled();
    });
    it('permite patch sólo para desactivar y conserva endpoint de estado', async () => {
      tareas.buscarPorId.mockResolvedValue(tarea()); tareas.actualizar.mockResolvedValue(tarea());
      await service.actualizar('tar-1', 'user-1', { recurrencia: 'NO_REPETIR' });
      expect(tareas.actualizar).toHaveBeenCalledWith('tar-1', expect.objectContaining({ recurrenciaFrecuencia: 'NO_REPETIR' }), 'user-1');
    });
  });
});

describe('ordenarTareas (RF-16)', () => {
  it('prioridad desc: URGENTE primero', () => {
    const filas = [
      tarea({ id: 'a', prioridad: 'BAJA' }),
      tarea({ id: 'b', prioridad: 'URGENTE' }),
      tarea({ id: 'c', prioridad: 'MEDIA' }),
    ];
    const ordenadas = ordenarTareas(filas, 'prioridad', 'desc');
    expect(ordenadas.map((t) => t.id)).toEqual(['b', 'c', 'a']);
  });

  it('fechaLimite asc con nulls al final', () => {
    const filas = [
      tarea({ id: 'sin-fecha', fechaLimite: null }),
      tarea({ id: 'tarde', fechaLimite: new Date('2026-12-31T00:00:00.000Z') }),
      tarea({ id: 'pronto', fechaLimite: new Date('2026-11-20T00:00:00.000Z') }),
    ];
    const ordenadas = ordenarTareas(filas, 'fechaLimite', 'asc');
    expect(ordenadas.map((t) => t.id)).toEqual(['pronto', 'tarde', 'sin-fecha']);
  });
});
