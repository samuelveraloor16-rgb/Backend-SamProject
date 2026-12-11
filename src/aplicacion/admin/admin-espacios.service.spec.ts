import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AdminEspaciosService } from './admin-espacios.service';
import type { EspacioRepository } from '../../dominio/puertos/espacio.repository';
import type { ProyectoRepository } from '../../dominio/puertos/proyecto.repository';
import type { EspaciosService } from '../espacios/espacios.service';
import type { ProyectosService } from '../proyectos/proyectos.service';
import type { MetricasService } from '../metricas/metricas.service';
import { PaginacionDto } from '../comun/paginacion';
import { ListarProyectosQueryDto } from '../dtos/proyecto-dtos';

describe('Frontera administrativa por espacio RF29/31', () => {
  let service: AdminEspaciosService;
  const repo = { listarDeUsuario: jest.fn(), obtenerMembresia: jest.fn() };
  const projects = { buscarDetalleVisible: jest.fn() };
  const spacesService = { obtener: jest.fn() };
  const projectsService = { listar: jest.fn() };
  const metrics = { obtener: jest.fn() };
  beforeEach(() => {
    jest.resetAllMocks();
    repo.obtenerMembresia.mockResolvedValue({ rol: 'ADMINISTRADOR' });
    projects.buscarDetalleVisible.mockResolvedValue({ espacioId: 's' });
    service = new AdminEspaciosService(repo as unknown as EspacioRepository, projects as unknown as ProyectoRepository,
      spacesService as unknown as EspaciosService, projectsService as unknown as ProyectosService, metrics as unknown as MetricasService);
  });
  it('filtra ADMIN antes de ordenar y paginar; metadatos no revelan espacios de miembro', async () => {
    const item = (id: string, miRol: string, esPersonal = false) => ({ espacio: { id, esPersonal, creadoEn: new Date(0) }, miRol, totalMiembros: 2 });
    repo.listarDeUsuario.mockResolvedValue([item('member', 'MIEMBRO'), item('team', 'ADMINISTRADOR'), item('personal', 'ADMINISTRADOR', true)]);
    const result = await service.listar('u', { page: 1, pageSize: 1 });
    expect(result.datos.map(e => e.id)).toEqual(['personal']);
    expect(result.meta.total).toBe(2);
    expect(result.meta.totalPaginas).toBe(2);
  });
  it.each([{ items: [] }, { items: [{ miRol: 'MIEMBRO' }] }])('sin espacios administrados devuelve403', async ({ items }) => {
    repo.listarDeUsuario.mockResolvedValue(items);
    await expect(service.listar('u', new PaginacionDto())).rejects.toBeInstanceOf(ForbiddenException);
  });
  it.each(['obtener', 'listarProyectos', 'obtenerMetricas'] as const)('%s revalida rol actual sin claims JWT', async method => {
    const call = () => method === 'obtener' ? service.obtener('s', 'u')
      : method === 'listarProyectos' ? service.listarProyectos('s', 'u', new ListarProyectosQueryDto()) : service.obtenerMetricas('s', 'p', 'u');
    await call();
    repo.obtenerMembresia.mockResolvedValue({ rol: 'MIEMBRO' });
    await expect(call()).rejects.toBeInstanceOf(ForbiddenException);
    repo.obtenerMembresia.mockResolvedValue(null);
    await expect(call()).rejects.toBeInstanceOf(NotFoundException);
    expect(repo.obtenerMembresia).toHaveBeenCalledTimes(3);
  });
  it.each([null, { espacioId: 'otro' }])('no delega métricas de proyecto ausente o de otro espacio', async project => {
    projects.buscarDetalleVisible.mockResolvedValue(project);
    await expect(service.obtenerMetricas('s', 'p', 'u')).rejects.toBeInstanceOf(NotFoundException);
    expect(metrics.obtener).not.toHaveBeenCalled();
  });
  it('delega al servicio canónico sin reconstruir cifras, corte o ritmo', async () => {
    const snapshot = { calculadoEn: '2026-12-11T00:00:00Z', total: 3, ritmo: { disponible: false } };
    metrics.obtener.mockResolvedValue(snapshot);
    expect(await service.obtenerMetricas('s', 'p', 'u')).toBe(snapshot);
    expect(metrics.obtener).toHaveBeenCalledWith('p', 'u');
  });
  it('reutiliza listado/progreso/filtros existentes sin duplicación', async () => {
    const query = new ListarProyectosQueryDto();
    query.q = 'QA'; query.archivados = true;
    await service.listarProyectos('s', 'u', query);
    expect(projectsService.listar).toHaveBeenCalledWith('s', 'u', query);
    await service.obtener('s', 'u');
    expect(spacesService.obtener).toHaveBeenCalledWith('s', 'u');
  });
});
