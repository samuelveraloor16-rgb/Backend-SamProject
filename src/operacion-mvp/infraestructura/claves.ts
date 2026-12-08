import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { claveId } from './criptografia';
import { ErrorOperacion } from '../dominio/errores';

export interface ClavesOperacionMvp {
  readonly totp: Buffer;
  readonly csrf: Buffer;
  readonly pseudonimo: Buffer;
  readonly keyIdTotp: string;
  readonly keyIdCsrf: string;
}

const ARCHIVOS: ReadonlyArray<[keyof Pick<ClavesOperacionMvp, 'totp' | 'csrf' | 'pseudonimo'>, string]> = [
  ['totp', 'totp.key'],
  ['csrf', 'csrf.key'],
  ['pseudonimo', 'pseudonimo.key'],
];

function cargarOGenerarClave(directorio: string, nombre: string, crear: boolean): Buffer {
  const ruta = path.join(directorio, nombre);
  if (fs.existsSync(ruta)) {
    const contenido = fs.readFileSync(ruta, 'utf8').trim();
    if (!/^[0-9a-f]{64}$/.test(contenido)) throw ErrorOperacion.noDisponible();
    const clave = Buffer.from(contenido, 'hex');
    if (clave.length !== 32) throw ErrorOperacion.noDisponible();
    return clave;
  }
  if (!crear) throw ErrorOperacion.noDisponible();
  const clave = randomBytes(32);
  const fd = fs.openSync(ruta, 'wx', 0o600);
  try {
    fs.writeSync(fd, clave.toString('hex') + '\n');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  return clave;
}

export function cargarClavesOperacion(directorio: string, crear = false): ClavesOperacionMvp {
  if (!fs.existsSync(directorio)) {
    if (!crear) throw ErrorOperacion.noDisponible();
    fs.mkdirSync(directorio, { recursive: true, mode: 0o700 });
  }
  const presentes = ARCHIVOS.filter(([,nombre]) => fs.existsSync(path.join(directorio,nombre))).length;
  if (presentes !== 0 && presentes !== ARCHIVOS.length) throw ErrorOperacion.noDisponible();
  const claves: Partial<Record<'totp' | 'csrf' | 'pseudonimo', Buffer>> = {};
  for (const [clave, archivo] of ARCHIVOS) claves[clave] = cargarOGenerarClave(directorio, archivo, crear);
  const totp = claves.totp!;
  const csrf = claves.csrf!;
  const pseudonimo = claves.pseudonimo!;
  if (totp.equals(csrf) || totp.equals(pseudonimo) || csrf.equals(pseudonimo)) {
    throw ErrorOperacion.noDisponible();
  }
  return { totp, csrf, pseudonimo, keyIdTotp: claveId(totp), keyIdCsrf: claveId(csrf) };
}
