import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import {
  ESPACIO_REPOSITORY,
  type EspacioEntity,
  type EspacioRepository,
  type RolEspacio,
  type SelectorInvitacion,
  type ResolucionInvitacion,
} from '../../dominio/puertos/espacio.repository';
import {
  TAREA_REPOSITORY,
  type TareaRepository,
} from '../../dominio/puertos/tarea.repository';
import {
  USUARIO_REPOSITORY,
  type UsuarioRepository,
} from '../../dominio/puertos/usuario.repository';
import { MAILER, type Mailer } from '../../dominio/puertos/mailer.port';
import { sha256Hex } from '../auth/auth.service';
import { asegurarAdministrador, asegurarMiembro } from '../comun/acceso-espacio';
import { envelope, paginarEnMemoria, type Envelope, type PaginacionDto } from '../comun/paginacion';
import { resolverRangoCalendario } from '../comun/calendario-rango';
import { aTareaPublica, ordenarTareas, type TareaPublica } from '../tareas/tareas.service';
import {
  CrearEspacioDto,
  ActualizarEspacioDto,
  CrearInvitacionDto,
  ActualizarRolDto,
} from '../dtos/espacio-dtos';
import type { CalendarioQueryDto } from '../dtos/tarea-dtos';
import { INVITACION_TTL_MS } from '../../dominio/invitaciones/resolucion-invitacion';

export interface EspacioPublico {
  id: string;
  nombre: string;
  esPersonal: boolean;
  asistenteActivo: boolean;
  miRol: RolEspacio;
  totalMiembros: number;
  creadoEn: Date;
}

export function aEspacioPublico(
  espacio: EspacioEntity,
  miRol: RolEspacio,
  totalMiembros: number,
): EspacioPublico {
  return {
    id: espacio.id,
    nombre: espacio.nombre,
    esPersonal: espacio.esPersonal,
    asistenteActivo: espacio.asistenteActivo,
    miRol,
    totalMiembros,
    creadoEn: espacio.creadoEn,
  };
}


@Injectable()
export class EspaciosService {
  private readonly logger = new Logger(EspaciosService.name);

  constructor(
    @Inject(ESPACIO_REPOSITORY) private readonly espacios: EspacioRepository,
    @Inject(TAREA_REPOSITORY) private readonly tareas: TareaRepository,
    @Inject(USUARIO_REPOSITORY) private readonly usuarios: UsuarioRepository,
    @Inject(MAILER) private readonly mailer: Mailer,
    private readonly config: ConfigService,
  ) {}

  // RF-18: calendario del espacio. Tareas (NO subtareas) de proyectos no archivados
  // (Bandeja incluida) con fechaLimite en la ventana [desde, hasta]. Miembro → 404 si no.
  async calendario(
    espacioId: string,
    usuarioId: string,
    query: CalendarioQueryDto,
  ): Promise<
    Envelope<TareaPublica> & {
      meta: Envelope<TareaPublica>['meta'] & {
        desde: string | null;
        hasta: string | null;
        totalDePorTareas: number;
      };
    }
  > {
    await asegurarMiembro(this.espacios, espacioId, usuarioId); // ajeno → 404
    const rango = resolverRangoCalendario(query.desde, query.hasta);
    const filas = await this.tareas.listarCalendario(espacioId, {
      desde: rango.desde,
      hasta: rango.hasta,
    });
    const ordenadas = ordenarTareas(filas, 'fechaLimite', 'asc');
    const corte = paginarEnMemoria(ordenadas, query.page, query.pageSize);
    const env = envelope(
      corte.datos.map(aTareaPublica),
      corte.total,
      query.page,
      query.pageSize,
    );
    return {
      datos: env.datos,
      meta: {
        ...env.meta,
        desde: rango.desdeStr,
        hasta: rango.hastaStr,
        totalDePorTareas: corte.total,
      },
    };
  }

  // RF-05/RF-06: lista los espacios del usuario. Personales primero, luego por creadoEn.
  async listar(usuarioId: string, page: PaginacionDto): Promise<Envelope<EspacioPublico>> {
    const items = await this.espacios.listarDeUsuario(usuarioId);
    const ordenados = [...items].sort((a, b) => {
      if (a.espacio.esPersonal !== b.espacio.esPersonal) {
        return a.espacio.esPersonal ? -1 : 1;
      }
      return a.espacio.creadoEn.getTime() - b.espacio.creadoEn.getTime();
    });
    const datos = ordenados.map((e) => aEspacioPublico(e.espacio, e.miRol, e.totalMiembros));
    const corte = paginarEnMemoria(datos, page.page, page.pageSize);
    return envelope(corte.datos, corte.total, page.page, page.pageSize);
  }

