import { calcularEstimacionP6, EntradaEstimacionP6, ResultadoEstimacionP6 } from './estimacion-p6';

function entrada(cuentas: readonly number[] = [1, 2, 3, 4], cambios: Partial<EntradaEstimacionP6> = {}): EntradaEstimacionP6 {
  return { coberturaAcreditada: true, semanasVerificadas: cuentas.length,
    finalizacionesContablesPorSemana: cuentas, tareasRestantes: 9,
    fechaFin: '2026-12-31', calculadoEn: '2026-11-30T12:00:00.000Z', ...cambios };
}
function disponible(resultado: ResultadoEstimacionP6) {
  if (!resultado.estimacion.disponible) throw new Error('Se esperaba estimación disponible');
  return resultado.estimacion;
}
const ERROR = 'Entrada P6 no válida';

describe('RF28 P6 puro: gates y shape §20', () => {
  it.each([[], [0], [0, 0], [1, 2, 3, 4]].map(c => [c]))('sin cobertura omite ritmo para %j', cuentas => {
    expect(calcularEstimacionP6(entrada(cuentas, { coberturaAcreditada: false, tareasRestantes: 0 })))
      .toEqual({ calculadoEn: '2026-11-30T12:00:00.000Z', tareasRestantes: 0,
        estimacion: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } });
  });
  it.each([[], [0], [100]].map(c => [c]))('n insuficiente válido %j precede T0', cuentas => {
    const r = calcularEstimacionP6(entrada(cuentas, { tareasRestantes: 0 }));
    expect(r.estimacion).toEqual({ disponible: false, motivo: 'SEMANAS_VERIFICADAS_INSUFICIENTES' });
    expect(r).not.toHaveProperty('ritmo');
  });
  it.each([[0, 0], [0, 0, 0], [0, 0, 0, 0]].map(c => [c]))('T0 precede R0 con n=%j', cuentas => {
    const r = calcularEstimacionP6(entrada(cuentas, { tareasRestantes: 0 }));
    expect(r.ritmo).toEqual({ disponible: true, valor: 0, unidad: 'tareas/semana', semanasVerificadas: cuentas.length });
    expect(disponible(r)).toEqual({ disponible: true, fechaPunto: '2026-11-30',
      rango: { mejor: '2026-11-30', peor: '2026-11-30' }, categoria: null });
  });
  it.each([[0, 0], [0, 0, 0], [0, 0, 0, 0]].map(c => [c]))('R0 con T positivo %j', cuentas => {
    const r = calcularEstimacionP6(entrada(cuentas));
    expect(r.estimacion).toEqual({ disponible: false, motivo: 'RITMO_CERO' });
    expect(r.ritmo?.valor).toBe(0);
  });
  it.each([[1, 2], [1, 2, 3], [1, 2, 3, 4]].map(c => [c]))('divisor real n=2/3/4 %j', cuentas => {
    const r = calcularEstimacionP6(entrada(cuentas));
    expect(r.ritmo?.valor).toBe(cuentas.reduce((a, b) => a + b, 0) / cuentas.length);
    expect(r.ritmo?.semanasVerificadas).toBe(cuentas.length);
  });
  it('shape ratificado, sin requerir proyectoId y sin redondear ritmo', () => {
    expect(calcularEstimacionP6(entrada())).toEqual({ calculadoEn: '2026-11-30T12:00:00.000Z',
      tareasRestantes: 9, ritmo: { disponible: true, valor: 2.5, unidad: 'tareas/semana', semanasVerificadas: 4 },
      estimacion: { disponible: true, fechaPunto: '2026-12-26',
        rango: { mejor: '2026-12-16', peor: '2027-02-01' }, categoria: 'en_riesgo' } });
  });
});

