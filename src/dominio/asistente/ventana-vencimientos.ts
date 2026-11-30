import type { TipoVentanaVencimientos } from '../puertos/proximos-vencimientos-asistente.port';

/** Función pura: solo calendario UTC del corte BD recibido, nunca reloj nuevo ni RF15. */
export function ventanaVencimientos(tipo: TipoVentanaVencimientos, corte: Date): { desde: Date; hastaExclusivo: Date } {
  if (!Number.isFinite(corte.getTime())) throw new Error('Corte no válido');
  const desde = new Date(corte);
  desde.setUTCHours(0, 0, 0, 0);
  if (tipo === 'ESTA_SEMANA') desde.setUTCDate(desde.getUTCDate() - (desde.getUTCDay() + 6) % 7);
  const hastaExclusivo = new Date(desde);
  hastaExclusivo.setUTCDate(hastaExclusivo.getUTCDate() + (tipo === 'HOY' ? 1 : tipo === 'ESTA_SEMANA' ? 7 : 14));
  return { desde, hastaExclusivo };
}
