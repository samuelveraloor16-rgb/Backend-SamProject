import { createCipheriv, createDecipheriv, createSecretKey, hkdfSync, randomBytes, type KeyObject } from 'node:crypto';
import { TextDecoder } from 'node:util';
import { ErrorSeguridadGlobal } from '../../aplicacion/operacion-global/error-seguridad-global';
import { DEFINICION_STOCK_GLOBAL } from '../../dominio/operacion-global/consultas-globales';
import type { AnilloClavesConsultasGlobal } from '../../dominio/puertos/claves-consultas-global.port';
import type { CursorConsultasGlobal, EstadoCursorGlobal, MinimizacionConsultasGlobal } from '../../dominio/puertos/consultas-operacion-global.port';

type Categoria = 'USUARIO' | 'ESPACIO' | 'PROYECTO' | 'TAREA';
type Proposito = 'cursor' | Categoria | 'disponibilidad';
const ORDEN = 'creadoEn:asc,id:asc';
const VERSION = 1;
const MASCARA = '***@***';
const KID = /^[A-Za-z0-9_-]{1,32}$/;
const B64 = /^[A-Za-z0-9_-]+$/;
const PROPOSITOS: readonly Proposito[] = ['cursor', 'USUARIO', 'ESPACIO', 'PROYECTO', 'TAREA', 'disponibilidad'];

function texto(v: unknown, maximo: number): v is string {
  return typeof v === 'string' && v.length > 0 && Buffer.byteLength(v, 'utf8') <= maximo
    // eslint-disable-next-line no-control-regex -- validación deliberada de texto sin controles
    && !/[\u0000-\u001f\u007f\ud800-\udfff]/u.test(v);
}
function categoria(v: unknown): v is Categoria { return v === 'USUARIO' || v === 'ESPACIO' || v === 'PROYECTO' || v === 'TAREA'; }
function instante(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= 8640000000000000;
}
function milisegundos(v: unknown): number {
  if (!(v instanceof Date) || !instante(v.getTime())) throw new ErrorSeguridadGlobal(503);
  return v.getTime();
}
function base64Canonico(v: string, longitud?: number): Buffer | null {
  if (!B64.test(v)) return null;
  const b = Buffer.from(v, 'base64url');
  return b.toString('base64url') === v && (longitud === undefined || b.length === longitud) ? b : null;
}

/** Adaptador interno SIN provider/HTTP ni claves por defecto. AES-256-GCM de
 * Node, nonce aleatorio96bits/tag128bits; algoritmo fijo, no negociado. Raíz
 * exclusivamente de consultas globales => HKDF-SHA256 por versión/kid/propósito.
 * El keyring se copia a KeyObjects privados; serializar la instancia no lo expone.
 * No existe custodia/provisionamiento real: sin material inyectado no construye.
 */
export class ProteccionConsultasGlobal implements CursorConsultasGlobal, MinimizacionConsultasGlobal {
  readonly #activa: string;
  readonly #claves = new Map<string, ReadonlyMap<Proposito, KeyObject>>();

