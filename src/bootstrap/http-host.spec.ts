import { selectHttpHost, validateHttpHost } from './http-host';

describe('Bootstrap HTTP — selección y validación de HOST sin servidor ni BD', () => {
  it('selecciona loopback IPv4 cuando HOST no está definida', () => {
    expect(selectHttpHost(undefined)).toBe('127.0.0.1');
  });

  it.each(['', ' ', '\t\n'])('selecciona loopback seguro para entorno vacío %j', (value) => {
    expect(selectHttpHost(value)).toBe('127.0.0.1');
  });

  it.each(['127.0.0.1', '::1'])('acepta loopback numérico explícito %s', (value) => {
    expect(validateHttpHost(value)).toBe(value);
    expect(selectHttpHost(value)).toBe(value);
  });

  it.each(['10.0.0.1', '10.255.255.254', '172.16.0.1', '172.31.255.254', '192.168.1.20'])('acepta IPv4 LAN privada %s', (value) => {
    expect(validateHttpHost(value)).toBe(value);
    expect(selectHttpHost(value)).toBe(value);
  });

  it('recorta espacios alrededor de un destino explícito válido', () => {
    expect(selectHttpHost(' 127.0.0.1 ')).toBe('127.0.0.1');
  });

  it.each([
    '', ' ', '\t\n', '0.0.0.0', '::', '*', '192.168.*.*', 'localhost',
    'equipo.local', '127.0.0.999', '192.168.1', '010.0.0.1', '192.168.1.1:3000',
    '192.168.1.1/24', 'https://127.0.0.1', '8.8.8.8', '172.15.255.254',
    '172.32.0.1', '192.169.1.1', '169.254.1.1', '127.0.0.2', '2001:db8::1', '[::1]',
  ])('rechaza HOST explícito inválido, ambiguo o público %j', (value) => {
    expect(() => validateHttpHost(value)).toThrow(/HOST/);
  });

  it.each(['0.0.0.0', '::', '*', 'localhost', '8.8.8.8'])('no sustituye un destino inválido por un fallback %s', (value) => {
    expect(() => selectHttpHost(value)).toThrow(/HOST/);
  });
});
