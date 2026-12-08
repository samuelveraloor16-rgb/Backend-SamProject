import type { Request } from 'express';
import { ErrorOperacion } from '../dominio/errores';
import { ORIGEN_EXACTO_MVP } from '../dominio/tipos';

/** Listener TLS directo en loopback: no se confía en ningún encabezado proxy. */
export function exigirTransporteOperacion(req: Request): void {
  const h = req.headers;
  const encrypted = (req.socket as typeof req.socket & { encrypted?: boolean }).encrypted;
  if (!encrypted || h.host !== 'localhost:8443') throw ErrorOperacion.prohibido();
  for (const header of ['host', 'origin', 'sec-fetch-site', 'sec-fetch-mode', 'sec-fetch-dest']) {
    let veces = 0;
    for (let i = 0; i < req.rawHeaders.length; i += 2) if (req.rawHeaders[i]?.toLowerCase() === header) veces++;
    if (veces > 1) throw ErrorOperacion.prohibido();
  }
  if (h['sec-fetch-site'] !== 'same-origin' || !['cors', 'same-origin'].includes(String(h['sec-fetch-mode'])) || h['sec-fetch-dest'] !== 'empty') throw ErrorOperacion.prohibido();
  if (h.origin !== undefined && h.origin !== ORIGEN_EXACTO_MVP) throw ErrorOperacion.prohibido();
  if (req.method !== 'GET' && h.origin !== ORIGEN_EXACTO_MVP) throw ErrorOperacion.prohibido();
  if (h.authorization !== undefined) throw ErrorOperacion.noAutenticado();
}

/**
 * Interfaz estática y navegación del mismo origen.
 * No reutiliza la política de API: una navegación normal envía
 * Sec-Fetch-Mode: navigate y Sec-Fetch-Dest: document, y los assets
 * llegan con no-cors/script/style/image. Sólo se exige TLS directo,
 * Host exacto, GET/HEAD y ausencia de Authorization.
 */
export function exigirTransporteInterfaz(req: Request): void {
  const h = req.headers;
  const encrypted = (req.socket as typeof req.socket & { encrypted?: boolean }).encrypted;
  if (!encrypted || h.host !== 'localhost:8443') throw ErrorOperacion.prohibido();
  for (const header of ['host', 'authorization']) {
    let veces = 0;
    for (let i = 0; i < req.rawHeaders.length; i += 2) if (req.rawHeaders[i]?.toLowerCase() === header) veces++;
    if (veces > 1) throw ErrorOperacion.prohibido();
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') throw ErrorOperacion.metodoNoPermitido();
  if (h.authorization !== undefined) throw ErrorOperacion.prohibido();
}
