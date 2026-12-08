import { createCipheriv, createDecipheriv, createHmac, createSecretKey, hkdfSync, randomBytes, timingSafeEqual, type KeyObject } from 'node:crypto';
import { ErrorSeguridadGlobal } from '../../aplicacion/operacion-global/error-seguridad-global';
import type { RegistroFactorTotp, ResumenSeguro, SecretoServidorCifrado } from '../../dominio/operacion-global/registros-internos';
import type { DominioAeadGlobal, PermisoSelladoGlobal, PrimitivasOperacionGlobal, PropositoResumenGlobal, ReservaDurableAeadGlobal, VerificadorTotpGlobal, VinculoCsrfGlobal } from '../../dominio/puertos/seguridad-operacion-global.port';
import { tokenGlobalCanonico } from '../../dominio/operacion-global/entradas-auth-global';

export interface AnilloSeguridadGlobal {
  readonly activa: { readonly referencia: string; readonly version: string };
  readonly claves: readonly { readonly referencia: string; readonly version: string; readonly material: Uint8Array }[];
}
const ID = /^[A-Za-z0-9_-]{1,32}$/;
const PROPOSITOS = ['PREAUTH', 'DESAFIO', 'SESION', 'CSRF', 'IDENTIFICADOR', 'ORIGEN_RED', 'LECTURAS', 'BOOTSTRAP'] as const;
type Uso = PropositoResumenGlobal | 'sobre-totp' | `csrf-${VinculoCsrfGlobal['clase']}`;
function exigir(v: unknown): asserts v { if (!v) throw new ErrorSeguridadGlobal(503); }
function texto(v: unknown): asserts v is string { exigir(typeof v === 'string' && v.length > 0 && Buffer.byteLength(v) <= 16384); }
function b64(v: string, n?: number): Buffer {
  exigir(typeof v === 'string' && v.length <= 24000 && /^[A-Za-z0-9_-]+$/.test(v));
  const b = Buffer.from(v, 'base64url'); exigir(b.toString('base64url') === v && (n === undefined || n === b.length)); return b;
}

/** Raiz dedicada a SEGURIDAD (no la raiz de consultas). Versiones explicitas;
 * AES-256-GCM/nonce96/tag128, HMAC-SHA256 y HKDF por uso/version. Sin defaults,
 * env, disco, providers, secretos enumerables ni seleccion de algoritmo cliente. */