  constructor(anillo: AnilloClavesConsultasGlobal) {
    try {
      if (!anillo || !KID.test(anillo.activa) || !Array.isArray(anillo.claves)
        || anillo.claves.length < 1 || anillo.claves.length > 8) throw new Error();
      this.#activa = anillo.activa;
      for (const entrada of anillo.claves) {
        if (!entrada || typeof entrada.id !== 'string' || !KID.test(entrada.id) || this.#claves.has(entrada.id)
          || !(entrada.material instanceof Uint8Array) || entrada.material.byteLength !== 32) throw new Error();
        const raiz = Buffer.from(entrada.material);
        const derivadas = new Map<Proposito, KeyObject>();
        try {
          for (const p of PROPOSITOS) {
            const derivada = Buffer.from(hkdfSync('sha256', raiz, 'samproject/operacion/consultas/v1', `${entrada.id}/${p}`, 32));
            try { derivadas.set(p, createSecretKey(derivada)); } finally { derivada.fill(0); }
          }
        } finally { raiz.fill(0); }
        this.#claves.set(entrada.id, derivadas);
      }
      if (!this.#claves.has(this.#activa)) throw new Error();
    } catch { throw new ErrorSeguridadGlobal(503); }
  }

  async verificarDisponibilidad(): Promise<void> {
    // Sin caché. Comprueba RNG/AEAD antes de entrar al snapshot de datos. Un fallo
    // posterior también cancela entrega, sin prometer atomicidad del hardware.
    const prueba = this.sellarTexto('disponibilidad', 'gq1', 'comprobacion');
    if (this.abrirTexto('disponibilidad', 'gq1', prueba, 4096) !== 'comprobacion') throw new ErrorSeguridadGlobal(503);
  }

  async sellar(estado: EstadoCursorGlobal): Promise<string> {
    try {
      const valores = [VERSION, DEFINICION_STOCK_GLOBAL, ORDEN,
        estado.vinculo.operadorReferencia, estado.vinculo.sesionReferencia, estado.capacidad, estado.ruta,
        estado.filtros.referencia, estado.filtros.esPersonal, estado.limite,
        milisegundos(estado.corte), milisegundos(estado.emitidoEn), milisegundos(estado.posicion.creadoEn), estado.posicion.id];
      // Validación ANTES de serializar. Payload fijo/allowlist; no spreads.
      if (!this.estadoValido(valores)) throw new Error();
      return this.sellarTexto('cursor', 'gq1', JSON.stringify(valores));
    } catch { throw new ErrorSeguridadGlobal(503); }
  }

  async abrir(cursor: string): Promise<EstadoCursorGlobal | null> {
    const plano = this.abrirTexto('cursor', 'gq1', cursor, 4096);
    if (plano === null) return null;
    try {
      // Texto descifrado y acotado <=3000bytes ANTES de JSON.parse. Tupla de
      // escalares exacta y serialización canónica rechazan duplicados/extras.
      const v: unknown = JSON.parse(plano);
      if (!this.estadoValido(v) || JSON.stringify(v) !== plano) return null;
      const a = v as [number, string, string, string, string, EstadoCursorGlobal['capacidad'], EstadoCursorGlobal['ruta'], string | null, boolean | null, number, number, number, number, string];
      return { vinculo: { operadorReferencia: a[3], sesionReferencia: a[4] }, capacidad: a[5], ruta: a[6],
        filtros: { referencia: a[7], esPersonal: a[8] }, limite: a[9], corte: new Date(a[10]), emitidoEn: new Date(a[11]),
        posicion: { creadoEn: new Date(a[12]), id: a[13] } };
    } catch { return null; }
  }

  async referencia(tipo: Categoria, id: string): Promise<string> {
    if (!categoria(tipo) || !texto(id, 128)) throw new ErrorSeguridadGlobal(503);
    // Aleatorizada, NO determinista: el contrato no exige estabilidad. Recupera
    // exactamente el ID indexable sin tabla, barrido o ID público supuesto.
    return this.sellarTexto(tipo, 'gr1', JSON.stringify([VERSION, tipo, id]));
  }

  /** Namespace separado: un cursor v2 nunca se interpreta como v1. */
  sellarVersionDos(estado: Record<string, unknown>): string {
    return this.sellarTexto('cursor', 'gq2', JSON.stringify(estado));
  }
  abrirVersionDos(cursor: string): Record<string, unknown> | null {
    const plano = this.abrirTexto('cursor', 'gq2', cursor, 4096);
    if (plano === null) return null;
    try {
      const v: unknown = JSON.parse(plano);
      return v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null;
    } catch { return null; }
  }

  async idDesdeReferencia(tipo: Categoria, referencia: string): Promise<string | null> {
    if (!categoria(tipo)) return null;
    const plano = this.abrirTexto(tipo, 'gr1', referencia, 1024);
    if (plano === null) return null;
    try {
      const v: unknown = JSON.parse(plano);
      if (!Array.isArray(v) || v.length !== 3 || v[0] !== VERSION || v[1] !== tipo || !texto(v[2], 128)
        || JSON.stringify(v) !== plano) return null;
      return v[2];
    } catch { return null; }
  }

  async emailMascarado(email: string): Promise<string> {
    // Redacción TOTAL conservadora: ni usuario, ni dominio, ni longitud, sin
    // normalización de email como identidad. Política exacta G1 sigue pendiente
    // de aprobación/integración; no se presume anonimización o unicidad.
    if (!texto(email, 320) || email.toLowerCase() === MASCARA.toLowerCase()) throw new ErrorSeguridadGlobal(503);
    return MASCARA;
  }

  private estadoValido(v: unknown): v is unknown[] {
    if (!Array.isArray(v) || v.length !== 14 || v[0] !== VERSION || v[1] !== DEFINICION_STOCK_GLOBAL || v[2] !== ORDEN
      || !texto(v[3], 128) || !texto(v[4], 128) || !texto(v[13], 128)
      || !(v[7] === null || texto(v[7], 1024)) || !(v[8] === null || typeof v[8] === 'boolean')
      || typeof v[9] !== 'number' || !Number.isInteger(v[9]) || v[9] < 1 || v[9] > 100
      || !instante(v[10]) || !instante(v[11]) || !instante(v[12]) || v[12] > v[10] || v[10] > v[11]) return false;
    return (v[5] === 'plataforma:usuarios:leer-mascarado' && v[6] === '/api/v1/operacion/usuarios' && v[8] === null)
      || (v[5] === 'plataforma:espacios:leer-estructura' && v[6] === '/api/v1/operacion/espacios')
      || (v[5] === 'plataforma:proyectos:leer-estructura' && v[6] === '/api/v1/operacion/proyectos' && v[8] === null);
  }

  private aad(p: Proposito, prefijo: string, kid: string): Buffer {
    return Buffer.from(`samproject/operacion/consultas/${prefijo}/${kid}/${p}`, 'ascii');
  }
  private sellarTexto(p: Proposito, prefijo: string, plano: string): string {
    try {
      if (Buffer.byteLength(plano, 'utf8') > 3000) throw new Error();
      const nonce = randomBytes(12);
      if (!Buffer.isBuffer(nonce) || nonce.length !== 12) throw new Error();
      const key = this.#claves.get(this.#activa)?.get(p);
      if (!key) throw new Error();
      const cipher = createCipheriv('aes-256-gcm', key, nonce, { authTagLength: 16 });
      cipher.setAAD(this.aad(p, prefijo, this.#activa));
      const cifrado = Buffer.concat([cipher.update(plano, 'utf8'), cipher.final()]);
      return [prefijo, this.#activa, nonce.toString('base64url'), cifrado.toString('base64url'), cipher.getAuthTag().toString('base64url')].join('.');
    } catch { throw new ErrorSeguridadGlobal(503); }
  }
  private abrirTexto(p: Proposito, prefijo: string, token: string, maximo: number): string | null {
    // No JSON/crypto/key lookup sobre entrada desmesurada; no algoritmo del cliente.
    if (typeof token !== 'string' || token.length > maximo || token.length < 48) return null;
    const partes = token.split('.');
    if (partes.length !== 5 || partes[0] !== prefijo || !KID.test(partes[1]!)) return null;
    const kid = partes[1]!;
    const key = this.#claves.get(kid)?.get(p);
    if (!key) return null; // kid es metadata pública acotada, no ruta/key lookup externo
    const nonce = base64Canonico(partes[2]!, 12);
    const cifrado = base64Canonico(partes[3]!);
    const tag = base64Canonico(partes[4]!, 16);
    if (!nonce || !cifrado || cifrado.length > 3000 || !tag) return null;
    try {
      const decipher = createDecipheriv('aes-256-gcm', key, nonce, { authTagLength: 16 });
      decipher.setAAD(this.aad(p, prefijo, kid));
      decipher.setAuthTag(tag);
      // Nunca interpretar ni liberar update() antes de autenticar con final().
      const plano = Buffer.concat([decipher.update(cifrado), decipher.final()]);
      return new TextDecoder('utf-8', { fatal: true }).decode(plano);
    } catch { return null; } // OpenSSL verifica tag; ninguna comparación de firma JS
  }
}
