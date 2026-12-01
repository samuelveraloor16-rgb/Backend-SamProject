import type { EntradaProveedor17A, PuertoProveedorIA } from '../../dominio/puertos/proveedor-ia-17a.port';
import {
  VERSION_CONTRATO_B2,
  leerPropiaB2,
  parsearRespuestaB2,
  serializarEntradaB2,
} from './contrato-wire-ia-b2';

/**
 * Adaptador técnico de proveedor IA (B2): implementa `PuertoProveedorIA` sobre
 * un contrato de cable NEUTRAL propio y una frontera HTTP ABSTRACTA inyectada.
 *
 * - NO lee variables de entorno, NO usa `fetch`, NO elige proveedor comercial,
 *   NO maneja claves ni autorización y NO implementa transporte de red real.
 * - La única implementación de `FronteraHttpB2` vive en las pruebas (loopback
 *   127.0.0.1 efímero o doble en memoria). Este archivo no abre sockets.
 * - Una instancia representa UNA operación/consulta: el presupuesto privado
 *   empieza en el primer `responder()`. No es un singleton compartido.
 * - El deadline del adaptador NO es una garantía extremo a extremo de 17A: el
 *   origen del deadline global lo fija el orquestador, que sigue siendo la
 *   autoridad de máximo 3 llamadas y 15000 ms. Aquí solo se acota cada llamada.
 */

export interface PeticionHttpB2 {
  readonly metodo: 'POST';
  readonly url: string;
  readonly cabeceras: Readonly<Record<string, string>>;
  readonly cuerpo: string;
  /** Señal técnica de cancelación best-effort; nunca viaja en `EntradaProveedor17A`. */
  readonly senal: AbortSignal;
}

export interface RespuestaHttpB2 {
  readonly estado: number;
  readonly cabeceras: Readonly<Record<string, string | readonly string[] | undefined>>;
  readonly cuerpo: string;
}

/** Frontera HTTP inyectada. Sin implementación productiva en B2. */
export interface FronteraHttpB2 {
  enviar(peticion: PeticionHttpB2): Promise<RespuestaHttpB2>;
}

export interface ConfiguracionProveedorHttpB2 {
  readonly frontera: FronteraHttpB2;
  /** Origen absoluto: https, o http solo 127.0.0.1 con `permitirHttpBucleLocal`. */
  readonly urlBase: string;
  /** Ruta absoluta del endpoint neutral (debe empezar por '/'). */
  readonly ruta: string;
  /** Tope por llamada, entero 1..15000 y ≤ `presupuestoMs`. */
  readonly timeoutMs: number;
  /** Presupuesto privado por operación, entero 1..15000. */
  readonly presupuestoMs: number;
  /** Tope de bytes de respuesta; cifra explícita, sin valor de producción por defecto. */
  readonly maxBytesRespuesta: number;
  /** Reloj monotónico inyectado (misma unidad que `presupuestoMs`). */
  readonly reloj: () => number;
  /** Habilita http:// SOLO para 127.0.0.1 en pruebas. Por defecto false. */
  readonly permitirHttpBucleLocal?: boolean;
}

/** Error genérico de transporte: sin cuerpo, cabeceras, URL, causa ni contenido. */
export class ErrorTransporteB2 extends Error {
  constructor() {
    super('Proveedor no disponible');
    this.name = 'ErrorTransporteB2';
  }
}

/** Error genérico de configuración: sin valores ni detalles. */
export class ErrorConfiguracionB2 extends Error {
  constructor() {
    super('Configuración inválida');
    this.name = 'ErrorConfiguracionB2';
  }
}

/**
 * Centinela de clasificación: NO es contenido del modelo ni se renderiza.
 * 17A solo reconoce `tipo:'herramienta'|'final'`; cualquier otro `tipo` produce
 * `VALIDACION` (§18.3), que es el mapeo exigido para salida malformada. Así se
 * preserva la semántica de 17A sin modificarlo ni introducir un segundo motor
 * de validación permisivo. Nunca se usa para fallos de transporte/red.
 */
const TIPO_SALIDA_INVALIDA_B2 = 'salida_invalida_b2';

export function salidaInvalidaB2(): unknown {
  return Object.freeze({ tipo: TIPO_SALIDA_INVALIDA_B2 });
}

function enteroAcotadoB2(valor: unknown, minimo: number, maximo: number): number {
  if (typeof valor !== 'number' || !Number.isInteger(valor) || valor < minimo || valor > maximo) {
    throw new ErrorConfiguracionB2();
  }
  return valor;
}