describe('RF28 P6 puro: fracciones exactas, extremos y clasificación', () => {
  it.each([null, '2026-12-31'])('semana cero verificada abre rango, F=%s', fechaFin => {
    const r = calcularEstimacionP6(entrada([0, 3], { tareasRestantes: 1, fechaFin }));
    expect(r.ritmo?.valor).toBe(1.5);
    expect(disponible(r)).toEqual({ disponible: true, fechaPunto: '2026-12-05',
      rango: { mejor: '2026-12-03', peor: null }, categoria: fechaFin ? 'en_riesgo' : null });
  });
  it.each([
    [[3, 3], 1, '2026-12-03'], // ceil(7/3)=3, no 2
    [[21, 21], 1, '2026-12-01'], // ceil(1/3)=1
    [[49, 49], 7, '2026-12-01'], // frontera exacta, no epsilon
  ] as const)('igualdad semanal %j T=%s colapsa rango', (cuentas, tareasRestantes, fecha) => {
    expect(disponible(calcularEstimacionP6(entrada(cuentas, { tareasRestantes, fechaFin: null }))))
      .toEqual({ disponible: true, fechaPunto: fecha, rango: { mejor: fecha, peor: fecha }, categoria: null });
  });
  it('punto entre extremos finitos, ritmo IEEE754 sin redondeo de negocio', () => {
    const r = calcularEstimacionP6(entrada([1, 2, 2], { tareasRestantes: 2 }));
    expect(r.ritmo?.valor).toBe(5 / 3);
    const e = disponible(r);
    expect(e.rango.mejor <= e.fechaPunto).toBe(true);
    expect(e.fechaPunto <= e.rango.peor!).toBe(true);
  });
  it.each([
    ['2026-12-07', 'a_tiempo'], ['2026-11-30', 'ajustado'], ['2026-11-29', 'en_riesgo'],
    [null, null], ['2026-12-07T23:59:59Z', 'a_tiempo'],
  ])('peor en F, F+7, F+8 o sin F (%s)', (fechaFin, categoria) => {
    expect(disponible(calcularEstimacionP6(entrada([1, 1], { tareasRestantes: 1, fechaFin }))).categoria).toBe(categoria);
  });
  it.each([['2026-11-29', 'ajustado'], ['2026-11-22', 'en_riesgo']])('F pasada no implica riesgo automáticamente %s', (fechaFin, categoria) => {
    expect(disponible(calcularEstimacionP6(entrada([7, 7], { tareasRestantes: 1, fechaFin }))).categoria).toBe(categoria);
  });
  it('intermedios > MAX_SAFE_INTEGER exactos con resultado pequeño', () => {
    const max = Number.MAX_SAFE_INTEGER;
    const r = calcularEstimacionP6(entrada([max, max, max, max], { tareasRestantes: max }));
    expect(r.ritmo?.valor).toBe(max);
    expect(disponible(r).fechaPunto).toBe('2026-12-07');
    expect(disponible(r).rango).toEqual({ mejor: '2026-12-07', peor: '2026-12-07' });
    expect(() => JSON.stringify(r)).not.toThrow();
  });
  it('racional que un ceil Number sobreestima por IEEE754', () => {
    // 7*T/49 = 9 exactamente; (7/49)*63 no se usa.
    expect(disponible(calcularEstimacionP6(entrada([49, 49], { tareasRestantes: 63 }))).fechaPunto).toBe('2026-12-09');
  });
  it.each([
    entrada([1, 1], { tareasRestantes: Number.MAX_SAFE_INTEGER }),
    entrada([1, 1], { calculadoEn: '9999-12-31T00:00:00Z', tareasRestantes: 1 }),
    entrada([0, 1], { tareasRestantes: Number.MAX_SAFE_INTEGER }),
  ])('overflow fecha falla cerrado sin motivo de negocio adicional', valor => {
    expect(() => calcularEstimacionP6(valor)).toThrow(ERROR);
  });
});

