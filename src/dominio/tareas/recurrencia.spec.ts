import { reglaRecurrencia, siguienteFecha } from './recurrencia';

describe('Recurrencia civil experimental', () => {
  it.each([
    ['DIARIA', '2026-01-31T17:21:04.123Z', '2026-02-01T17:21:04.123Z'],
    ['SEMANAL', '2026-12-28T17:21:04.123Z', '2027-01-04T17:21:04.123Z'],
    ['MENSUAL', '2024-01-31T17:21:04.123Z', '2024-02-29T17:21:04.123Z'],
  ] as const)('%s avanza desde fecha programada', (f, from, to) => {
    const d = new Date(from);
    expect(siguienteFecha(d, reglaRecurrencia(f, 'America/Guayaquil', d)).toISOString()).toBe(to);
  });
  it('conserva 31 como ancla tras febrero y permite reiniciarla editando fecha', () => {
    const d = new Date('2026-01-31T10:00:00Z');
    const r = reglaRecurrencia('MENSUAL', 'UTC', d);
    const feb = siguienteFecha(d, r);
    expect(feb.toISOString()).toBe('2026-02-28T10:00:00.000Z');
    expect(siguienteFecha(feb, r).toISOString()).toBe('2026-03-31T10:00:00.000Z');
    expect(siguienteFecha(feb, reglaRecurrencia('MENSUAL', 'UTC', feb)).toISOString()).toBe('2026-03-28T10:00:00.000Z');
  });
  it('DST gap desplaza por salto y luego recupera hora ancla', () => {
    const d = new Date('2026-03-07T07:30:00.111Z');
    const r = reglaRecurrencia('DIARIA', 'America/New_York', d);
    const gap = siguienteFecha(d, r);
    expect(gap.toISOString()).toBe('2026-03-08T07:30:00.111Z');
    expect(siguienteFecha(gap, r).toISOString()).toBe('2026-03-09T06:30:00.111Z');
  });
  it('DST overlap elige la primera ocurrencia', () => {
    const d = new Date('2026-10-31T05:30:00Z');
    expect(siguienteFecha(d, reglaRecurrencia('DIARIA', 'America/New_York', d)).toISOString()).toBe('2026-11-01T05:30:00.000Z');
  });
  it('semana civil atraviesa DST conservando la hora, no 168 horas fijas', () => {
    const d = new Date('2026-03-01T14:00:00Z');
    expect(siguienteFecha(d, reglaRecurrencia('SEMANAL', 'America/New_York', d)).toISOString()).toBe('2026-03-08T13:00:00.000Z');
  });
  it('resuelve un gap de media hora, sin asumir salto de una hora', () => {
    const d = new Date('2026-10-02T15:45:00Z');
    expect(siguienteFecha(d, reglaRecurrencia('DIARIA', 'Australia/Lord_Howe', d)).toISOString()).toBe('2026-10-03T15:45:00.000Z');
  });
  it('rechaza fecha ausente, zona inválida y offsets; no repetir borra anclas', () => {
    expect(() => reglaRecurrencia('DIARIA', 'UTC', null)).toThrow('fechaLimite');
    for (const zone of [undefined, 'No/Existe', '+05:00']) expect(() => reglaRecurrencia('DIARIA', zone, new Date())).toThrow('IANA');
    expect(reglaRecurrencia('NO_REPETIR', undefined, null)).toEqual({ frecuencia: 'NO_REPETIR', zonaHoraria: null, diaAncla: null, horaAncla: null });
  });
});
