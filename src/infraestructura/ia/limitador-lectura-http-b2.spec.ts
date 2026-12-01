import { EventEmitter } from 'node:events';
import type { ClientRequest, IncomingMessage } from 'node:http';
import { leerRespuestaLimitadaB2 } from './limitador-lectura-http-b2';
import {
  AdaptadorProveedorHttpB2,
  ErrorConfiguracionB2,
  ErrorTransporteB2,
  type FronteraHttpB2,
} from './adaptador-proveedor-http-b2';
import { schemas17A } from '../../aplicacion/asistente/schemas-17a';

/** Recursos sintéticos: los headers falsos NO pasan por el parser HTTP Node. */
class RecursoFalso extends EventEmitter {
  complete = false;
  closed = false;
  destroyed = false;
  headers: Record<string, string> = {};
  destroy = jest.fn(() => {
    this.destroyed = true;
    this.closed = true;
    this.emit('close');
    return this;
  });
}

function lectura(maxBytes: number, control = new AbortController()) {
  const res = new RecursoFalso();
  const req = new RecursoFalso();
  const promesa = leerRespuestaLimitadaB2(
    res as unknown as IncomingMessage,
    req as unknown as ClientRequest,
    control.signal,
    maxBytes,
  );
  const fin = () => {
    res.complete = true;
    res.emit('end');
  };
  return { res, req, control, promesa, fin };
}

