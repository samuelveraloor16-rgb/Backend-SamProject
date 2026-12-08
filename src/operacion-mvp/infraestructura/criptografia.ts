import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { ErrorOperacion } from '../dominio/errores';
import { hashHexValido, tokenCanonico } from '../dominio/validacion';

export const PASO_TOTP_SEGUNDOS = 30;
export const DIGITOS_TOTP = 6;
export const VENTANA_TOTP = 1;

export function generarOpaco256(): string {
  return randomBytes(32).toString('base64url');
}

export function hash256(valor: string): string {
  return createHash('sha256').update(valor, 'utf8').digest('hex');
}

export function hmac256Hex(clave: Buffer, valor: string): string {
  return createHmac('sha256', clave).update(valor, 'utf8').digest('hex');
}

export function claveId(clave: Buffer): string {
  return createHash('sha256').update(clave).digest('hex').slice(0, 16);
}

export function compararConstante(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

export function coincideHash(candidato: string, hashEsperado: string): boolean {
  if (!hashHexValido(hashEsperado)) return false;
  return compararConstante(hash256(candidato), hashEsperado);
}

// ---------------------------------------------------------------------------
// Base32 RFC 4648 (sin relleno) para secretos TOTP.
// ---------------------------------------------------------------------------
const ALFABETO_BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Codificar(datos: Buffer): string {
  let bits = 0;
  let valor = 0;
  let salida = '';
  for (const byte of datos) {
    valor = (valor << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      salida += ALFABETO_BASE32[(valor >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) salida += ALFABETO_BASE32[(valor << (5 - bits)) & 31];
  return salida;
}

export function base32Decodificar(texto: string): Buffer {
  const limpio = texto.toUpperCase().replace(/=+$/g, '');
  if (limpio.length === 0 || /[^A-Z2-7]/.test(limpio)) throw ErrorOperacion.interno();
  let bits = 0;
  let valor = 0;
  const bytes: number[] = [];
  for (const c of limpio) {
    valor = (valor << 5) | ALFABETO_BASE32.indexOf(c);
    bits += 5;
    if (bits >= 8) {
      bytes.push((valor >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generarSecretoTotp(): Buffer {
  // 160 bits CSPRNG.
  return randomBytes(20);
}

export function pasoActual(ahoraMs: number): number {
  return Math.floor(ahoraMs / 1000 / PASO_TOTP_SEGUNDOS);
}

export function codigoTotp(secreto: Buffer, paso: number): string {
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(paso));
  const digest = createHmac('sha1', secreto).update(contador).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const binario = ((digest[offset]! & 0x7f) << 24)
    | (digest[offset + 1]! << 16)
    | (digest[offset + 2]! << 8)
    | digest[offset + 3]!;
  return String(binario % 10 ** DIGITOS_TOTP).padStart(DIGITOS_TOTP, '0');
}

/** Pasos coincidentes admisibles, de mayor a menor (ventana ±1). */
export function pasosCoincidentes(secreto: Buffer, ahoraMs: number, ventana = VENTANA_TOTP): number[] {
  const actual = pasoActual(ahoraMs);
  const pasos: number[] = [];
  for (let delta = ventana; delta >= -ventana; delta--) {
    const paso = actual + delta;
    if (paso >= 0) pasos.push(paso);
  }
  return pasos.sort((a, b) => b - a);
}

export function uriOtpauth(secreto: Buffer, identificador: string): string {
  const etiqueta = encodeURIComponent(`SamProject Operacion:${identificador}`);
  const parametros = new URLSearchParams({
    secret: base32Codificar(secreto),
    issuer: 'SamProject Operacion',
    algorithm: 'SHA1',
    digits: String(DIGITOS_TOTP),
    period: String(PASO_TOTP_SEGUNDOS),
  });
  return `otpauth://totp/${etiqueta}?${parametros.toString()}`;
}

// ---------------------------------------------------------------------------
// Sobre AEAD mvp1: AES-256-GCM, nonce 96 bits nuevo, tag 128 bits y AAD
// canónica reconstruida por el servidor.
// ---------------------------------------------------------------------------
const FORMATO_AEAD = 'mvp1';
const PREFIJO_AEAD = `${FORMATO_AEAD}.`;

export function aadCanonica(partes: readonly string[]): string {
  if (partes.length < 2) throw ErrorOperacion.interno();
  return JSON.stringify([FORMATO_AEAD, ...partes]);
}

export function cifrarAead(clave: Buffer, textoPlano: string, aad: string): string {
  if (clave.length !== 32) throw ErrorOperacion.noDisponible();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', clave, iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const ct = Buffer.concat([cipher.update(textoPlano, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    FORMATO_AEAD,
    claveId(clave),
    iv.toString('base64url'),
    tag.toString('base64url'),
    ct.toString('base64url'),
  ].join('.');
}

export function descifrarAead(clave: Buffer, sobre: string, aad: string): string {
  try {
    if (typeof sobre !== 'string' || !sobre.startsWith(PREFIJO_AEAD) || sobre.length > 4096) throw new Error('formato');
    const partes = sobre.slice(PREFIJO_AEAD.length).split('.');
    if (partes.length !== 4) throw new Error('partes');
    const [id, ivB64, tagB64, ctB64] = partes as [string, string, string, string];
    if (id !== claveId(clave)) throw new Error('clave');
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const ct = Buffer.from(ctB64, 'base64url');
    if (iv.length !== 12 || tag.length !== 16 || ct.length === 0) throw new Error('longitudes');
    if (iv.toString('base64url') !== ivB64 || tag.toString('base64url') !== tagB64 || ct.toString('base64url') !== ctB64) throw new Error('canonico');
    const decipher = createDecipheriv('aes-256-gcm', clave, iv);
    decipher.setAAD(Buffer.from(aad, 'utf8'));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
  } catch {
    throw ErrorOperacion.noDisponible();
  }
}

export function esTokenOpaco(valor: unknown): valor is string {
  return tokenCanonico(valor);
}