  // RF-06: crea espacio de equipo; el creador queda ADMINISTRADOR y se crea la Bandeja (transacción en el repo).
  async crear(usuarioId: string, dto: CrearEspacioDto): Promise<EspacioPublico> {
    const nombre = dto.nombre?.trim();
    if (!nombre) {
      throw new BadRequestException('El nombre del espacio no puede estar vacío');
    }
    const espacio = await this.espacios.crearConAdmin({ nombre, creadorId: usuarioId });
    return aEspacioPublico(espacio, 'ADMINISTRADOR', 1);
  }

  // GET /espacios/:id — miembro del espacio.
  async obtener(id: string, usuarioId: string): Promise<EspacioPublico> {
    const membresia = await asegurarMiembro(this.espacios, id, usuarioId);
    const espacio = await this.espacios.buscarPorId(id);
    if (!espacio) {
      throw new NotFoundException('Espacio no encontrado');
    }
    const totalMiembros = await this.espacios.contarMiembros(id);
    return aEspacioPublico(espacio, membresia.rol, totalMiembros);
  }

  // RF-08: editar espacio (nombre, asistenteActivo) solo ADMINISTRADOR.
  async actualizar(id: string, usuarioId: string, dto: ActualizarEspacioDto): Promise<EspacioPublico> {
    await asegurarAdministrador(this.espacios, id, usuarioId);
    const cambios: { nombre?: string; asistenteActivo?: boolean } = {};
    if (dto.nombre !== undefined) cambios.nombre = dto.nombre.trim();
    if (dto.asistenteActivo !== undefined) cambios.asistenteActivo = dto.asistenteActivo;
    if (Object.keys(cambios).length === 0) {
      throw new BadRequestException('No hay cambios que aplicar');
    }
    const espacio = await this.espacios.actualizar(id, cambios);
    if (cambios.asistenteActivo === false) {
      this.logger.log(`Asistente desactivado en espacio ${id} por usuario ${usuarioId}`);
    }
    const totalMiembros = await this.espacios.contarMiembros(id);
    const membresia = await asegurarMiembro(this.espacios, id, usuarioId);
    return aEspacioPublico(espacio, membresia.rol, totalMiembros);
  }

  // RF-06: invitación interna por correo registrado. Nunca envía SMTP ni publica token.
  async invitar(
    espacioId: string,
    usuarioId: string,
    dto: CrearInvitacionDto,
  ): Promise<{ id: string; email: string; rol: RolEspacio; expiraEn: Date }> {
    await asegurarAdministrador(this.espacios, espacioId, usuarioId);
    const email = dto.email.trim().toLowerCase();
    const rol: RolEspacio = dto.rol ?? 'MIEMBRO';

    const espacio = await this.espacios.buscarPorId(espacioId);
    if (!espacio) {
      throw new NotFoundException('Espacio no encontrado');
    }

    const tokenPlano = randomBytes(32).toString('hex');
    const tokenHash = sha256Hex(tokenPlano); // NUNCA se persiste el token plano
    const expiraEn = new Date(Date.now() + INVITACION_TTL_MS);
    const invitacion = await this.espacios.crearInvitacion({
      tokenHash,
      email,
      rol,
      espacioId,
      invitadoPorId: usuarioId,
      expiraEn,
    });

    // El token NUNCA se devuelve en la respuesta.
    return { id: invitacion.id, email: invitacion.email, rol: invitacion.rol, expiraEn: invitacion.expiraEn };
  }

  async listarInvitacionesPendientes(usuarioId: string, tipo: 'RECIBIDAS'|'ENVIADAS', paginacion: PaginacionDto) {
    const r = await this.espacios.listarInvitacionesPendientes(usuarioId, tipo, paginacion.page, paginacion.pageSize);
    return envelope(r.datos, r.total, paginacion.page, paginacion.pageSize);
  }