describe('RF28 P6 puro: calendario UTC', () => {
  it.each([
    ['2026-01-31T23:59:59.999Z', '2026-02-01'],
    ['2026-12-31T23:59:59Z', '2027-01-01'],
    ['2028-02-28T12:00:00Z', '2028-02-29'],
    ['2028-02-29T12:00:00Z', '2028-03-01'],
    ['2026-02-28T12:00:00Z', '2026-03-01'],
    ['2026-11-30T00:00:00Z', '2026-12-01'],
    ['2026-11-30T23:59:59.999Z', '2026-12-01'],
    ['2026-03-08T01:59:59Z', '2026-03-09'], // transición DST EEUU
    ['2026-11-01T23:59:59Z', '2026-11-02'],
    ['0000-02-28T00:00:00Z', '0000-02-29'],
    ['2026-11-30T12:00:00.1Z', '2026-12-01'],
  ])('corte %s → %s sin hora local', (calculadoEn, fecha) => {
    expect(disponible(calcularEstimacionP6(entrada([7, 7], { calculadoEn, tareasRestantes: 1 }))).fechaPunto).toBe(fecha);
  });
  it('no infiere semana actual ni historial desde el corte', () => {
    expect(calcularEstimacionP6(entrada([], { calculadoEn: '2026-11-30T00:00:00Z' })).estimacion)
      .toEqual({ disponible: false, motivo: 'SEMANAS_VERIFICADAS_INSUFICIENTES' });
  });
});

describe('RF28 P6 puro: validación completa antes de negocio', () => {
  const numerosInvalidos: unknown[] = [NaN, Infinity, -Infinity, 1.5, -1, Number.MAX_SAFE_INTEGER + 1, '2', null, undefined, 2n, true];
  it.each(numerosInvalidos)('rechaza entero inválido %s en cada posición', numero => {
    for (const valor of [
      { ...entrada(), semanasVerificadas: numero }, { ...entrada(), tareasRestantes: numero },
      { ...entrada([1, 2]), finalizacionesContablesPorSemana: [1, numero] },
    ]) expect(() => calcularEstimacionP6(valor)).toThrow(ERROR);
  });
  it.each([null, undefined, [], 1, 'x', new Date('2026-01-01'), Object.create({})])('rechaza shape raíz %s', valor => {
    expect(() => calcularEstimacionP6(valor)).toThrow(ERROR);
  });
  it.each([
    { ...entrada(), extra: 1 }, { ...entrada(), proyectoId: 'no requerido' },
    { ...entrada(), [Symbol('extra')]: 1 }, { ...entrada(), coberturaAcreditada: 'true' },
    { ...entrada(), coberturaAcreditada: 0 }, { ...entrada(), semanasVerificadas: 5 },
    { ...entrada(), semanasVerificadas: 3 }, { ...entrada([]), semanasVerificadas: 1 },
    { ...entrada(), fechaFin: undefined }, { ...entrada(), calculadoEn: new Date('2026-01-01') },
  ])('rechaza campos/shape inconsistentes', valor => {
    expect(() => calcularEstimacionP6(valor)).toThrow(ERROR);
  });
  it.each(['2026-02-29', '2028-02-30', '2026-04-31', '2026-13-01', '2026-00-01',
    '2026-01-00', '26-01-01', '2026-1-01', '2026-01-01T24:00:00Z',
    '2026-01-01T12:60:00Z', '2026-01-01T12:00:60Z', '2026-01-01T12:00:00+00:00',
    '2026-01-01T12:00:00', '2026-01-01T12:00:00.1234Z', '+010000-01-01T00:00:00Z', ''])('rechaza fecha estricta %s', fecha => {
    expect(() => calcularEstimacionP6(entrada([], { coberturaAcreditada: false, fechaFin: fecha }))).toThrow(ERROR);
    expect(() => calcularEstimacionP6(entrada([], { coberturaAcreditada: false, calculadoEn: fecha }))).toThrow(ERROR);
  });
  it('calculadoEn exige timestamp UTC Z, fecha sola permitida solo para fechaFin', () => {
    expect(() => calcularEstimacionP6(entrada([], { calculadoEn: '2026-01-01' }))).toThrow(ERROR);
  });
  it('campos faltantes, no enumerables válidos y null prototype', () => {
    for (const clave of Object.keys(entrada())) {
      const valor = { ...entrada() } as Record<string, unknown>;
      delete valor[clave];
      expect(() => calcularEstimacionP6(valor)).toThrow(ERROR);
    }
    const plano = Object.assign(Object.create(null) as object, entrada());
    Object.defineProperty(plano, 'tareasRestantes', { value: 9, enumerable: false });
    expect(calcularEstimacionP6(plano)).toEqual(calcularEstimacionP6(entrada()));
  });
  it('rechaza getter/setter propios sin ejecutarlos, antes de gates', () => {
    const getter = jest.fn(() => { throw new Error('privado'); });
    for (const clave of Object.keys(entrada())) {
      const valor = entrada([], { coberturaAcreditada: false });
      Object.defineProperty(valor, clave, { get: getter });
      expect(() => calcularEstimacionP6(valor)).toThrow(ERROR);
    }
    const setter = entrada();
    Object.defineProperty(setter, 'fechaFin', { set: getter });
    expect(() => calcularEstimacionP6(setter)).toThrow(ERROR);
    expect(getter).not.toHaveBeenCalled();
  });
  it('arrays densos propios sin extras, symbols, getters ni prototipos extraños', () => {
    const getter = jest.fn(() => 1);
    const accessor = [1, 2];
    Object.defineProperty(accessor, '0', { get: getter });
    const values = [new Array(2), [1], [1, 2, 3], { 0: 1, 1: 2, length: 2 },
      Object.assign([1, 2], { extra: 1 }), Object.assign([1, 2], { [Symbol('x')]: 1 }),
      Object.setPrototypeOf([1, 2], null) as unknown, accessor];
    for (const v of values) expect(() => calcularEstimacionP6({ ...entrada([1, 2]), finalizacionesContablesPorSemana: v })).toThrow(ERROR);
    expect(getter).not.toHaveBeenCalled();
  });
  it('reflexión hostil/revocada no filtra excepciones originales', () => {
    const revocado = Proxy.revocable({}, {});
    revocado.revoke();
    const hostil = new Proxy({}, { ownKeys() { throw new Error('secreto interno'); } });
    for (const v of [revocado.proxy, hostil]) {
      try { calcularEstimacionP6(v); throw new Error('no rechazó'); }
      catch (e) { expect(e).toEqual(new Error(ERROR)); }
    }
  });
  it('fechaFin inválida y conteos inválidos no se ocultan por cobertura/n/T0', () => {
    expect(() => calcularEstimacionP6(entrada([0, -1], { coberturaAcreditada: false, tareasRestantes: 0 }))).toThrow(ERROR);
    expect(() => calcularEstimacionP6(entrada([], { tareasRestantes: 0, fechaFin: 'imposible' }))).toThrow(ERROR);
  });
});

