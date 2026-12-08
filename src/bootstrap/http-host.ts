import { isIP } from 'node:net';

/** Valida un destino explícito; no resuelve nombres ni abre sockets. */
export function validateHttpHost(value: string): string {
  const host = value.trim();
  if (!host) {
    throw new Error('HOST explícito no puede estar vacío ni contener solo espacios.');
  }
  if (host === '::1') return host;
  if (isIP(host) !== 4) {
    throw new Error('HOST debe ser 127.0.0.1, ::1 o una IPv4 privada explícita; no se aceptan comodines ni nombres como localhost por su resolución ambigua.');
  }
  const [first, second] = host.split('.').map(Number);
  if (
    host === '127.0.0.1' ||
    first === 10 ||
    (first === 172 && second !== undefined && second >= 16 && second <= 31) ||
    (first === 192 && second === 168)
  ) {
    return host;
  }
  throw new Error('HOST debe ser loopback explícito o una IPv4 LAN privada (10/8, 172.16/12 o 192.168/16); no se permite escucha pública ni 0.0.0.0.');
}

/** Ausencia o valor vacío de entorno: selección segura, nunca escucha implícita. */
export function selectHttpHost(value: string | undefined): string {
  return value === undefined || value.trim() === '' ? '127.0.0.1' : validateHttpHost(value);
}