function esRegistroB2(x: unknown): x is Record<string, unknown> {
  // Metadatos de transporte (respuesta/cabeceras) pueden venir de otro realm
  // (p. ej. core de Node bajo Jest). La estrictez de prototipo se reserva al
  // JSON del modelo, que siempre se crea con JSON.parse en este realm.
  return x !== null && typeof x === 'object' && !Array.isArray(x);
}

function cabeceraB2(cabeceras: unknown, nombre: string): string | undefined {
  if (!esRegistroB2(cabeceras)) return undefined;
  const buscada = nombre.toLowerCase();
  for (const clave of Object.keys(cabeceras)) {
    if (clave.toLowerCase() !== buscada) continue;
    let valor: unknown;
    try {
      valor = leerPropiaB2(cabeceras, clave);
    } catch {
      return undefined;
    }
    if (typeof valor === 'string') return valor;
    if (Array.isArray(valor) && typeof valor[0] === 'string') return valor[0];
    return undefined;
  }
  return undefined;
}

export class AdaptadorProveedorHttpB2 implements PuertoProveedorIA {
  readonly #frontera: FronteraHttpB2;
  readonly #url: string;
  readonly #cabeceras: Readonly<Record<string, string>>;
  readonly #timeoutMs: number;
  readonly #presupuestoMs: number;
  readonly #maxBytesRespuesta: number;
  readonly #reloj: () => number;
  #inicioPresupuesto: number | undefined;
  #ultimoReloj = Number.NEGATIVE_INFINITY;