describe('RF28 P6 puro: inmutabilidad y determinismo', () => {
  it('admite frozen input sin mutar, sin alias mutable de entrada', () => {
    const cuentas = Object.freeze([1, 2, 3, 4]);
    const valor = Object.freeze(entrada(cuentas));
    const copia = JSON.stringify(valor);
    const a = calcularEstimacionP6(valor);
    const b = calcularEstimacionP6(valor);
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
    disponible(a).rango.mejor = 'cambio local';
    expect(disponible(b).rango.mejor).toBe('2026-12-16');
    expect(JSON.stringify(valor)).toBe(copia);
    expect(calcularEstimacionP6(valor)).toEqual(b);
  });
  it('no llama reloj ambiental, random, locale ni mutadores de fecha locales', () => {
    const reloj = jest.spyOn(Date, 'now').mockImplementation(() => { throw new Error('reloj'); });
    const random = jest.spyOn(Math, 'random').mockImplementation(() => { throw new Error('random'); });
    const local = jest.spyOn(Date.prototype, 'setHours').mockImplementation(() => { throw new Error('local'); });
    try {
      expect(disponible(calcularEstimacionP6(entrada())).fechaPunto).toBe('2026-12-26');
      expect(reloj).not.toHaveBeenCalled(); expect(random).not.toHaveBeenCalled(); expect(local).not.toHaveBeenCalled();
    } finally { reloj.mockRestore(); random.mockRestore(); local.mockRestore(); }
  });
});
