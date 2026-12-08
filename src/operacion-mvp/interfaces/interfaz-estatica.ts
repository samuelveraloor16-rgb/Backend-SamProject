import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';
import { ErrorOperacion } from '../dominio/errores';
import { responderErrorOperacion } from './filtro-errores';

export interface InterfazEstatica {
  readonly directorio: string;
  readonly disponible: boolean;
  readonly motivo: string | null;
}

const MIME: Readonly<Record<string, string>> = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

function tipoMime(archivo: string): string {
  return MIME[path.extname(archivo).toLowerCase()] ?? 'application/octet-stream';
}

/** /api y /api/* pertenecen exclusivamente a la política de API. */
export function esRutaApi(req: Request): boolean {
  return req.path === '/api' || req.path.startsWith('/api/');
}

/**
 * Resuelve el dist administrativo sin impedir que la API arranque.
 * Default: Backend-SamProject/../AdminWeb-SamProject/dist.
 * Override: OPERACION_WEB_DIST absoluto. Si no hay index.html, la UI
 * responde 503 y la API continúa.
 */
export function resolverInterfazEstatica(raizBackend: string): InterfazEstatica {
  const override = process.env.OPERACION_WEB_DIST;
  if (override !== undefined) {
    if (!path.isAbsolute(override)) {
      return { directorio: '', disponible: false, motivo: 'OPERACION_WEB_DIST_NO_ABSOLUTO' };
    }
    return comprobarInterfaz(path.resolve(override));
  }
  return comprobarInterfaz(path.resolve(raizBackend, '..', 'AdminWeb-SamProject', 'dist'));
}

function comprobarInterfaz(directorio: string): InterfazEstatica {
  try {
    if (fs.statSync(path.join(directorio, 'index.html')).isFile()) {
      return { directorio, disponible: true, motivo: null };
    }
  } catch {
    // Sin index.html: UI no disponible, API intacta.
  }
  return { directorio, disponible: false, motivo: 'INDEX_HTML_NO_ENCONTRADO' };
}

function responderNoEncontrado(res: Response): void {
  if (!res.headersSent) responderErrorOperacion(res, ErrorOperacion.noEncontrado());
}

function servirIndex(res: Response, interfaz: InterfazEstatica, head: boolean): void {
  if (!interfaz.disponible) {
    responderErrorOperacion(res, new ErrorOperacion(503, 'Interfaz no disponible'));
    return;
  }
  try {
    const html = fs.readFileSync(path.join(interfaz.directorio, 'index.html'));
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Length', String(html.length));
    res.setHeader('Cache-Control', 'no-store');
    res.end(head ? undefined : html);
  } catch {
    responderErrorOperacion(res, new ErrorOperacion(503, 'Interfaz no disponible'));
  }
}

function servirArchivo(res: Response, base: string, relativo: string, head: boolean): void {
  const absoluto = path.resolve(base, relativo);
  const prefijo = base.endsWith(path.sep) ? base : base + path.sep;
  if (!absoluto.startsWith(prefijo)) {
    responderNoEncontrado(res);
    return;
  }
  fs.stat(absoluto, (error, estado) => {
    if (error || !estado.isFile()) {
      responderNoEncontrado(res);
      return;
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', tipoMime(absoluto));
    res.setHeader('Content-Length', String(estado.size));
    if (head) {
      res.end();
      return;
    }
    const flujo = fs.createReadStream(absoluto);
    flujo.on('error', () => {
      if (!res.headersSent) responderNoEncontrado(res);
      else res.destroy();
    });
    flujo.pipe(res);
  });
}

function relativoAssetSeguro(ruta: string): string | null {
  let nombre: string;
  try {
    nombre = decodeURIComponent(ruta.slice('/assets/'.length));
  } catch {
    return null;
  }
  if (!nombre || nombre.includes('/') || nombre.includes('\\') || nombre.includes('\0')) return null;
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(nombre)) return null;
  return path.join('assets', nombre);
}

/**
 * Interfaz estática y navegación SPA. Nunca devuelve HTML para /api/**.
 * No lista directorios, no permite traversal y no altera las cabeceras
 * de seguridad ya aplicadas por main.ts.
 */
export function manejarInterfaz(req: Request, res: Response, interfaz: InterfazEstatica): void {
  const ruta = req.path;
  const head = req.method === 'HEAD';

  if (ruta === '/') {
    res.statusCode = 302;
    res.setHeader('Location', '/operacion');
    res.end();
    return;
  }

  if (ruta === '/operacion' || ruta.startsWith('/operacion/')) {
    servirIndex(res, interfaz, head);
    return;
  }

  if (ruta.startsWith('/assets/')) {
    if (!interfaz.directorio) {
      responderNoEncontrado(res);
      return;
    }
    const relativo = relativoAssetSeguro(ruta);
    if (!relativo) {
      responderNoEncontrado(res);
      return;
    }
    servirArchivo(res, interfaz.directorio, relativo, head);
    return;
  }

  if (ruta === '/logo.png' || ruta === '/favicon.ico' || ruta === '/favicon.png') {
    if (!interfaz.directorio) {
      responderNoEncontrado(res);
      return;
    }
    servirArchivo(res, interfaz.directorio, ruta.slice(1), head);
    return;
  }

  responderNoEncontrado(res);
}
