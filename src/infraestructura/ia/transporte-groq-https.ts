import { request } from 'node:https';
import { ErrorTransporteB2, type FronteraHttpB2, type PeticionHttpB2, type RespuestaHttpB2 } from './adaptador-proveedor-http-b2';
import { leerRespuestaLimitadaB2 } from './limitador-lectura-http-b2';
import { EGRESO_GROQ_AUTORIZADO, GROQ_BASE_URL, type ConfigGroqPreparada } from './config-groq';
import { clasificarErrorGroq, type DiagnosticoErrorGroq } from './diagnostico-error-groq';

export const GROQ_ENDPOINT = `${GROQ_BASE_URL}/chat/completions`;
export const GROQ_MAX_BYTES = 262144;
export interface EstadoLimitesGroq {
  retryAfter?: number; requestsLimit?: number; requestsRemaining?: number;
  tokensLimit?: number; tokensRemaining?: number; requestsResetSeconds?: number; tokensResetSeconds?: number;
}
function segundos(s: string | undefined): number | undefined {
  if (!s || s.length > 40 || !/^(?:\d+(?:\.\d+)?[hms])+$/.test(s)) return undefined;
  let n = 0; for (const m of s.matchAll(/(\d+(?:\.\d+)?)([hms])/g)) n += Number(m[1]) * ({ h: 3600, m: 60, s: 1 }[m[2]!] ?? 0);
  return n > 0 && n <= 86400 ? Math.ceil(n) : undefined;
}
/** Allowlist de metadatos, no propaga headers crudos/request-id/errores remotos. */
export function limitesHeadersGroq(headers: Record<string, string | string[] | undefined>): EstadoLimitesGroq {
  const s = (k: string) => typeof headers[k] === 'string' ? headers[k] as string : undefined;
  const n = (k: string) => { const v = s(k); return v && /^\d{1,10}$/.test(v) ? Number(v) : undefined; };
  const retry = n('retry-after');
  return { retryAfter: retry && retry <= 86400 ? retry : undefined,
    requestsLimit: n('x-ratelimit-limit-requests'), requestsRemaining: n('x-ratelimit-remaining-requests'),
    tokensLimit: n('x-ratelimit-limit-tokens'), tokensRemaining: n('x-ratelimit-remaining-tokens'),
    requestsResetSeconds: segundos(s('x-ratelimit-reset-requests')), tokensResetSeconds: segundos(s('x-ratelimit-reset-tokens')) };
}
/** Headers no son permiso de reintento. Divergencia/agotamiento => cerrar operación y retener reserva DB. */
export function verificarHeadersCuentaGroq(c: ConfigGroqPreparada, estado: number, h: EstadoLimitesGroq): void {
  if (estado !== 200 || h.requestsLimit === undefined || h.tokensLimit === undefined ||
    h.requestsRemaining === undefined || h.tokensRemaining === undefined ||
    h.requestsResetSeconds === undefined || h.tokensResetSeconds === undefined ||
    h.requestsLimit < c.rateLimits.rpd || h.tokensLimit < c.rateLimits.tpm ||
    h.requestsRemaining < 1 || h.tokensRemaining < c.limites.inputPorLlamada + c.limites.outputPorLlamada) throw new ErrorTransporteB2();
}
export interface DependenciasHttpsGroq {
  /** Puerto SOLO servidor; no guardar/serializar el valor, se lee justo antes de enviar. */
  leerClave(): string;
  /** Gate servidor explícito. La fábrica suministrada sigue denegando SIEMPRE. */
  exigirAutorizacion(): void;
  observarLimites(estado: number, limites: EstadoLimitesGroq): void;
  /** Fencing monotónico síncrono, nunca callback remoto ni await. */
  verificarLease?(): void;
  observarTransporte?(): void;
  observarEnvio?(): void;
  observarErrorSanitizado?(etapa: DiagnosticoErrorGroq): void;
  /** Persistir fin HTTP completo antes de liberar concurrencia; no acredita usage. */
  confirmarRespuestaTerminal?(restriccionSegundos?: number | null): Promise<void>;
}
/** HTTP real, sin redirects, proxy de env, SDK, retries, compresión ni URLs del cliente. */
export class TransporteGroqHttps implements FronteraHttpB2 {
  readonly #deps: DependenciasHttpsGroq;
  constructor(deps: DependenciasHttpsGroq) { this.#deps = deps; }
  async enviar(p: PeticionHttpB2): Promise<RespuestaHttpB2> {
    try {
      this.#deps.exigirAutorizacion(); // Siempre ANTES de leer clave, abrir socket o consumir body.
      if (p.url !== GROQ_ENDPOINT || p.metodo !== 'POST' || p.senal.aborted || Buffer.byteLength(p.cuerpo) > GROQ_MAX_BYTES) throw new ErrorTransporteB2();
      // Cota defensiva del socket; B2/17A conservan la señal/deadline GLOBAL más corto, no se reinicia.
      const senal = AbortSignal.any([p.senal, AbortSignal.timeout(15000)]);
      const clave = this.#deps.leerClave();
      if (typeof clave !== 'string' || !/^[A-Za-z0-9_-]{20,256}$/.test(clave)) throw new ErrorTransporteB2();
      this.#deps.verificarLease?.();
      if (senal.aborted) throw new ErrorTransporteB2();
      return await new Promise<RespuestaHttpB2>((resolve, reject) => {
        const fallo = () => reject(new ErrorTransporteB2());
        // Constantes exactas: URL parser/redirect/resolución de endpoint no reciben entrada externa.
        const req = request({ hostname: 'api.groq.com', port: 443, path: '/openai/v1/chat/completions',
          method: 'POST', agent: false, rejectUnauthorized: true, maxHeaderSize: 8192,
          signal: senal, headers: { 'content-type': 'application/json', accept: 'application/json',
            'accept-encoding': 'identity', authorization: `Bearer ${clave}`, 'content-length': Buffer.byteLength(p.cuerpo) } }, response => {
          void (async () => {
            const estado = response.statusCode ?? 0;
            try {
              let politicaRechazada = false;
              const limites = limitesHeadersGroq(response.headers);
              try { this.#deps.observarLimites(estado, limites); }
              catch { politicaRechazada = true; }
              // Una respuesta completa acredita fin HTTP, no uso. Errores se leen
              // acotados y nunca se propagan; EOF parcial/timeout conserva el slot.
              if (estado !== 200) {
                let error: string;
                try { error = await leerRespuestaLimitadaB2(response, req, AbortSignal.any([senal, AbortSignal.timeout(300)]), 8192); }
                catch {
                  if (estado === 400 && this.#deps.observarErrorSanitizado && !response.headers['content-encoding'] &&
                    /^application\/json(?:\s*;|$)/i.test(response.headers['content-type'] ?? '')) {
                    try { this.#deps.observarErrorSanitizado('GROQ_ERROR_LECTURA_NO_DISPONIBLE'); } catch { /* best effort */ }
                  }
                  throw new ErrorTransporteB2();
                }
                await this.#deps.confirmarRespuestaTerminal?.(estado === 429 ? (limites.retryAfter ?? null) : undefined);
                if (estado === 400 && this.#deps.observarErrorSanitizado && !response.headers['content-encoding'] &&
                  /^application\/json(?:\s*;|$)/i.test(response.headers['content-type'] ?? '')) {
                let etapas: DiagnosticoErrorGroq[];
                try { etapas = clasificarErrorGroq(error); } catch { etapas = ['GROQ_ERROR_LECTURA_NO_DISPONIBLE']; }
                for (const etapa of etapas) { try { this.#deps.observarErrorSanitizado(etapa); } catch { /* best effort */ } }
                }
                throw new ErrorTransporteB2();
              }
              const cuerpo = await leerRespuestaLimitadaB2(response, req, senal, GROQ_MAX_BYTES);
              await this.#deps.confirmarRespuestaTerminal?.(politicaRechazada ? null : undefined);
              if (politicaRechazada || response.headers['content-encoding'] ||
                !/^application\/json(?:\s*;|$)/i.test(response.headers['content-type'] ?? '')) throw new ErrorTransporteB2();
              if (senal.aborted) throw new ErrorTransporteB2();
              resolve({ estado, cabeceras: { 'content-type': 'application/json' }, cuerpo });
            } catch { response.destroy(); req.destroy(); fallo(); }
          })();
        });
        req.on('error', fallo);
        try { this.#deps.verificarLease?.(); if (senal.aborted) throw new ErrorTransporteB2(); req.end(p.cuerpo); this.#deps.observarEnvio?.(); }
        catch { req.destroy(); fallo(); }
      });
    } catch { this.#deps.observarTransporte?.(); throw new ErrorTransporteB2(); }
  }
}
/** Ninguna configuración/clave habilita esta fábrica en la entrega actual. */
export function crearTransporteGroqPreparado(deps: Omit<DependenciasHttpsGroq, 'exigirAutorizacion'>): FronteraHttpB2 {
  return new TransporteGroqHttps({ ...deps, exigirAutorizacion: () => {
    if (!EGRESO_GROQ_AUTORIZADO) throw new ErrorTransporteB2();
  } });
}
