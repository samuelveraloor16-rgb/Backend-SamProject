import { verificarCoberturaHistorica as verificar } from './verificar-cobertura-historica';

const fecha = (dia: string) => `${dia}T00:00:00.000Z`;
const epoca = (desde: string, hasta: string) => ({ desde: fecha(desde), hasta: fecha(hasta) });
const base = () => ({
  epocas: [epoca('2026-10-01', '2026-11-30')],
  proyectoCreadoEn: fecha('2026-01-01'), corteUtc: fecha('2026-11-30'),
});
const marcas = (entrada: unknown) => verificar(entrada).semanas.map(s => s.verificada);

describe('verificarCoberturaHistorica: supuesto sintético, nunca atestación', () => {
  it('devuelve cuatro semanas cerradas; lunes exacto excluye actual', () => {
    const resultado = verificar(base());
    expect(resultado.semanas.map(s => s.desde)).toEqual([
      fecha('2026-11-02'), fecha('2026-11-09'), fecha('2026-11-16'), fecha('2026-11-23'),
    ]);
    expect(resultado.semanas[3]!.hasta).toBe(fecha('2026-11-30'));
    expect(marcas(base())).toEqual([true, true, true, true]);
  });
  it('domingo último milisegundo todavía excluye la semana en curso', () => {
    const dato = base();
    dato.corteUtc = '2026-11-29T23:59:59.999Z';
    dato.epocas = [epoca('2026-10-01', '2026-11-23')];
    expect(verificar(dato).semanas[3]!.hasta).toBe(fecha('2026-11-23'));
  });
  it('no une adyacentes que conjuntamente cubrirían una semana', () => {
    const dato = base();
    dato.epocas = [epoca('2026-11-02', '2026-11-05'), epoca('2026-11-05', '2026-11-09')];
    expect(marcas(dato)).toEqual([false, false, false, false]);
    expect(verificar(dato).intervalos).toEqual(dato.epocas);
  });
  it('conserva orden e intervalos separados, incluidos gaps', () => {
    const dato = base();
    dato.epocas = [epoca('2026-11-16', '2026-11-30'), epoca('2026-11-02', '2026-11-09')];
    expect(verificar(dato).intervalos).toEqual(dato.epocas);
    expect(marcas(dato)).toEqual([true, false, true, true]);
  });
  it.each(['2026-11-16', '2026-11-16T00:00:00.001Z'])('exige existencia desde inicio: %s', valor => {
    const dato = base();
    dato.proyectoCreadoEn = valor.includes('T') ? valor : fecha(valor);
    expect(marcas(dato)).toEqual(valor.includes('T') ? [false, false, false, true] : [false, false, true, true]);
  });
  it('sin épocas no acredita ni inventa conteos; creación en corte es válida', () => {
    const dato = { ...base(), epocas: [], proyectoCreadoEn: fecha('2026-11-30') };
    expect(marcas(dato)).toEqual([false, false, false, false]);
    expect(Object.keys(verificar(base()).semanas[0]!)).toEqual(['desde', 'hasta', 'verificada']);
    expect(JSON.stringify(verificar(base()))).not.toMatch(/finalizaciones|disponible|promedio/);
  });
  it.each([
    ['2027-01-04', '2026-12-07'], ['2024-03-04', '2024-02-05'],
    ['2026-12-01', '2026-11-02'],
  ])('calendario año/mes/bisiesto %s', (corte, inicio) => {
    const resultado = verificar({ epocas: [], proyectoCreadoEn: fecha('2020-01-01'), corteUtc: fecha(corte) });
    expect(resultado.semanas[0]!.desde).toBe(fecha(inicio));
    expect(resultado.semanas.every(s => new Date(s.desde).getUTCDay() === 1)).toBe(true);
  });
  it('no muta entradas congeladas ni comparte registros', () => {
    const dato = base();
    Object.freeze(dato.epocas[0]); Object.freeze(dato.epocas); Object.freeze(dato);
    const resultado = verificar(dato);
    resultado.intervalos[0]!.desde = 'cambiado';
    expect(dato.epocas[0]!.desde).toBe(fecha('2026-10-01'));
  });
  it('corte intrasemanal no trunca la época ni incluye semana actual', () => {
    const dato = { ...base(), corteUtc: '2026-12-02T12:34:56.789Z' };
    dato.epocas = [{ desde: fecha('2026-10-01'), hasta: dato.corteUtc }];
    expect(verificar(dato).intervalos).toEqual(dato.epocas);
    expect(verificar(dato).semanas[3]!.hasta).toBe(fecha('2026-11-30'));
  });
  it.each([
    Object.assign([], { extra: true }),
    Object.assign([], { [Symbol('extra')]: true }),
    [{ ...epoca('2026-11-02', '2026-11-09'), [Symbol('extra')]: true }],
    [{ desde: NaN, hasta: fecha('2026-11-09') }],
    [{ desde: new Date('2026-11-02'), hasta: fecha('2026-11-09') }],
    [{ desde: fecha('2026-11-02') }],
  ].map(epocas => ({ epocas })))('rechaza propiedades/símbolos/fechas anidadas %#', ({ epocas }) => {
    expect(() => verificar({ ...base(), epocas })).toThrow(TypeError);
  });
  it.each([
    [epoca('2026-11-02', '2026-11-10'), epoca('2026-11-09', '2026-11-16')],
    [epoca('2026-11-02', '2026-11-09'), epoca('2026-11-02', '2026-11-09')],
    [epoca('2026-11-02', '2026-11-02')],
    [epoca('2026-11-09', '2026-11-02')],
    [{ desde: fecha('2026-11-02'), hasta: null }],
    [epoca('2026-11-02', '2026-12-01')],
    [epoca('2026-12-01', '2026-12-02')],
  ])('rechaza límites ambiguos/abiertos/futuros %#', (...epocas) => {
    expect(() => verificar({ ...base(), epocas })).toThrow(TypeError);
  });
  it.each([
    null, [], NaN, new Date(), { ...base(), extra: true },
    { ...base(), [Symbol('x')]: 1 },
    { ...base(), corteUtc: NaN },
    { ...base(), corteUtc: '2026-02-30T00:00:00.000Z' },
    { ...base(), corteUtc: '2026-11-30T00:00:00Z' },
    { ...base(), corteUtc: '2026-11-30T00:00:00.000+00:00' },
    { ...base(), proyectoCreadoEn: fecha('2026-12-01') },
    { ...base(), epocas: new Array(1) },
    { ...base(), epocas: [{ ...epoca('2026-11-02', '2026-11-09'), eventos: 0 }] },
    Object.assign(Object.create({ heredado: true }) as object, base()),
  ])('rechaza estructura/fecha estricta %#', entrada => {
    expect(() => verificar(entrada)).toThrow('Entrada de cobertura no válida');
  });
  it('rechaza accessors sin ejecutarlos en cada nivel', () => {
    const getter = jest.fn(() => { throw new Error('filtración'); });
    for (const entrada of [
      Object.defineProperty(base(), 'corteUtc', { get: getter }),
      { ...base(), epocas: [Object.defineProperty({}, 'desde', { get: getter })] },
      { ...base(), epocas: Object.defineProperty([{}], '0', { get: getter }) },
    ]) expect(() => verificar(entrada)).toThrow(TypeError);
    expect(getter).not.toHaveBeenCalled();
  });
  it('rechaza proxies y revocados sin ejecutar traps ni filtrar errores', () => {
    const trap = jest.fn(() => { throw new Error('secreto'); });
    const proxy = new Proxy(base(), { getPrototypeOf: trap, ownKeys: trap, get: trap });
    const revocado = Proxy.revocable({}, {}); revocado.revoke();
    for (const entrada of [proxy, revocado.proxy, { ...base(), epocas: proxy }, { ...base(), epocas: [proxy] }]) {
      expect(() => verificar(entrada)).toThrow('Entrada de cobertura no válida');
    }
    expect(trap).not.toHaveBeenCalled();
  });
});
