import type { ClientRequest, IncomingMessage } from 'node:http';
import { ErrorConfiguracionB2, ErrorTransporteB2 } from './adaptador-proveedor-http-b2';

/**
 * Lector cooperante interno, no transporte productivo. Cada invocación posee
 * sus buffers; solo entrega texto tras EOF completo. El cap no acota los buffers
 * de Node/TCP ni la asignación del chunk que Node ya entregó al callback.
 * El llamador debe componer explícitamente el MISMO máximo con el adaptador.
 */
export function leerRespuestaLimitadaB2(
  respuesta: IncomingMessage,
  solicitud: ClientRequest,
  senal: AbortSignal,
  maxBytes: number,
): Promise<string> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new ErrorConfiguracionB2();
  }
  return new Promise<string>((resolver, rechazar) => {
    const trozos: Buffer[] = [];
    let bytes = 0;
    let cerrado = false;

    const limpiar = () => {
      respuesta.removeListener('data', recibir);
      respuesta.removeListener('end', finalizar);
      respuesta.removeListener('aborted', fallar);
      respuesta.removeListener('close', cerrar);
      respuesta.removeListener('error', fallar);
      solicitud.removeListener('error', fallar);
      senal.removeEventListener('abort', fallar);
    };
    // Absorber errores ya encolados de destrucción sin retener contenido ni
    // closures de la lectura. El sink se elimina al cerrarse cada recurso.
    const protegerDestruccion = (recurso: IncomingMessage | ClientRequest) => {
      if (recurso.closed) return;
      const ignorar = () => undefined;
      recurso.on('error', ignorar);
      recurso.once('close', () => recurso.removeListener('error', ignorar));
      if (!recurso.destroyed) recurso.destroy();
    };
    function fallar() {
      if (cerrado) return;
      cerrado = true;
      limpiar();
      trozos.length = 0;
      bytes = 0;
      protegerDestruccion(respuesta);
      protegerDestruccion(solicitud);
      rechazar(new ErrorTransporteB2());
    }
    function recibir(trozo: unknown) {
      if (cerrado) return;
      // No confiar en Content-Length ni decodificar por chunk. Comparar antes
      // de copiar/retener, usando resta para evitar overflow del acumulador.
      if (!Buffer.isBuffer(trozo) || trozo.byteLength > maxBytes - bytes) {
        fallar();
        return;
      }
      try {
        const copia = Buffer.from(trozo);
        bytes += trozo.byteLength;
        trozos.push(copia);
      } catch {
        fallar();
      }
    }
    function finalizar() {
      if (cerrado) return;
      if (!respuesta.complete) {
        fallar();
        return;
      }
      cerrado = true;
      limpiar();
      try {
        const texto = Buffer.concat(trozos, bytes).toString('utf8');
        trozos.length = 0;
        bytes = 0;
        resolver(texto);
      } catch {
        trozos.length = 0;
        bytes = 0;
        protegerDestruccion(respuesta);
        protegerDestruccion(solicitud);
        rechazar(new ErrorTransporteB2());
      }
    }
    function cerrar() {
      if (!cerrado) fallar();
    }
    respuesta.on('error', fallar);
    solicitud.on('error', fallar);
    respuesta.on('aborted', fallar);
    respuesta.on('close', cerrar);
    respuesta.on('end', finalizar);
    respuesta.on('data', recibir);
    senal.addEventListener('abort', fallar, { once: true });
    if (senal.aborted || respuesta.destroyed || solicitud.destroyed) fallar();
  });
}
