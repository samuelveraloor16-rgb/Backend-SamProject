import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { raw, type Request, type Response, type NextFunction } from 'express';
import { SeguridadOperacionGlobal, type ContextoSolicitudGlobal, type CredencialSesionGlobal, type DependenciasSeguridadGlobal } from '../../../aplicacion/operacion-global/seguridad-operacion-global';
import { ConsultasGlobales, type DependenciasConsultasGlobal } from '../../../aplicacion/operacion-global/consultas-operacion-global';
import { ErrorSeguridadGlobal } from '../../../aplicacion/operacion-global/error-seguridad-global';
import { AutorizacionPrivadaConsultasGlobal } from '../../../infraestructura/operacion-global/autorizacion-consultas-global';
import { COOKIE_SESION_GLOBAL, CookieHttpGlobal } from './cookie-http-global';
import { responderErrorGlobal } from './errores-http-global';
import { csrfGlobalValido } from '../../../dominio/operacion-global/entradas-auth-global';
import { contentTypeAuthGlobal, normalizarIpAuthGlobal, parsearAuthGlobal, verifierEnteteAuthGlobal } from './parser-auth-global';
import type { CategoriaRechazoGlobal } from '../../../dominio/puertos/auditoria-operacion-global.repository';

export const FRONTERA_HTTP_GLOBAL = Symbol('FRONTERA_HTTP_GLOBAL_PREPARADA');
export const BASE_HTTP_GLOBAL = '/api/v1/operacion';
export interface DependenciasHttpGlobal {
  readonly seguridad: DependenciasSeguridadGlobal;
  readonly consultas: Omit<DependenciasConsultasGlobal, 'autorizacion'>;
  readonly transporte: {
    readonly maxBodyBytes: number;
    /** Obligatorio: implementación futura de conexión/TLS/proxy/IP aprobados.
     * No deducir TLS/origen externo/IP desde Host o X-Forwarded-* arbitrarios.
     * Debe acreditar autoridad HTTPS de conexión directa o proxy aprobado,
     * con peer confiable y forwarding saneado. No implementación default.
     */
    verificarConexion(req: Request): Promise<{ tlsVerificado: boolean; origenHttpsVerificado: string; origenRedConfiable: string }>;
    /** Falta adaptador real: cobertura ACK vigente ANTES de parser/proxy/core;
     * cuotas/plazas conocidas temporales, incertidumbre gate cerrado sin retry.
     * Idempotente solo durante esta petición (no tabla por requestId ilimitada).
     * Debe cubrir también errores físicos anteriores a Express en Node/proxy. */
    coberturaPreCore?: {
      verificar(req: Request): Promise<void>;
      rechazar(categoria: CategoriaRechazoGlobal): void;
    };
  };
}

