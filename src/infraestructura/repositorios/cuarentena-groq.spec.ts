import { bloqueoCuarentenaGroq } from './cuarentena-groq';

describe('referencia de cuarentena Groq', () => {
  const t = new Date('2026-12-08T12:00:00.000Z');
  const at = (s: number) => new Date(t.getTime() + s * 1000);
  const check = (now: Date, dispatch: Date | null = t, created: Date | null = t, seconds = 300) =>
    bloqueoCuarentenaGroq({ ahora: now, ultimoDespacho: dispatch, creadaEn: created, cuarentenaSegundos: seconds });

  it('bloquea a 299 s y libera la exclusión temporal a 300 s desde despacho', () => {
    expect(check(at(299))).toBe(true);
    expect(check(at(300))).toBe(false);
  });
  it('para historia sin despacho añade el lease máximo antes de la cuarentena', () => {
    expect(check(at(314), null)).toBe(true);
    expect(check(at(315), null)).toBe(false);
  });
  it('no inventa fechas y falla cerrado ante datos temporales imposibles', () => {
    expect(check(at(10000), null, null)).toBe(true);
    expect(check(at(10000), new Date(NaN))).toBe(true);
    expect(check(new Date(NaN))).toBe(true);
  });
  it('limita la configuración sin permitir reducir la protección aprobada', () => {
    expect(check(at(301), t, t, 299)).toBe(true);
    expect(check(at(301), t, t, 86401)).toBe(true);
    expect(check(at(301), t, t, 301)).toBe(false);
  });
});
