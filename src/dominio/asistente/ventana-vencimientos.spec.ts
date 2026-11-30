import { ventanaVencimientos } from './ventana-vencimientos';
import type { TipoVentanaVencimientos } from '../puertos/proximos-vencimientos-asistente.port';

describe('16D calendario puro UTC, independiente del día local RF15', () => {
  it.each<[TipoVentanaVencimientos, string, string, string]>([
    ['HOY', '2026-11-29T15:00:00Z', '2026-11-29', '2026-11-30'],
    ['ESTA_SEMANA', '2026-11-29T23:59:59.999Z', '2026-11-23', '2026-11-30'],
    ['ESTA_SEMANA', '2026-11-30T00:00:00Z', '2026-11-30', '2026-12-07'],
    ['PROXIMOS_14_DIAS', '2026-11-29T15:00:00Z', '2026-11-29', '2026-12-13'],
    ['HOY', '2026-12-31T23:59:59.999Z', '2026-12-31', '2027-01-01'],
    ['ESTA_SEMANA', '2027-01-01T12:00:00Z', '2026-12-28', '2027-01-04'],
    ['PROXIMOS_14_DIAS', '2026-12-31T23:59:59Z', '2026-12-31', '2027-01-14'],
    ['HOY', '2028-02-28T12:00:00Z', '2028-02-28', '2028-02-29'],
    ['HOY', '2028-02-29T12:00:00Z', '2028-02-29', '2028-03-01'],
    ['PROXIMOS_14_DIAS', '2028-02-20T12:00:00Z', '2028-02-20', '2028-03-05'],
    ['HOY', '2026-03-08T07:30:00Z', '2026-03-08', '2026-03-09'],
    ['ESTA_SEMANA', '2026-11-01T06:30:00Z', '2026-10-26', '2026-11-02'],
    ['PROXIMOS_14_DIAS', '2026-03-01T12:00:00Z', '2026-03-01', '2026-03-15'],
  ])('%s corte %s -> [%s,%s)', (tipo, iso, desde, hasta) => {
    const corte = new Date(iso);
    // Si la función usara calendario local, falla incluso en un host configurado UTC.
    const local = jest.spyOn(Date.prototype, 'getDay').mockImplementation(() => { throw new Error('no local'); });
    const horas = jest.spyOn(Date.prototype, 'setHours').mockImplementation(() => { throw new Error('no local'); });
    try {
      const ventana = ventanaVencimientos(tipo, corte);
      expect(ventana.desde.toISOString()).toBe(`${desde}T00:00:00.000Z`);
      expect(ventana.hastaExclusivo.toISOString()).toBe(`${hasta}T00:00:00.000Z`);
      expect(corte.toISOString()).toBe(new Date(iso).toISOString());
    } finally { local.mockRestore(); horas.mockRestore(); }
  });
  it('rechaza corte inválido, no usa reloj para sustituirlo', () => {
    expect(() => ventanaVencimientos('HOY', new Date(NaN))).toThrow('Corte no válido');
  });
});
