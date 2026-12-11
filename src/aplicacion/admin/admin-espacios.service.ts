import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ESPACIO_REPOSITORY, type EspacioRepository } from '../../dominio/puertos/espacio.repository';
import { PROYECTO_REPOSITORY, type ProyectoRepository } from '../../dominio/puertos/proyecto.repository';
import { asegurarAdministrador } from '../comun/acceso-espacio';
import { envelope, paginarEnMemoria, type PaginacionDto } from '../comun/paginacion';
import { aEspacioPublico, EspaciosService } from '../espacios/espacios.service';
import { ProyectosService } from '../proyectos/proyectos.service';
import { MetricasService } from '../metricas/metricas.service';
import type { ListarProyectosQueryDto } from '../dtos/proyecto-dtos';

/** Frontera RF29/31, no un segundo motor de proyectos/métricas ni un rol global. */
@Injectable()
export class AdminEspaciosService {
  constructor(
    @Inject(ESPACIO_REPOSITORY) private readonly espacios: EspacioRepository,
    @Inject(PROYECTO_REPOSITORY) private readonly proyectos: ProyectoRepository,
    private readonly espaciosService: EspaciosService,
    private readonly proyectosService: ProyectosService,
    private readonly metricas: MetricasService,
  ) {}

  async listar(usuarioId: string, query: PaginacionDto) {
    // Lectura actual del repositorio en CADA petición; nunca claims de rol o headers del cliente.
    const administrados = (await this.espacios.listarDeUsuario(usuarioId))
      .filter(e => e.miRol === 'ADMINISTRADOR');
    if (!administrados.length) throw new ForbiddenException('Se requiere el rol de administrador del espacio');
    administrados.sort((a, b) => Number(b.espacio.esPersonal) - Number(a.espacio.esPersonal)
      || a.espacio.creadoEn.getTime() - b.espacio.creadoEn.getTime());
    const corte = paginarEnMemoria(administrados, query.page, query.pageSize);
    return envelope(corte.datos.map(e => aEspacioPublico(e.espacio, e.miRol, e.totalMiembros)),
      corte.total, query.page, query.pageSize);
  }

  async obtener(espacioId: string, usuarioId: string) {
    await asegurarAdministrador(this.espacios, espacioId, usuarioId);
    return this.espaciosService.obtener(espacioId, usuarioId);
  }

  async listarProyectos(espacioId: string, usuarioId: string, query: ListarProyectosQueryDto) {
    await asegurarAdministrador(this.espacios, espacioId, usuarioId);
    return this.proyectosService.listar(espacioId, usuarioId, query);
  }

  async obtenerMetricas(espacioId: string, proyectoId: string, usuarioId: string) {
    await asegurarAdministrador(this.espacios, espacioId, usuarioId);
    const proyecto = await this.proyectos.buscarDetalleVisible(proyectoId, usuarioId);
    if (!proyecto || proyecto.espacioId !== espacioId) throw new NotFoundException('Proyecto no encontrado');
    return this.metricas.obtener(proyectoId, usuarioId);
  }
}
