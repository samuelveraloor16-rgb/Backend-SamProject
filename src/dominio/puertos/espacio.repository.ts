// Puerto (Clean Architecture): acceso del dominio al mundo exterior para espacios,
// membresías e invitaciones. Los adaptadores concretos viven en infraestructura/.

export type RolEspacio = 'ADMINISTRADOR' | 'MIEMBRO';
export type ResolucionInvitacion = 'ACEPTADA' | 'RECHAZADA';
export type SelectorInvitacion = { id: string; tokenHash?: never } | { tokenHash: string; id?: never };
export type ErrorResolucionInvitacion = 'INVALIDA' | 'OTRO_CORREO' | 'YA_MIEMBRO' | 'CONFLICTO' | 'USUARIO_NO_ENCONTRADO' | 'ESPACIO_NO_ENCONTRADO';
export type ResultadoResolverInvitacion =
  | { error: ErrorResolucionInvitacion }
  | { resultado: ResolucionInvitacion; espacio: { id: string; nombre: string }; membresia: MembresiaEntity | null };

export interface EspacioEntity {
  id: string;
  nombre: string;
  esPersonal: boolean;
  asistenteActivo: boolean;
  creadoEn: Date;
  actualizadoEn: Date;
}

export interface MembresiaEntity {
  id: string;
  usuarioId: string;
  espacioId: string;
  rol: RolEspacio;
  creadoEn: Date;
}

/** Espacio visto por un usuario concreto: rol propio y total de miembros. */
export interface EspacioConMembresia {
  espacio: EspacioEntity;
  miRol: RolEspacio;
  totalMiembros: number;
}

export interface InvitacionEntity {
  id: string;
  tokenHash: string;
  email: string;
  rol: RolEspacio;
  espacioId: string;
  invitadoPorId: string | null;
  expiraEn: Date;
  aceptadaEn: Date | null;
  resultado: 'PENDIENTE' | ResolucionInvitacion;
  resueltoPorUsuarioId: string | null;
  resueltaEn: Date | null;
  creadoEn: Date;
}

export interface DatosCrearInvitacion {
  tokenHash: string;
  email: string;
  rol: RolEspacio;
  espacioId: string;
  invitadoPorId: string | null;
  expiraEn: Date;
}

export interface InvitacionPendientePublica {
  id: string; email: string; rol: RolEspacio; estado: 'PENDIENTE';
  espacio: { id: string; nombre: string }; expiraEn: Date; creadoEn: Date;
}

export interface MiembroEspacioPublico {
  usuarioId: string; nombre: string; email: string; rol: RolEspacio;
}
export type GestionMembresia = {
  espacioId: string; actorId: string; objetivoId: string;
} & ({ accion: 'ROL'; rol: RolEspacio } | { accion: 'QUITAR' | 'SALIR' });

export interface EspacioRepository {
  /** RF-05: espacios del usuario (personales primero, luego por creadoEn). Sin paginación: el volumen por usuario es pequeño. */
  listarDeUsuario(usuarioId: string): Promise<EspacioConMembresia[]>;
  buscarPorId(id: string): Promise<EspacioEntity | null>;
  obtenerMembresia(espacioId: string, usuarioId: string): Promise<MembresiaEntity | null>;
  /** RF-06: crea espacio de equipo; el creador queda ADMINISTRADOR y se crea su Bandeja de entrada (transacción). */
  crearConAdmin(datos: { nombre: string; creadorId: string }): Promise<EspacioEntity>;
  actualizar(
    id: string,
    datos: { nombre?: string; asistenteActivo?: boolean },
  ): Promise<EspacioEntity>;
  contarMiembros(espacioId: string): Promise<number>;
  contarAdministradores(espacioId: string): Promise<number>;
  /** Busca un usuario por correo (para detectar "ya es miembro" al invitar). */
  buscarUsuarioPorEmail(email: string): Promise<{ id: string; email: string } | null>;

  crearInvitacion(datos: DatosCrearInvitacion): Promise<InvitacionEntity>;
  listarInvitacionesPendientes(usuarioId: string, tipo: 'RECIBIDAS' | 'ENVIADAS', page: number, pageSize: number): Promise<{
    datos: InvitacionPendientePublica[]; total: number;
  }>;
  buscarInvitacionPorTokenHash(tokenHash: string): Promise<InvitacionEntity | null>;
  /** Una TX: lee correo actual del usuario servidor, bloquea, valida, consume y crea membresía.
   * Nunca recibe email/rol del cliente. Misma resolución solo idempotente con actor acreditado.
   */
  resolverInvitacion(datos: {
    selector: SelectorInvitacion;
    usuarioId: string;
    resolucion: ResolucionInvitacion;
  }): Promise<ResultadoResolverInvitacion>;

  listarMiembros(espacioId: string, actorId: string, page: number, pageSize: number): Promise<{ datos: MiembroEspacioPublico[]; total: number; totalAdministradores: number }>;
  /** Autoridad y último administrador se validan bajo el mismo lock de espacio. */
  gestionarMembresia(datos: GestionMembresia): Promise<MembresiaEntity | null>;
}

export const ESPACIO_REPOSITORY = Symbol('ESPACIO_REPOSITORY');