function sinListeners(recurso: RecursoFalso) {
  expect(recurso.eventNames()).toEqual([]);
}

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('B2 lectura limitada nueva: retención cooperante', () => {
  test.each([0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
    'rechaza cap inválido %s sin suscribir recursos',
    (maxBytes) => {
      const res = new RecursoFalso();
      const req = new RecursoFalso();
      expect(() => leerRespuestaLimitadaB2(
        res as unknown as IncomingMessage,
        req as unknown as ClientRequest,
        new AbortController().signal,
        maxBytes,
      )).toThrow(ErrorConfiguracionB2);
      sinListeners(res);
      sinListeners(req);
    },
  );

  test('máximo exacto UTF8 dividido dentro de carácter, nada antes de EOF', async () => {
    const original = Buffer.from('á🙂');
    const l = lectura(original.byteLength);
    const publicado = jest.fn();
    void l.promesa.then(publicado);
    for (const byte of original) l.res.emit('data', Buffer.from([byte]));
    await Promise.resolve();
    expect(publicado).not.toHaveBeenCalled();
    l.fin();
    await expect(l.promesa).resolves.toBe('á🙂');
    expect(l.res.destroy).not.toHaveBeenCalled();
    expect(l.req.destroy).not.toHaveBeenCalled();
    sinListeners(l.res);
    sinListeners(l.req);
  });

  test('cuerpo vacío completo es válido para lector; semántica pertenece al adaptador', async () => {
    const l = lectura(1);
    l.fin();
    await expect(l.promesa).resolves.toBe('');
  });

  test.each(['primero', 'acumulado'])('exceso %s: falla antes de copiar chunk y sin end', async (caso) => {
    const l = lectura(3);
    const fallo = expect(l.promesa).rejects.toThrow(ErrorTransporteB2);
    if (caso === 'acumulado') l.res.emit('data', Buffer.from('abc'));
    const exceso = Buffer.from(caso === 'primero' ? 'abcd' : 'd');
    const copiar = jest.spyOn(Buffer, 'from');
    const concatenar = jest.spyOn(Buffer, 'concat');
    l.res.emit('data', exceso);
    await fallo;
    expect(copiar).not.toHaveBeenCalled();
    expect(concatenar).not.toHaveBeenCalled();
    expect(l.res.complete).toBe(false);
    expect(l.res.destroy).toHaveBeenCalledTimes(1);
    expect(l.req.destroy).toHaveBeenCalledTimes(1);
    // Eventos tardíos no restauran buffers ni publican contenido descartado.
    l.res.emit('data', exceso);
    l.fin();
    l.control.abort();
    expect(concatenar).not.toHaveBeenCalled();
    expect(l.res.destroy).toHaveBeenCalledTimes(1);
    expect(l.req.destroy).toHaveBeenCalledTimes(1);
    sinListeners(l.res);
    sinListeners(l.req);
  });

  test.each([undefined, '1', '999999'])('Content-Length=%s no decide el límite', async (header) => {
    const l = lectura(2);
    if (header !== undefined) l.res.headers['content-length'] = header;
    const fallo = expect(l.promesa).rejects.toThrow(ErrorTransporteB2);
    l.res.emit('data', Buffer.from('á'));
    l.res.emit('data', Buffer.from('x'));
    await fallo;
  });

  test('multibyte excede aunque cantidad de caracteres quepa', async () => {
    const l = lectura(1);
    const fallo = expect(l.promesa).rejects.toThrow(ErrorTransporteB2);
    l.res.emit('data', Buffer.from('á'));
    await fallo;
  });

  test.each(['aborted', 'close', 'error', 'errorSolicitud', 'endIncompleto', 'cancelacion'])(
    '%s descarta sin concat, sin causas ni contenido',
    async (evento) => {
      const l = lectura(100);
      l.res.emit('data', Buffer.from('fixture_privado'));
      const concat = jest.spyOn(Buffer, 'concat');
      const resultado = l.promesa.catch((error: unknown) => error);
      if (evento === 'cancelacion') l.control.abort();
      else if (evento === 'errorSolicitud') l.req.emit('error', new Error('fixture_privado'));
      else if (evento === 'endIncompleto') l.res.emit('end');
      else l.res.emit(evento, new Error('fixture_privado'));
      const error = await resultado;
      expect(error).toBeInstanceOf(ErrorTransporteB2);
      expect((error as Error).message).toBe('Proveedor no disponible');
      expect(error).not.toHaveProperty('cause');
      expect(JSON.stringify(error)).not.toContain('fixture_privado');
      expect(concat).not.toHaveBeenCalled();
      expect(l.res.destroy).toHaveBeenCalledTimes(1);
      expect(l.req.destroy).toHaveBeenCalledTimes(1);
      sinListeners(l.res);
      sinListeners(l.req);
    },
  );

  test('señal preabortada cierra inmediatamente y limpia listener de señal', async () => {
    const control = new AbortController();
    control.abort();
    const quitar = jest.spyOn(control.signal, 'removeEventListener');
    const l = lectura(3, control);
    await expect(l.promesa).rejects.toThrow(ErrorTransporteB2);
    expect(quitar).toHaveBeenCalledWith('abort', expect.any(Function));
    sinListeners(l.res);
    sinListeners(l.req);
  });

  test('chunk no Buffer falla cerrado, no se interpreta como string', async () => {
    const l = lectura(10);
    const fallo = expect(l.promesa).rejects.toThrow(ErrorTransporteB2);
    l.res.emit('data', 'fixture');
    await fallo;
  });

  test.each(['respuesta', 'solicitud'])('recurso %s ya destruido: rechazo, sin segunda destrucción', async (tipo) => {
    const res = new RecursoFalso();
    const req = new RecursoFalso();
    const previo = tipo === 'respuesta' ? res : req;
    previo.destroyed = true;
    previo.closed = true;
    const promesa = leerRespuestaLimitadaB2(
      res as unknown as IncomingMessage,
      req as unknown as ClientRequest,
      new AbortController().signal,
      2,
    );
    await expect(promesa).rejects.toThrow(ErrorTransporteB2);
    expect(previo.destroy).not.toHaveBeenCalled();
    sinListeners(res);
    sinListeners(req);
  });

  test('copia solo chunks admitidos y no comparte memoria mutable con emisor', async () => {
    const l = lectura(2);
    const chunk = Buffer.from('ab');
    l.res.emit('data', chunk);
    chunk.fill(120);
    l.fin();
    await expect(l.promesa).resolves.toBe('ab');
    l.control.abort();
    l.res.emit('data', chunk);
    expect(l.res.destroy).not.toHaveBeenCalled();
    expect(l.req.destroy).not.toHaveBeenCalled();
  });

  test('fallo al copiar descarta lo retenido y no escapa error original', async () => {
    const l = lectura(2);
    const chunk = Buffer.from('a');
    l.res.emit('data', chunk);
    jest.spyOn(Buffer, 'from').mockImplementationOnce(() => { throw new Error('fixture_privado'); });
    const fallo = expect(l.promesa).rejects.toThrow('Proveedor no disponible');
    l.res.emit('data', chunk);
    await fallo;
    sinListeners(l.res);
    sinListeners(l.req);
  });

  test('invocaciones aisladas, sin poder recuperar contenido fallido en otra lectura', async () => {
    const a = lectura(1);
    const b = lectura(1);
    const fallo = expect(a.promesa).rejects.toThrow(ErrorTransporteB2);
    a.res.emit('data', Buffer.from('xx'));
    b.res.emit('data', Buffer.from('b'));
    b.fin();
    await fallo;
    await expect(b.promesa).resolves.toBe('b');
  });

  test('errores encolados al destruir se absorben hasta close y luego se limpian', async () => {
    const l = lectura(1);
    for (const recurso of [l.res, l.req]) {
      recurso.destroy.mockImplementation(() => {
        recurso.destroyed = true;
        queueMicrotask(() => {
          recurso.emit('error', new Error('fixture_privado'));
          recurso.closed = true;
          recurso.emit('close');
        });
        return recurso;
      });
    }
    const fallo = expect(l.promesa).rejects.toThrow(ErrorTransporteB2);
    l.res.emit('data', Buffer.from('xx'));
    await fallo;
    sinListeners(l.res);
    sinListeners(l.req);
  });
});

/** Composición privada sintética: una cifra explícita, ningún default ni env. */
function componer(maxBytesRespuesta: number, estado: number, completar: boolean) {
  const recursos: ReturnType<typeof lectura>[] = [];
  const enviar = jest.fn<ReturnType<FronteraHttpB2['enviar']>, Parameters<FronteraHttpB2['enviar']>>().mockImplementation(async (peticion) => {
    // Usar la señal ORIGINAL del adaptador, no un canal paralelo.
    const res = new RecursoFalso();
    const req = new RecursoFalso();
    const cuerpo = leerRespuestaLimitadaB2(
      res as unknown as IncomingMessage,
      req as unknown as ClientRequest,
      peticion.senal,
      maxBytesRespuesta,
    );
    const fin = () => { res.complete = true; res.emit('end'); };
    recursos.push({ res, req, promesa: cuerpo, fin, control: new AbortController() });
    queueMicrotask(() => {
      res.emit('data', Buffer.from('{}'));
      if (completar) fin();
    });
    return { estado, cabeceras: { 'content-type': 'application/json' }, cuerpo: await cuerpo };
  });
  const adaptador = new AdaptadorProveedorHttpB2({
    frontera: { enviar },
    urlBase: 'https://fixture.invalid', ruta: '/decision',
    timeoutMs: 10, presupuestoMs: 20, reloj: () => 0,
    maxBytesRespuesta,
  });
  const primeraLectura = () => {
    const primera = recursos[0];
    if (!primera) throw new Error('fixture sin lectura');
    return primera;
  };
  return { adaptador, enviar, recursos, primeraLectura };
}

describe('B2 lectura limitada nueva: composición privada con adaptador original', () => {
  const entrada = { pregunta: 'fixture', herramientas: schemas17A, resultados: [] };
  test.each([429, 500, 503])('HTTP %s mantiene error genérico y una llamada sin retry', async (estado) => {
    const c = componer(2, estado, true);
    await expect(c.adaptador.responder(entrada)).rejects.toThrow(ErrorTransporteB2);
    expect(c.enviar).toHaveBeenCalledTimes(1);
    sinListeners(c.primeraLectura().res);
    sinListeners(c.primeraLectura().req);
  });

  test('misma policy: límite2 permite cuerpo completo; límite1 corta antes de EOF', async () => {
    const exacta = componer(2, 200, true);
    await expect(exacta.adaptador.responder(entrada)).resolves.toEqual({ tipo: 'salida_invalida_b2' });
    const exceso = componer(1, 200, false);
    await expect(exceso.adaptador.responder(entrada)).rejects.toThrow(ErrorTransporteB2);
    expect(exceso.primeraLectura().res.complete).toBe(false);
    expect(exceso.primeraLectura().res.destroy).toHaveBeenCalledTimes(1);
    expect(exceso.enviar).toHaveBeenCalledTimes(1);
  });

  test('timeout original cancela lector sin EOF, no logs ni resultado parcial', async () => {
    jest.useFakeTimers();
    const logs = ['log', 'error', 'warn', 'info', 'debug'].map((nombre) =>
      jest.spyOn(console, nombre as 'log').mockImplementation(() => undefined));
    const c = componer(2, 200, false);
    const resultado = c.adaptador.responder(entrada);
    const fallo = expect(resultado).rejects.toThrow(ErrorTransporteB2);
    await jest.advanceTimersByTimeAsync(11);
    await fallo;
    const r = c.primeraLectura();
    expect(r.res.complete).toBe(false);
    expect(r.res.destroy).toHaveBeenCalledTimes(1);
    expect(r.req.destroy).toHaveBeenCalledTimes(1);
    r.res.emit('data', Buffer.from('fixture_tardio'));
    r.fin();
    expect(c.enviar).toHaveBeenCalledTimes(1);
    sinListeners(r.res);
    sinListeners(r.req);
    for (const log of logs) expect(log).not.toHaveBeenCalled();
  });
});