  // RF-06: aceptar invitación. El :token es el del enlace del correo. Un solo uso.
  async aceptarInvitacion(
    tokenPlano: string,
    usuarioId: string,
  ): Promise<{ espacio: { id: string; nombre: string; miRol: RolEspacio }; mensaje: string }> {
    return this.aceptarPorSelector({ tokenHash: sha256Hex(tokenPlano) }, usuarioId);
  }

  /** Operaciones de aplicación preparadas; no añaden rutas HTTP por ID en esta etapa. */
  aceptarInvitacionPorId(id: string, usuarioId: string) {
    return this.aceptarPorSelector({ id }, usuarioId);
  }

  async rechazarInvitacion(selector: SelectorInvitacion, usuarioId: string): Promise<{ mensaje: string }> {
    await this.resolverInvitacion(selector, usuarioId, 'RECHAZADA');
    return { mensaje: 'Invitación rechazada' };
  }

  private async aceptarPorSelector(selector: SelectorInvitacion, usuarioId: string) {
    const resultado = await this.resolverInvitacion(selector, usuarioId, 'ACEPTADA');
    if ('error' in resultado || !resultado.membresia) throw new ConflictException('La invitación ya fue resuelta');
    return {
      espacio: { ...resultado.espacio, miRol: resultado.membresia.rol },
      mensaje: 'Invitación aceptada',
    };
  }

  private async resolverInvitacion(selector: SelectorInvitacion, usuarioId: string, resolucion: ResolucionInvitacion) {
    const resultado = await this.espacios.resolverInvitacion({ selector, usuarioId, resolucion });
    if ('error' in resultado) {
      if (selector.id !== undefined && ['INVALIDA','OTRO_CORREO','ESPACIO_NO_ENCONTRADO'].includes(resultado.error))
        throw new NotFoundException('Invitación no encontrada o no disponible');
      switch (resultado.error) {
        case 'INVALIDA': throw new BadRequestException('La invitación es inválida o ha caducado');
        case 'OTRO_CORREO': throw new ForbiddenException('La invitación pertenece a otro correo');
        case 'YA_MIEMBRO': throw new ConflictException('Ya eres miembro del espacio');
        case 'CONFLICTO': throw new ConflictException('La invitación ya fue resuelta');
        case 'USUARIO_NO_ENCONTRADO': throw new NotFoundException('Usuario no encontrado');
        case 'ESPACIO_NO_ENCONTRADO': throw new NotFoundException('Espacio no encontrado');
      }
    }
    return resultado;
  }

  async listarMiembros(espacioId: string, usuarioId: string, paginacion: PaginacionDto) {
    const r = await this.espacios.listarMiembros(espacioId, usuarioId, paginacion.page, paginacion.pageSize);
    const pagina = envelope(r.datos, r.total, paginacion.page, paginacion.pageSize);
    return { ...pagina, meta: { ...pagina.meta, totalAdministradores: r.totalAdministradores } };
  }

  // RF-07: autoridad/objetivo/último administrador se resuelven atómicamente.
  async quitarMiembro(
    espacioId: string,
    usuarioId: string,
    objetivoUsuarioId: string,
  ): Promise<void> {
    await this.espacios.gestionarMembresia({ espacioId, actorId: usuarioId, objetivoId: objetivoUsuarioId, accion: 'QUITAR' });
  }

  // RF-07: cambiar rol. Solo ADMINISTRADOR. No se puede degradar al último ADMIN.
  async cambiarRol(
    espacioId: string,
    usuarioId: string,
    objetivoUsuarioId: string,
    dto: ActualizarRolDto,
  ): Promise<{ usuarioId: string; espacioId: string; rol: RolEspacio }> {
    const actualizada = await this.espacios.gestionarMembresia({ espacioId, actorId: usuarioId, objetivoId: objetivoUsuarioId, accion: 'ROL', rol: dto.rol });
    if (!actualizada) {
      throw new NotFoundException('Miembro no encontrado');
    }
    return { usuarioId: objetivoUsuarioId, espacioId, rol: actualizada.rol };
  }

  // Salir del espacio. Último administrador: 409 incluso si está solo.
  async salir(espacioId: string, usuarioId: string): Promise<void> {
    await this.espacios.gestionarMembresia({ espacioId, actorId: usuarioId, objetivoId: usuarioId, accion: 'SALIR' });
  }
}
