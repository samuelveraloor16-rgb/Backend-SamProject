import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { X509Certificate } from 'node:crypto';
import { ErrorOperacion } from '../dominio/errores';
import { ORIGEN_EXACTO_MVP } from '../dominio/tipos';

export interface ConfiguracionOperacionMvp {
  readonly origenExacto: string;
  readonly host: string;
  readonly puerto: number;
  readonly baseUrl: string;
  readonly databaseUrl: string;
  readonly directorioClaves: string;
  readonly directorioTls: string;
  readonly maxBytesCuerpo: number;
  readonly ventanaLimiteMs: number;
  readonly maxFallos: number;
  readonly atrasoSegundos: readonly number[];
  readonly duracionPreauthMs: number;
  readonly duracionDesafioMs: number;
  readonly duracionSesionAbsolutaMs: number;
  readonly inactividadSesionMs: number;
}

export function raizProyectoDesde(__dirname: string): string {
  let candidato = __dirname;
  for (let i=0;i<7;i++) {
    const paquete = path.join(candidato, 'package.json');
    if (fs.existsSync(paquete) && (JSON.parse(fs.readFileSync(paquete,'utf8')) as {name?:string}).name === 'backend-samproject') return candidato;
    candidato=path.dirname(candidato);
  }
  throw new Error('RAIZ_BACKEND_NO_ENCONTRADA');
}

function leerCredencialesBase(raiz: string): { user: string; password: string; host: string; port: number; database: string } {
  const ruta = path.join(raiz, '.expo-go-sandbox-b679e217/private/app-credentials.json');
  try {
    const c = JSON.parse(fs.readFileSync(ruta, 'utf8')) as Record<string, unknown>;
    if (typeof c.user !== 'string' || typeof c.password !== 'string' || typeof c.host !== 'string'
      || typeof c.port !== 'number' || typeof c.database !== 'string') throw new Error('forma');
    return { user: c.user, password: c.password, host: c.host, port: c.port, database: c.database };
  } catch {
    throw new Error('No se pudieron leer las credenciales locales del sandbox para OPERACION');
  }
}

export function cargarConfiguracionOperacion(raiz = raizProyectoDesde(__dirname)): ConfiguracionOperacionMvp {
  const origenExacto = process.env.OPERACION_ORIGEN ?? ORIGEN_EXACTO_MVP;
  if (origenExacto !== ORIGEN_EXACTO_MVP) throw new Error('OPERACION_ORIGEN no es el origen exacto aprobado');
  const host = '127.0.0.1';
  const puerto = Number(process.env.OPERACION_PORT ?? 8443);
  if (!Number.isSafeInteger(puerto) || puerto < 1 || puerto > 65535) throw new Error('OPERACION_PORT inválido');

  let databaseUrl = process.env.OPERACION_DATABASE_URL;
  if (!databaseUrl) {
    const c = leerCredencialesBase(raiz);
    databaseUrl = `postgresql://${encodeURIComponent(c.user)}:${encodeURIComponent(c.password)}@${c.host}:${c.port}/${c.database}`;
  }
  const destino = new URL(databaseUrl);
  if (destino.hostname !== '127.0.0.1' || destino.port !== '55432' || destino.pathname !== '/samproject_expo') throw new Error('DESTINO_OPERACION_NO_AUTORIZADO');

  return {
    origenExacto,
    host,
    puerto,
    baseUrl: origenExacto,
    databaseUrl,
    directorioClaves: path.join(os.homedir(), '.samproject-operacion-mvp', 'claves'),
    directorioTls: path.join(raiz, '.expo-go-sandbox-b679e217/private/caddy/v2.11.9/data'),
    maxBytesCuerpo: 8192,
    ventanaLimiteMs: 15 * 60 * 1000,
    maxFallos: 5,
    atrasoSegundos: [1, 2, 4, 8, 16, 30],
    duracionPreauthMs: 5 * 60 * 1000,
    duracionDesafioMs: 5 * 60 * 1000,
    duracionSesionAbsolutaMs: 60 * 60 * 1000,
    inactividadSesionMs: 15 * 60 * 1000,
  };
}

export function leerTlsOperacion(dir: string): { key: Buffer; cert: Buffer; ca: Buffer } {
  try {
    const tls = {
      key: fs.readFileSync(path.join(dir, 'certificates/local/localhost/localhost.key')),
      cert: fs.readFileSync(path.join(dir, 'certificates/local/localhost/localhost.crt')),
      ca: fs.readFileSync(path.join(dir, 'pki/authorities/local/root.crt')),
    };
    const certificado=new X509Certificate(tls.cert);
    if(!certificado.checkHost('localhost') || Date.now()<Date.parse(certificado.validFrom) || Date.now()>=Date.parse(certificado.validTo)) throw ErrorOperacion.noDisponible();
    return tls;
  } catch {
    throw ErrorOperacion.noDisponible();
  }
}
