import type { ErrorResolucionInvitacion, InvitacionEntity, ResolucionInvitacion } from '../puertos/espacio.repository';

export const normalizarCorreoInvitacion = (email: string): string => email.trim().toLowerCase();
export const INVITACION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** VENCIDA es una proyección temporal; no requiere job ni escritura. */
export function estadoInvitacion(i: InvitacionEntity, ahora: Date) {
  if (i.aceptadaEn !== null) return 'ACEPTADA';
  if (i.resultado !== 'PENDIENTE') return i.resultado;
  return i.expiraEn.getTime() <= ahora.getTime() ? 'VENCIDA' : 'PENDIENTE';
}

export function decidirResolucionInvitacion(
  i: InvitacionEntity,
  usuario: { id: string; email: string },
  resolucion: ResolucionInvitacion,
  ahora: Date,
): 'CONSUMIR' | 'REPETIR' | ErrorResolucionInvitacion {
  const estado = estadoInvitacion(i, ahora);
  // Legacy consumida sin actor no acredita ningún reintento, aun con email/membresía coincidentes.
  if (estado === 'ACEPTADA' && !i.resueltoPorUsuarioId) return 'INVALIDA';
  if (normalizarCorreoInvitacion(i.email) !== normalizarCorreoInvitacion(usuario.email)) return 'OTRO_CORREO';
  if (estado === 'VENCIDA') return 'INVALIDA';
  if (estado === 'PENDIENTE') return 'CONSUMIR';
  if (i.resueltoPorUsuarioId !== usuario.id || estado !== resolucion || !i.resueltaEn) return 'CONFLICTO';
  return 'REPETIR';
}
