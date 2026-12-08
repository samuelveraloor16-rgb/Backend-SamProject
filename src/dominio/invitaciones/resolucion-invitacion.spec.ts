import type { InvitacionEntity, ResolucionInvitacion } from '../puertos/espacio.repository';
import { decidirResolucionInvitacion, estadoInvitacion } from './resolucion-invitacion';

const ahora = new Date('2026-12-03T12:00:00Z');
const usuario = { id: 'u1', email: ' Invitado@Example.COM ' };
export function invitacionPrueba(overrides: Partial<InvitacionEntity> = {}): InvitacionEntity {
  return { id: 'i1', tokenHash: 'hash', email: 'invitado@example.com', rol: 'MIEMBRO', espacioId: 'e1', invitadoPorId: 'admin', expiraEn: new Date('2026-12-04T00:00:00Z'), aceptadaEn: null, resultado: 'PENDIENTE', resueltoPorUsuarioId: null, resueltaEn: null, creadoEn: ahora, ...overrides };
}

describe('política de resolución de invitaciones (sin BD)', () => {
  it.each<ResolucionInvitacion>(['ACEPTADA', 'RECHAZADA'])('permite %s para correo normalizado vigente', (resolucion) => {
    expect(decidirResolucionInvitacion(invitacionPrueba(), usuario, resolucion, ahora)).toBe('CONSUMIR');
  });
  it('vencimiento exacto es calculado sin modificar estado almacenado', () => {
    const i = invitacionPrueba({ expiraEn: ahora });
    expect(estadoInvitacion(i, ahora)).toBe('VENCIDA');
    expect(i.resultado).toBe('PENDIENTE');
    expect(decidirResolucionInvitacion(i, usuario, 'RECHAZADA', ahora)).toBe('INVALIDA');
  });
  it('correo ajeno no puede aceptar ni rechazar', () => {
    for (const r of ['ACEPTADA', 'RECHAZADA'] as const) {
      expect(decidirResolucionInvitacion(invitacionPrueba(), { id: 'otro', email: 'otro@example.com' }, r, ahora)).toBe('OTRO_CORREO');
    }
  });
  it('legacy aceptada sin actor sigue consumida y no infiere identidad', () => {
    const i = invitacionPrueba({ aceptadaEn: ahora });
    expect(estadoInvitacion(i, ahora)).toBe('ACEPTADA');
    expect(decidirResolucionInvitacion(i, usuario, 'ACEPTADA', ahora)).toBe('INVALIDA');
    expect(decidirResolucionInvitacion(i, usuario, 'RECHAZADA', ahora)).toBe('INVALIDA');
  });
  it.each<ResolucionInvitacion>(['ACEPTADA', 'RECHAZADA'])('repite %s solo para actor/fecha acreditados aun después de expiración', (resultado) => {
    const i = invitacionPrueba({ resultado, resueltoPorUsuarioId: usuario.id, resueltaEn: ahora, expiraEn: new Date(0) });
    expect(decidirResolucionInvitacion(i, usuario, resultado, ahora)).toBe('REPETIR');
    expect(decidirResolucionInvitacion(i, { ...usuario, id: 'otro' }, resultado, ahora)).toBe('CONFLICTO');
    expect(decidirResolucionInvitacion(i, usuario, resultado === 'ACEPTADA' ? 'RECHAZADA' : 'ACEPTADA', ahora)).toBe('CONFLICTO');
    expect(decidirResolucionInvitacion({ ...i, resueltaEn: null }, usuario, resultado, ahora)).toBe('CONFLICTO');
    expect(decidirResolucionInvitacion(i, { ...usuario, email: 'cambiado@example.com' }, resultado, ahora)).toBe('OTRO_CORREO');
  });
});