export class FronteraHttpGlobal {
  readonly seguridad: SeguridadOperacionGlobal;
  readonly cookies: CookieHttpGlobal;
  readonly #contextos = new WeakMap<Request, ContextoSolicitudGlobal>();
  readonly #cubiertos = new WeakSet<Request>();
  readonly #d: DependenciasHttpGlobal;
  readonly #host: string;
  constructor(d: DependenciasHttpGlobal) {
    try {
      this.seguridad = new SeguridadOperacionGlobal(d.seguridad);
      if (d.seguridad.politica.origenExactoHttps !== 'https://localhost:8443') throw new ErrorSeguridadGlobal(503);
      if (!d.consultas || !d.consultas.consultas || typeof d.consultas.consultas.enInstantanea !== 'function'
        || !d.consultas.cursor || !d.consultas.minimizacion || typeof d.transporte.verificarConexion !== 'function'
        || !Number.isSafeInteger(d.transporte.maxBodyBytes) || d.transporte.maxBodyBytes < 128 || d.transporte.maxBodyBytes > 65536) throw new Error();
      for (const [puerto, metodos] of [[d.consultas.cursor, ['verificarDisponibilidad', 'abrir', 'sellar']],
        [d.consultas.minimizacion, ['verificarDisponibilidad', 'referencia', 'idDesdeReferencia', 'emailMascarado']]] as const) {
        if (metodos.some(m => typeof (puerto as unknown as Record<string, unknown>)[m] !== 'function')) throw new Error();
      }
      this.#host = new URL(d.seguridad.politica.origenExactoHttps).host;
      this.#d = d;
      this.cookies = new CookieHttpGlobal(d.seguridad.politica.maxLongitudEntrada);
    } catch { throw new ErrorSeguridadGlobal(503); }
  }
  get maxEntrada() { return this.#d.seguridad.politica.maxLongitudEntrada; }
  contexto(req: Request) {
    const c = this.#contextos.get(req);
    if (!c) throw new ErrorSeguridadGlobal(503); // Sin middleware privado no funciona.
    return c;
  }
  credencial(req: Request): CredencialSesionGlobal {
    return { clase: 'SESION_OPACA_OPERACION', identificador: this.cookies.leer(req, COOKIE_SESION_GLOBAL) ?? '' };
  }
  csrf(req: Request) {
    const v = req.headers['x-csrf-token'];
    let veces = 0;
    for (let i = 0; i < req.rawHeaders.length; i += 2) if (req.rawHeaders[i]?.toLowerCase() === 'x-csrf-token') veces++;
    if (veces !== 1 || !csrfGlobalValido(v)) throw new ErrorSeguridadGlobal(403);
    return v;
  }
  /** Solo fetch de navegador: no navegación/iframe/prefetch ni clientes sin
   * Metadata. Origin ausente NO es evidencia: TLS/autoridad + Metadata sí son
   * precondiciones, nunca identidad operadora. No sintetiza el header Origin. */
  private verificarNavegador(req: Request) {
    const nombres = ['host', 'origin', 'sec-fetch-site', 'sec-fetch-mode', 'sec-fetch-dest', 'sec-fetch-user'];
    for (const nombre of nombres) {
      if (req.headers[nombre] !== undefined && typeof req.headers[nombre] !== 'string') throw new ErrorSeguridadGlobal(403);
      let cuenta = 0;
      for (let i = 0; i < req.rawHeaders.length; i += 2) if (req.rawHeaders[i]?.toLowerCase() === nombre) cuenta++;
      if (cuenta > 1) throw new ErrorSeguridadGlobal(403); // Node puede descartar Host duplicado.
    }
    if (req.headers.origin !== undefined && req.headers.origin !== this.#d.seguridad.politica.origenExactoHttps) throw new ErrorSeguridadGlobal(403);
    if (req.method === 'POST' && req.headers.origin === undefined) throw new ErrorSeguridadGlobal(403);
    if (req.headers['sec-fetch-site'] !== 'same-origin'
      || !['cors', 'same-origin'].includes(req.headers['sec-fetch-mode'] as string)
      || req.headers['sec-fetch-dest'] !== 'empty' || req.headers['sec-fetch-user'] !== undefined) throw new ErrorSeguridadGlobal(403);
  }
  resumen(req: Request) {
    return new ConsultasGlobales({ ...this.#d.consultas,
      autorizacion: new AutorizacionPrivadaConsultasGlobal(this.seguridad, this.contexto(req), this.credencial(req)) }).obtenerResumen({});
  }
  /** Rechazos exclusivos de transporte también requieren diario durable. No inputs. */
  async rechazar(req: Request, error: ErrorSeguridadGlobal, categoria?: CategoriaRechazoGlobal): Promise<never> {
    const cobertura = this.#d.transporte.coberturaPreCore;
    if (!cobertura || !this.#cubiertos.has(req)) throw new ErrorSeguridadGlobal(503);
    cobertura.rechazar(categoria ?? (error.codigo === 400 ? 'ENTRADA' : error.codigo === 429 ? 'CUOTA' : error.codigo === 503 ? 'DEPENDENCIA_NO_VERIFICABLE' : 'CONTEXTO_CSRF'));
    throw error;
  }
  /** Solo montaje privado explícito, ANTES de cualquier parser / app.init.
   * No se invoca desde AppModule/main, no listen ni CORS habilitado aquí.
   */
  instalar(app: INestApplication) {
    if (!this.#d.transporte.coberturaPreCore || this.#d.transporte.maxBodyBytes !== 8192) throw new ErrorSeguridadGlobal(503);
    const parser = raw({ limit: 8192, type: () => true, inflate: false });
    app.use(BASE_HTTP_GLOBAL, (req: Request, res: Response, next: NextFunction) => {
      res.setHeader('Cache-Control', 'no-store');
      res.vary('Origin, Sec-Fetch-Site, Sec-Fetch-Mode, Sec-Fetch-Dest, Sec-Fetch-User, Cookie');
      void (async () => {
        let primeraCausa: CategoriaRechazoGlobal = 'TRANSPORTE_ORIGEN';
        try {
          await this.#d.transporte.coberturaPreCore!.verificar(req);
          this.#cubiertos.add(req);
          verifierEnteteAuthGlobal(req);
          const conexion = await this.#d.transporte.verificarConexion(req);
          if (conexion.tlsVerificado !== true || conexion.origenHttpsVerificado !== this.#d.seguridad.politica.origenExactoHttps
            || req.headers.host !== this.#host) throw new ErrorSeguridadGlobal(403);
          // Express deriva HEAD de GET: no permitir que cree preauth o lea negocio.
          if (req.method !== 'GET' && req.method !== 'POST') throw new ErrorSeguridadGlobal(403);
          this.verificarNavegador(req);
          primeraCausa = 'ENTRADA';
          const c: ContextoSolicitudGlobal = { requestId: randomUUID(), tlsVerificado: true,
            origen: typeof req.headers.origin === 'string' ? req.headers.origin : null,
            fetchSite: typeof req.headers['sec-fetch-site'] === 'string' ? req.headers['sec-fetch-site'] : null,
            origenRedConfiable: normalizarIpAuthGlobal(conexion.origenRedConfiable),
            ...(req.method === 'GET' && req.headers.origin === undefined ? { origenGetVerificado: conexion.origenHttpsVerificado } : {}) };
          if (typeof c.origenRedConfiable !== 'string' || !c.origenRedConfiable.length || c.origenRedConfiable.length > 256) throw new ErrorSeguridadGlobal(503);
          this.#contextos.set(req, Object.freeze(c));
          if (req.url.includes('?')) throw new ErrorSeguridadGlobal(400);
          const bodyPermitido = req.method === 'POST' && ['/auth/iniciar', '/auth/verificar-mfa'].includes(req.path);
          const tieneBody = req.headers['transfer-encoding'] !== undefined || (req.headers['content-length'] !== undefined && req.headers['content-length'] !== '0');
          if (!bodyPermitido) {
            if (tieneBody) throw new ErrorSeguridadGlobal(400);
            next(); return;
          }
          if (!contentTypeAuthGlobal(req.headers['content-type'])) throw new ErrorSeguridadGlobal(400);
          parser(req, res, error => {
            if (!error) {
              try { req.body = parsearAuthGlobal(req.body as Buffer, req.path === '/auth/iniciar' ? ['identificador', 'contrasena'] : ['desafioId', 'respuestaMfa']); next(); return; }
              catch { /* Error sanitizado y sin reflejar cuerpo. */ }
            }
            void this.rechazar(req, new ErrorSeguridadGlobal(400)).catch(e => responderErrorGlobal(res, e));
          });
        } catch (error) {
          if (error instanceof ErrorSeguridadGlobal && error.codigo !== 503) {
            try { await this.rechazar(req, error, primeraCausa); } catch (e) { responderErrorGlobal(res, e); }
          } else responderErrorGlobal(res, new ErrorSeguridadGlobal(503));
        }
      })();
    });
  }
}
