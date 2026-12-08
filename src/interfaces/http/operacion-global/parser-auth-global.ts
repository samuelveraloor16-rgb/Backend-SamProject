import type { Request } from 'express';
import { isIP } from 'node:net';
import { escalarUnicode } from '../../../dominio/operacion-global/entradas-auth-global';
import { ErrorSeguridadGlobal } from '../../../aplicacion/operacion-global/error-seguridad-global';

const mal = (): never => { throw new ErrorSeguridadGlobal(400); };
/** Lexer acotado para objeto plano string->string. JSON.parse solo decodifica
 * tokens de string aislados; duplicados se detectan tras decodificar la clave.
 * No regex de JSON, recursión, objetos anidados ni reflexión de errores/input. */
export function parsearAuthGlobal(bytes: Uint8Array, claves: readonly string[]): Record<string, string> {
  if (bytes.length > 8192 || bytes.length === 0 || bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) mal();
  let texto: string;
  try { texto = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return mal(); }
  let i = 0;
  const espacio = () => { while (i < texto.length && [' ', '\n', '\r', '\t'].includes(texto[i]!)) i++; };
  const string = () => {
    if (texto[i] !== '"') return mal();
    const inicio = i++;
    while (i < texto.length) {
      const c = texto[i++];
      if (c === '\\') { if (i >= texto.length) return mal(); i++; }
      else if (c === '"') {
        try { const valor: unknown = JSON.parse(texto.slice(inicio, i)); return escalarUnicode(valor) ? valor : mal(); }
        catch { return mal(); }
      }
    }
    return mal();
  };
  espacio(); if (texto[i++] !== '{') mal(); espacio();
  const pares = new Map<string, string>();
  if (texto[i] !== '}') {
    for (;;) {
      const clave = string(); espacio();
      if (!claves.includes(clave) || pares.has(clave) || texto[i++] !== ':') mal();
      espacio(); const valor = string(); pares.set(clave, valor); espacio();
      if (texto[i] !== ',') break;
      i++; espacio();
    }
  }
  if (texto[i++] !== '}') mal(); espacio();
  if (i !== texto.length || pares.size !== claves.length) mal();
  return Object.fromEntries(pares);
}

/** Comprobación adicional de rawHeaders; no reemplaza los límites on-wire
 * Node/proxy (adaptador de conexión siempre obligatorio). */
export function verifierEnteteAuthGlobal(req: Pick<Request, 'rawHeaders' | 'originalUrl' | 'method' | 'headers'>): void {
  const raw = req.rawHeaders;
  if (!Array.isArray(raw) || raw.length % 2 || raw.length > 128 || Buffer.byteLength(req.originalUrl) > 2048) mal();
  let total = Buffer.byteLength(`${req.method} ${req.originalUrl} HTTP/1.1\r\n`, 'utf8') + 2;
  const vus = new Set<string>();
  for (let i = 0; i < raw.length; i += 2) {
    const nombre = raw[i]!; const valor = raw[i + 1]!;
    total += Buffer.byteLength(`${nombre}: ${valor}\r\n`, 'utf8');
    const normal = nombre.toLowerCase();
    // Ningún duplicado ambiguo, aunque Node descarte una ocurrencia.
    if (vus.has(normal)) mal(); vus.add(normal);
    if (normal === 'cookie' && (Buffer.byteLength(valor, 'utf8') > 4096 || /[^\x20-\x7e]/.test(valor))) mal();
    if (normal === 'origin' && Buffer.byteLength(valor, 'utf8') > 256) mal();
  }
  if (total > 16384 || req.headers['transfer-encoding'] !== undefined && req.headers['content-length'] !== undefined) mal();
  const cl = req.headers['content-length'];
  if (cl !== undefined && (typeof cl !== 'string' || !/^(0|[1-9][0-9]*)$/.test(cl) || !Number.isSafeInteger(Number(cl)) || Number(cl) > 8192)) mal();
  if (req.headers['content-encoding'] !== undefined) mal();
}
export function contentTypeAuthGlobal(v: unknown): boolean {
  return typeof v === 'string' && /^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(v);
}
/** Únicamente para IP del peer/proxy ya verificado, nunca lee forwarding. */
export function normalizarIpAuthGlobal(ip: string): string {
  if (typeof ip !== 'string' || ip.includes('%') || !isIP(ip)) throw new ErrorSeguridadGlobal(503);
  if (isIP(ip) === 4) return ip;
  const canonica = new URL(`http://[${ip}]/`).hostname.slice(1, -1);
  const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(canonica);
  if (!mapped) return canonica;
  const alto = parseInt(mapped[1]!, 16); const bajo = parseInt(mapped[2]!, 16);
  return [alto >>> 8, alto & 255, bajo >>> 8, bajo & 255].join('.');
}