export class CriptografiaSeguridadGlobal implements PrimitivasOperacionGlobal {
  readonly #activa: string;
  readonly #claves = new Map<string, ReadonlyMap<Uso, KeyObject>>();
  readonly #reservas = new WeakMap<PermisoSelladoGlobal, { id: string; dominio: DominioAeadGlobal; restantes: number }>();
  readonly #usos: ReservaDurableAeadGlobal | undefined;
  constructor(anillo: AnilloSeguridadGlobal, usos?: ReservaDurableAeadGlobal) {
    this.#usos = usos; // Ausencia permite abrir, jamás sellar. Sin default RAM.
    try {
      exigir(anillo && ID.test(anillo.activa.referencia) && ID.test(anillo.activa.version)
        && Array.isArray(anillo.claves) && anillo.claves.length > 0 && anillo.claves.length <= 8);
      this.#activa = `${anillo.activa.referencia}:${anillo.activa.version}`;
      for (const c of anillo.claves) {
        exigir(ID.test(c.referencia) && ID.test(c.version) && c.material instanceof Uint8Array && c.material.length === 32);
        const id = `${c.referencia}:${c.version}`; exigir(!this.#claves.has(id));
        const raiz = Buffer.from(c.material); const usos = new Map<Uso, KeyObject>();
        try {
          for (const uso of [...PROPOSITOS, 'sobre-totp'] as const) {
            const bytes = Buffer.from(hkdfSync('sha256', raiz, 'samproject/operacion/seguridad/sg1', `${id}/${uso}`, 32));
            try { usos.set(uso, createSecretKey(bytes)); } finally { bytes.fill(0); }
          }
          for (const clase of ['PREAUTH', 'DESAFIO_MFA', 'SESION'] as const) {
            const bytes = Buffer.from(hkdfSync('sha256', raiz, 'samproject/operacion/seguridad/sg2', JSON.stringify(['csrf', c.referencia, c.version, clase]), 32));
            try { usos.set(`csrf-${clase}`, createSecretKey(bytes)); } finally { bytes.fill(0); }
          }
        } finally { raiz.fill(0); }
        this.#claves.set(id, usos);
      }
      exigir(this.#claves.has(this.#activa));
    } catch { throw new ErrorSeguridadGlobal(503); }
  }
  async generarOpaco256() { return randomBytes(32).toString('base64url'); }
  private clave(id: string, uso: Uso) { const key = this.#claves.get(id)?.get(uso); exigir(key); return key; }
  async resumir(valor: string, proposito: PropositoResumenGlobal): Promise<ResumenSeguro> {
    texto(valor); exigir(PROPOSITOS.includes(proposito));
    return this.resumenConClave(valor, proposito, this.#activa);
  }
  private resumenConClave(valor: string, proposito: PropositoResumenGlobal, id: string): ResumenSeguro {
    return { esquemaVersion: `sg1:${id}:${proposito}`,
      resumen: createHmac('sha256', this.clave(id, proposito)).update(valor, 'utf8').digest('base64url') };
  }
  async resumenesConocidos(valor: string, proposito: PropositoResumenGlobal) {
    texto(valor); exigir(PROPOSITOS.includes(proposito));
    return [...this.#claves.keys()].map(id => this.resumenConClave(valor, proposito, id));
  }
  async reservarSellados(dominio: DominioAeadGlobal, cantidad: number): Promise<PermisoSelladoGlobal> {
    exigir(['PREAUTH', 'DESAFIO_MFA', 'SESION', 'sobre-totp'].includes(dominio)
      && Number.isSafeInteger(cantidad) && cantidad > 0 && cantidad <= 65536 && this.#usos);
    const [claveReferencia, claveVersion] = this.#activa.split(':') as [string, string];
    const permiso = Object.freeze({ clase: 'RESERVA_AEAD_CONFIRMADA' as const });
    try { await this.#usos.reservarConfirmada({ claveReferencia, claveVersion, dominio }, cantidad, permiso); }
    catch { throw new ErrorSeguridadGlobal(503); }
    // El ACK autoriza retener la reserva, NO cifrar entre T1 y T2. El protocolo
    // puede habilitar su consumo solo tras revalidar gate/epoch bajo lock de T2.
    // consumir() vuelve a exigir permisoVigente para CADA invocación.
    this.#reservas.set(permiso, { id: this.#activa, dominio, restantes: cantidad });
    return permiso;
  }
  private consumir(permiso: PermisoSelladoGlobal | undefined, dominio: DominioAeadGlobal): string {
    const r = permiso && this.#reservas.get(permiso);
    exigir(r && r.id === this.#activa && r.dominio === dominio && r.restantes > 0 && this.#usos?.permisoVigente(permiso!));
    r.restantes--; // Quemado incluso si RNG/cifrado falla; no restituir en catch.
    return r.id;
  }
  async coincide(valor: string, r: ResumenSeguro, proposito: PropositoResumenGlobal) {
    try {
      texto(valor); exigir(PROPOSITOS.includes(proposito));
      const partes = r.esquemaVersion.split(':');
      if (partes.length !== 4 || partes[0] !== 'sg1' || partes[3] !== proposito || !ID.test(partes[1]!) || !ID.test(partes[2]!)) return false;
      const esperada = b64(r.resumen, 32);
      const actual = createHmac('sha256', this.clave(`${partes[1]}:${partes[2]}`, proposito)).update(valor, 'utf8').digest();
      try { return timingSafeEqual(actual, esperada); } finally { actual.fill(0); esperada.fill(0); }
    } catch { throw new ErrorSeguridadGlobal(503); }
  }
  private sellar(plano: Uint8Array, uso: Uso, aad: string, dominio: DominioAeadGlobal, permiso: PermisoSelladoGlobal | undefined): SecretoServidorCifrado {
    try {
      this.consumir(permiso, dominio);
      exigir(plano.length > 0 && plano.length <= 16384); const nonce = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', this.clave(this.#activa, uso), nonce, { authTagLength: 16 });
      cipher.setAAD(Buffer.from(aad, 'utf8'));
      const cifrado = Buffer.concat([cipher.update(plano), cipher.final()]);
      const [claveReferencia, claveVersion] = this.#activa.split(':') as [string, string];
      return { sobreCifrado: [nonce, cifrado, cipher.getAuthTag()].map(b => b.toString('base64url')).join('.'),
        formatoVersion: dominio === 'sobre-totp' ? 'sg1-a256gcm' : 'sg2-a256gcm-csrf', claveReferencia, claveVersion };
    } catch { throw new ErrorSeguridadGlobal(503); }
  }
  private abrir(s: SecretoServidorCifrado, uso: Uso, aad: string, formato: string): Buffer {
    try {
      exigir(s && s.formatoVersion === formato && ID.test(s.claveReferencia) && ID.test(s.claveVersion));
      exigir(typeof s.sobreCifrado === 'string' && s.sobreCifrado.length <= 24000);
      const p = s.sobreCifrado.split('.'); exigir(p.length === 3);
      const id = `${s.claveReferencia}:${s.claveVersion}`;
      const decipher = createDecipheriv('aes-256-gcm', this.clave(id, uso), b64(p[0]!, 12), { authTagLength: 16 });
      decipher.setAAD(Buffer.from(aad, 'utf8')); decipher.setAuthTag(b64(p[2]!, 16));
      const parcial = decipher.update(b64(p[1]!));
      try { return Buffer.concat([parcial, decipher.final()]); } finally { parcial.fill(0); }
    } catch { throw new ErrorSeguridadGlobal(503); }
  }
  private aadCsrf(v: VinculoCsrfGlobal, referencia: string, version: string) {
    exigir(v && ['PREAUTH', 'DESAFIO_MFA', 'SESION'].includes(v.clase) && ID_OPERADOR.test(v.referenciaInterna)
      && Number.isSafeInteger(v.versionEstado) && v.versionEstado > 0
      && Number.isSafeInteger(v.creadoMs) && v.creadoMs >= 0 && Number.isSafeInteger(v.expiraMs) && v.expiraMs > v.creadoMs);
    return JSON.stringify(['sg2-a256gcm-csrf', 'samproject-operacion', referencia, version, v.clase, v.referenciaInterna, v.versionEstado, v.creadoMs, v.expiraMs]);
  }
  async protegerSincronizador(valor: string, v: VinculoCsrfGlobal, permiso: PermisoSelladoGlobal) {
    exigir(tokenGlobalCanonico(valor)); const b = Buffer.from(valor, 'utf8');
    const [referencia, version] = this.#activa.split(':') as [string, string];
    try { return this.sellar(b, `csrf-${v.clase}`, this.aadCsrf(v, referencia, version), v.clase, permiso); } finally { b.fill(0); }
  }
  async recuperarSincronizador(s: SecretoServidorCifrado, v: VinculoCsrfGlobal) {
    exigir(s);
    const b = this.abrir(s, `csrf-${v?.clase}`, this.aadCsrf(v, s.claveReferencia, s.claveVersion), 'sg2-a256gcm-csrf');
    try { const token = new TextDecoder('utf-8', { fatal: true }).decode(b); exigir(tokenGlobalCanonico(token)); return token; }
    catch { throw new ErrorSeguridadGlobal(503); } finally { b.fill(0); }
  }
  protegerFactor(semilla: Uint8Array, operador: string, version: number, permiso?: PermisoSelladoGlobal) {
    exigir(ID_OPERADOR.test(operador) && Number.isSafeInteger(version) && version > 0 && semilla.length === 20);
    return this.sellar(semilla, 'sobre-totp', `sg1/${this.#activa}/sobre-totp/${operador}/${version}`, 'sobre-totp', permiso);
  }
  /** Solo verificador/provisioning interno; nunca DTO ni herramienta IA. */
  abrirFactor(factor: RegistroFactorTotp): Buffer {
    exigir(factor.secreto && ID_OPERADOR.test(factor.operadorReferencia) && Number.isSafeInteger(factor.version) && factor.version > 0);
    return this.abrir(factor.secreto, 'sobre-totp', `sg1/${factor.secreto.claveReferencia}:${factor.secreto.claveVersion}/sobre-totp/${factor.operadorReferencia}/${factor.version}`, 'sg1-a256gcm');
  }
}
const ID_OPERADOR = /^[A-Za-z0-9_-]{1,128}$/;
export type AlgoritmoTotpGlobal = 'sha1' | 'sha256' | 'sha512';
/** Funcion RFC4226 para vectores RFC6238 (8d) y TOTP G0 (6d). No default. */
export function codigoHotpGlobal(semilla: Uint8Array, paso: number, algoritmo: AlgoritmoTotpGlobal, digitos: 6 | 8): string {
  exigir(['sha1', 'sha256', 'sha512'].includes(algoritmo) && (digitos === 6 || digitos === 8)
    && Number.isSafeInteger(paso) && paso >= 0 && semilla.length >= 20 && semilla.length <= 64);
  const contador = Buffer.alloc(8); contador.writeBigUInt64BE(BigInt(paso));
  const h = createHmac(algoritmo, semilla).update(contador).digest();
  try { const offset = h[h.length - 1]! & 15; return String((h.readUInt32BE(offset) & 0x7fffffff) % 10 ** digitos).padStart(digitos, '0'); }
  finally { h.fill(0); contador.fill(0); }
}
export class TotpSeguridadGlobal implements VerificadorTotpGlobal {
  readonly #algoritmo: AlgoritmoTotpGlobal;
  constructor(private readonly crypto: CriptografiaSeguridadGlobal, perfil: { algoritmo: AlgoritmoTotpGlobal; t0: 0 }) {
    exigir(perfil && perfil.t0 === 0 && perfil.algoritmo === 'sha1'); this.#algoritmo = perfil.algoritmo;
  }
  async pasosCoincidentes(d: Parameters<VerificadorTotpGlobal['pasosCoincidentes']>[0]): Promise<readonly number[]> {
    exigir(d.digitos === 6 && d.pasoSegundos === 30 && d.ventanaPasos === 1 && d.ahora instanceof Date
      && Number.isFinite(d.ahora.getTime()) && d.ahora.getTime() >= 0);
    if (typeof d.codigo !== 'string' || !/^\d{6}$/.test(d.codigo) || d.factor.revocadoEn || !d.factor.confirmadoEn) return [];
    const semilla = this.crypto.abrirFactor(d.factor); const recibida = Buffer.from(d.codigo, 'ascii');
    try {
      exigir(semilla.length === 20); // Perfil LAB160 bits; vectores HOTP siguen genéricos.
      const paso = Math.floor(d.ahora.getTime() / 30000); const coincidencias: number[] = [];
      for (const p of [paso - 1, paso, paso + 1].filter(p => p >= 0)) {
        const esperado = Buffer.from(codigoHotpGlobal(semilla, p, this.#algoritmo, 6), 'ascii');
        try { if (timingSafeEqual(recibida, esperado)) coincidencias.push(p); } finally { esperado.fill(0); }
      }
      return coincidencias; // Consumo/replay SOLO CAS persistente existente, no memoria.
    } finally { semilla.fill(0); recibida.fill(0); }
  }
}