  constructor(configuracion: ConfiguracionProveedorHttpB2) {
    if (!configuracion || typeof configuracion !== 'object') throw new ErrorConfiguracionB2();
    const { frontera, urlBase, ruta, reloj } = configuracion;
    if (!frontera || typeof frontera.enviar !== 'function') throw new ErrorConfiguracionB2();
    if (typeof urlBase !== 'string' || typeof ruta !== 'string') throw new ErrorConfiguracionB2();
    if (typeof reloj !== 'function') throw new ErrorConfiguracionB2();

    let base: URL;
    try {
      base = new URL(urlBase);
    } catch {
      throw new ErrorConfiguracionB2();
    }
    const bucleLocal = base.hostname === '127.0.0.1';
    const protocoloPermitido =
      base.protocol === 'https:' ||
      (base.protocol === 'http:' && bucleLocal && configuracion.permitirHttpBucleLocal === true);
    if (!protocoloPermitido) throw new ErrorConfiguracionB2();
    if (base.username || base.password || base.search || base.hash || base.pathname !== '/') {
      throw new ErrorConfiguracionB2();
    }
    if (!ruta.startsWith('/')) throw new ErrorConfiguracionB2();

    let url: URL;
    try {
      url = new URL(ruta, base);
    } catch {
      throw new ErrorConfiguracionB2();
    }
    if (url.origin !== base.origin || url.protocol !== base.protocol) throw new ErrorConfiguracionB2();
    if (url.username || url.password || url.search || url.hash) throw new ErrorConfiguracionB2();

    this.#timeoutMs = enteroAcotadoB2(configuracion.timeoutMs, 1, 15000);
    this.#presupuestoMs = enteroAcotadoB2(configuracion.presupuestoMs, 1, 15000);
    if (this.#timeoutMs > this.#presupuestoMs) throw new ErrorConfiguracionB2();
    this.#maxBytesRespuesta = enteroAcotadoB2(
      configuracion.maxBytesRespuesta,
      1,
      Number.MAX_SAFE_INTEGER,
    );

    this.#frontera = frontera;
    this.#url = url.toString();
    this.#reloj = reloj;
    this.#inicioPresupuesto = undefined;
    this.#cabeceras = Object.freeze({
      'content-type': 'application/json; charset=utf-8',
      accept: 'application/json',
      'x-samproject-contrato-ia': VERSION_CONTRATO_B2,
    });
  }

  /**
   * Lee el reloj monotónico inyectado y exige que sea finito y no regresivo.
   * Un reloj inválido es fallo de transporte/configuración: se rechaza genérico
   * y nunca se envía ni se publica nada. No se usa `Date.now()` ni `performance`
   * del proceso: el reloj es siempre el inyectado.
   */
  #leerRelojB2(): number {
    const ahora = this.#reloj();
    if (typeof ahora !== 'number' || !Number.isFinite(ahora) || ahora < this.#ultimoReloj) {
      throw new ErrorTransporteB2();
    }
    this.#ultimoReloj = ahora;
    return ahora;
  }

  /** Restante del presupuesto privado de la operación; puede ser ≤ 0. */
  #restanteB2(inicio: number): number {
    return this.#presupuestoMs - (this.#leerRelojB2() - inicio);
  }

  /**
   * Relee el reloj y falla cerrado si el presupuesto se agotó (≤ 0) o si no es
   * finito. Se invoca antes de enviar, tras serializar, tras `await` y tras
   * parsear/traducir, para que un bloqueo del event loop no permita aceptar una
   * respuesta fuera de plazo solo porque el temporizador no llegó a dispararse.
   */
  #exigirPlazoB2(inicio: number): number {
    const restante = this.#restanteB2(inicio);
    if (!Number.isFinite(restante) || restante <= 0) throw new ErrorTransporteB2();
    return restante;
  }

  async responder(entrada: EntradaProveedor17A): Promise<unknown> {
    if (this.#inicioPresupuesto === undefined) {
      this.#inicioPresupuesto = this.#leerRelojB2();
    }
    const inicio = this.#inicioPresupuesto;
    this.#exigirPlazoB2(inicio);

    let cuerpo: string;
    try {
      cuerpo = serializarEntradaB2(entrada);
    } catch {
      // Payload propio no serializable o fuera de allowlist: no es decisión del
      // modelo, es fallo de transporte/protocolo. Se rechaza genérico antes de
      // cualquier llamada HTTP.
      throw new ErrorTransporteB2();
    }

    // Recalcular el restante DESPUÉS de serializar: el trabajo síncrono previo
    // ya consumió presupuesto real, aunque el temporizador aún no exista.
    const limite = Math.min(this.#timeoutMs, this.#exigirPlazoB2(inicio));

    const control = new AbortController();
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    let abortado = false;
    try {
      const plazo = new Promise<never>((_resolver, rechazar) => {
        temporizador = setTimeout(() => {
          abortado = true;
          control.abort();
          rechazar(new ErrorTransporteB2());
        }, limite);
      });

      let respuesta: RespuestaHttpB2;
      try {
        respuesta = await Promise.race([
          Promise.resolve().then(() =>
            this.#frontera.enviar({
              metodo: 'POST',
              url: this.#url,
              cabeceras: this.#cabeceras,
              cuerpo,
              senal: control.signal,
            }),
          ),
          plazo,
        ]);
      } catch {
        // Red, timeout, cancelación o error de la frontera: genérico, sin causa.
        throw new ErrorTransporteB2();
      }
      if (abortado) throw new ErrorTransporteB2();
      // El temporizador puede no haber disparado si el event loop se bloqueó o
      // si la respuesta llegó de forma síncrona: el reloj es la autoridad.
      this.#exigirPlazoB2(inicio);
      const decision = this.#traducirRespuesta(respuesta);
      this.#exigirPlazoB2(inicio);
      return decision;
    } finally {
      if (temporizador !== undefined) clearTimeout(temporizador);
    }
  }

  /**
   * Separa transporte de semántica:
   * - no hay respuesta HTTP utilizable (no 2xx, content-type no JSON, exceso de
   *   bytes, forma de frontera inválida) => lanza `ErrorTransporteB2`
   *   (17A -> NO_DISPONIBLE);
   * - sí hay 2xx JSON pero el sobre neutral no es válido => centinela
   *   (17A -> VALIDACION), sin reparar ni normalizar.
   */
  #traducirRespuesta(respuesta: unknown): unknown {
    let estado: unknown;
    let cabeceras: unknown;
    let cuerpo: unknown;
    try {
      if (!esRegistroB2(respuesta)) throw new ErrorTransporteB2();
      estado = leerPropiaB2(respuesta, 'estado');
      cabeceras = leerPropiaB2(respuesta, 'cabeceras');
      cuerpo = leerPropiaB2(respuesta, 'cuerpo');
    } catch {
      throw new ErrorTransporteB2();
    }
    if (typeof estado !== 'number' || !Number.isInteger(estado) || estado < 200 || estado > 299) {
      throw new ErrorTransporteB2();
    }
    if (typeof cuerpo !== 'string') throw new ErrorTransporteB2();
    const tipo = cabeceraB2(cabeceras, 'content-type');
    if (typeof tipo !== 'string' || !/^application\/json\b/i.test(tipo.trim())) {
      throw new ErrorTransporteB2();
    }
    if (Buffer.byteLength(cuerpo, 'utf8') > this.#maxBytesRespuesta) throw new ErrorTransporteB2();
    try {
      return parsearRespuestaB2(cuerpo);
    } catch {
      return salidaInvalidaB2();
    }
  }
}
