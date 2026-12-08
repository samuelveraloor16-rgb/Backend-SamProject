import * as https from 'node:https';
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { TransporteGroqHttps, crearTransporteGroqPreparado, GROQ_ENDPOINT, limitesHeadersGroq, verificarHeadersCuentaGroq } from './transporte-groq-https';
import { GROQ_BASE_URL, GROQ_MODEL, type ConfigGroqPreparada } from './config-groq';
import type { PeticionHttpB2 } from './adaptador-proveedor-http-b2';
jest.mock('node:https', () => ({ request: jest.fn() }));

describe('HTTPS real implementado; red de pruebas SOLO HTTP127.0.0.1 efímera', () => {
  let server: http.Server; let port: number; let responder: (res: http.ServerResponse) => void;
  let spy: jest.SpyInstance; let recibidas: number;
  beforeAll(async () => {
    server = http.createServer((req, res) => { recibidas++; req.resume(); req.on('end', () => responder(res)); });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve)); port = (server.address() as AddressInfo).port;
    // Node HTTPS sustituido por conector HTTP de loopback en este test. NUNCA DNS/TLS api.groq.com.
    spy = (https.request as jest.Mock).mockImplementation(((opts: https.RequestOptions, cb: (res: http.IncomingMessage) => void) => {
      expect(opts.hostname).toBe('api.groq.com'); expect(opts.path).toBe('/openai/v1/chat/completions'); expect(opts.rejectUnauthorized).toBe(true);
      return http.request({ ...opts, hostname: '127.0.0.1', port, protocol: 'http:', agent: false }, cb);
    }) as typeof https.request);
  });
  afterAll(async () => { spy?.mockReset(); await new Promise<void>(resolve => server.close(() => resolve())); });
  beforeEach(() => { recibidas = 0; spy.mockClear(); responder = res => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"ok":true}'); }; });
  const peticion = (c = new AbortController()): PeticionHttpB2 => ({ metodo: 'POST', url: GROQ_ENDPOINT, cabeceras: {}, cuerpo: '{}', senal: c.signal });
  const deps = () => ({ leerClave: jest.fn(() => 'sintetica_sin_validez_0123456789'), exigirAutorizacion: () => undefined, observarLimites: jest.fn() });
  test('factory OFF no lee clave ni abre conexión aun con petición válida', async () => {
    const d = deps(); await expect(crearTransporteGroqPreparado(d).enviar(peticion())).rejects.toThrow('Proveedor no disponible');
    expect(d.leerClave).not.toHaveBeenCalled(); expect(spy).not.toHaveBeenCalled();
  });
  test('lease expirado durante lectura síncrona de clave no abre socket', async () => {
    let expirada = false;
    const d = deps(); d.leerClave.mockImplementation(() => { expirada = true; return 'sintetica_sin_validez_0123456789'; });
    await expect(new TransporteGroqHttps({ ...d, verificarLease: () => { if (expirada) throw new Error('LEASE'); } })
      .enviar(peticion())).rejects.toThrow('Proveedor no disponible');
    expect(spy).not.toHaveBeenCalled();
  });
  test('revalidación inmediatamente antes de req.end rechaza lease vencido sin enviar body', async () => {
    const end = jest.fn(); const destroy = jest.fn();
    spy.mockImplementationOnce(() => ({ on: jest.fn(), end, destroy }));
    let comprobaciones = 0;
    await expect(new TransporteGroqHttps({ ...deps(), verificarLease: () => {
      if (++comprobaciones === 2) throw new Error('LEASE');
    } }).enviar(peticion())).rejects.toThrow('Proveedor no disponible');
    expect(end).not.toHaveBeenCalled(); expect(destroy).toHaveBeenCalledTimes(1);
  });
  test('cuerpo completo acotado y HTTPS options exactas por doble loopback', async () => {
    const d = deps(); const r = await new TransporteGroqHttps(d).enviar(peticion());
    expect(r.cuerpo).toBe('{"ok":true}'); expect(recibidas).toBe(1); expect(d.observarLimites).toHaveBeenCalledTimes(1);
  });
  test.each([200,400,401,403,429,500,503])('HTTP %i completo confirma fin, sin retry ni datos de error', async estado => {
    responder = res => { res.writeHead(estado, { 'content-type':'application/json' }); res.end('{"sintetico":true}'); };
    const fin=jest.fn(async()=>undefined);
    const p=new TransporteGroqHttps({...deps(),confirmarRespuestaTerminal:fin}).enviar(peticion());
    if(estado===200) await expect(p).resolves.toBeDefined(); else await expect(p).rejects.toThrow();
    expect(fin).toHaveBeenCalledTimes(1); expect(recibidas).toBe(1);
  });
  test('corte o EOF incompleto no confirman fin; fallo durable cierra aunque respuesta completa',async()=>{
    const fin=jest.fn(async()=>undefined);
    responder=res=>{res.writeHead(400,{'content-length':'100'});res.write('x');res.socket?.destroy();};
    await expect(new TransporteGroqHttps({...deps(),confirmarRespuestaTerminal:fin}).enviar(peticion())).rejects.toThrow();
    expect(fin).not.toHaveBeenCalled();
    responder=res=>{res.writeHead(200,{'content-type':'application/json'});res.end('{}');};
    fin.mockRejectedValueOnce(new Error('SQL_FICTICIO'));
    await expect(new TransporteGroqHttps({...deps(),confirmarRespuestaTerminal:fin}).enviar(peticion())).rejects.toThrow('Proveedor no disponible');
    expect(fin).toHaveBeenCalledTimes(1);
  });
  test.each([301, 302, 307, 400, 401, 429, 500, 503])('error%d sin leer/eco body ni redirect/retry', async estado => {
    responder = res => { res.writeHead(estado, { 'content-type': 'application/json', location: 'https://evil.test', 'retry-after': '2' }); res.end('SECRETO_REMOTO_FICTICIO'); };
    const d = deps(); let error: unknown; try { await new TransporteGroqHttps(d).enviar(peticion()); } catch (e) { error = e; }
    expect(String(error)).toBe('ErrorTransporteB2: Proveedor no disponible'); expect(recibidas).toBe(1);
    expect(d.observarLimites.mock.calls[0]).toEqual([estado, expect.objectContaining({ retryAfter: 2 })]);
  });
  test('400 registra solo categorías de un JSON acotado aunque política rechace, sin retry ni secreto', async () => {
    responder = res => { res.writeHead(400, { 'content-type':'application/json' }); res.end(JSON.stringify({error:{type:'invalid_request_error',param:'tools',message:'secreto_ficticio'}})); };
    const eventos = jest.fn(); const d = deps(); d.observarLimites.mockImplementation(() => { throw new Error('no exponer'); });
    await expect(new TransporteGroqHttps({...d, observarErrorSanitizado:eventos}).enviar(peticion())).rejects.toThrow('Proveedor no disponible');
    expect(eventos.mock.calls).toEqual([['GROQ_ERROR_INVALID_REQUEST'],['GROQ_PARAM_TOOLS']]);
    expect(JSON.stringify(eventos.mock.calls)).not.toContain('secreto_ficticio'); expect(recibidas).toBe(1);
  });
  test('400 sobredimensionado y lento falla cerrado y solo emite lectura no disponible', async () => {
    const eventos = jest.fn();
    responder = res => { res.writeHead(400, { 'content-type':'application/json' }); res.end('x'.repeat(8193)); };
    await expect(new TransporteGroqHttps({...deps(),observarErrorSanitizado:eventos}).enviar(peticion())).rejects.toThrow();
    expect(eventos.mock.calls).toEqual([['GROQ_ERROR_LECTURA_NO_DISPONIBLE']]); eventos.mockClear();
    responder = res => { res.writeHead(400, { 'content-type':'application/json' }); res.write('{'); };
    await expect(new TransporteGroqHttps({...deps(),observarErrorSanitizado:eventos}).enviar(peticion())).rejects.toThrow();
    expect(eventos.mock.calls).toEqual([['GROQ_ERROR_LECTURA_NO_DISPONIBLE']]); expect(recibidas).toBe(2);
  });
  test('no lee diagnóstico para estados distintos, compresión o MIME ajeno', async () => {
    const eventos = jest.fn();
    for (const [status, headers] of [[401, {'content-type':'application/json'}], [400, {'content-type':'text/plain'}],
      [400, {'content-type':'application/json', 'content-encoding':'gzip'}]] as const) {
      responder = res => { res.writeHead(status, headers); res.end('{"error":{"type":"invalid_request_error"}}'); };
      await expect(new TransporteGroqHttps({...deps(),observarErrorSanitizado:eventos}).enviar(peticion())).rejects.toThrow();
    }
    expect(eventos).not.toHaveBeenCalled(); expect(recibidas).toBe(3);
  });
  test.each(['http://127.0.0.1/x', `${GROQ_ENDPOINT}?x=1`, 'https://api.groq.com/openai/v1/models'])('URL cliente/bypass rechazada %s', async url => {
    const d = deps(); await expect(new TransporteGroqHttps(d).enviar({ ...peticion(), url })).rejects.toThrow(); expect(spy).not.toHaveBeenCalled();
  });
  test('body supera cap, error truncado y abortado no liberan cuerpo', async () => {
    responder = res => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('a'.repeat(262145)); };
    await expect(new TransporteGroqHttps(deps()).enviar(peticion())).rejects.toThrow('Proveedor no disponible');
    responder = res => { res.writeHead(200, { 'content-type': 'application/json', 'content-length': '100' }); res.write('{'); res.socket?.destroy(); };
    await expect(new TransporteGroqHttps(deps()).enviar(peticion())).rejects.toThrow('Proveedor no disponible');
    const c = new AbortController(); c.abort(); const antes = spy.mock.calls.length;
    await expect(new TransporteGroqHttps(deps()).enviar(peticion(c))).rejects.toThrow(); expect(spy).toHaveBeenCalledTimes(antes);
  });
  test('aborto durante lectura destruye solicitud sin retry', async () => {
    responder = res => { res.writeHead(200, { 'content-type': 'application/json' }); res.write('{'); };
    const c = new AbortController(); const pendiente = new TransporteGroqHttps(deps()).enviar(peticion(c));
    const timer = setTimeout(() => c.abort(), 20);
    try { await expect(pendiente).rejects.toThrow('Proveedor no disponible'); expect(spy).toHaveBeenCalledTimes(1); }
    finally { clearTimeout(timer); }
  });
  test('headers oficiales requests=RPD tokens=TPM, resets y retry saneados sin headers sensibles', () => {
    expect(limitesHeadersGroq({ 'x-ratelimit-limit-requests': '1000', 'x-ratelimit-limit-tokens': '8000',
      'x-ratelimit-remaining-requests': '999', 'x-ratelimit-remaining-tokens': '7999',
      'x-ratelimit-reset-requests': '2m59.56s', 'x-ratelimit-reset-tokens': '7.66s', 'retry-after': '2', authorization: 'NO RETORNAR' }))
      .toEqual({ requestsLimit: 1000, tokensLimit: 8000, requestsRemaining: 999, tokensRemaining: 7999,
        requestsResetSeconds: 180, tokensResetSeconds: 8, retryAfter: 2 });
    expect(limitesHeadersGroq({ 'retry-after': ['2', '3'], 'x-ratelimit-reset-tokens': 'malicioso', 'x-ratelimit-limit-requests': '-1' }).retryAfter).toBeUndefined();
  });
  test('headers obligatorios/cuenta menor/remaining agotado/429 cierran; no se adaptan al alza', () => {
    const c: ConfigGroqPreparada = { provider: 'groq', baseUrl: GROQ_BASE_URL, model: GROQ_MODEL,
      maxRoundtrips: 3, timeoutMs: 15000, premiumDailyQueries: 10,
      limites: { consultasDia: 10, tokensUsuarioDia: 20000, tokensGlobalDia: 150000, inputPorLlamada: 1000, outputPorLlamada: 500 },
      rateLimits: { rpm: 30, rpd: 1000, tpm: 8000, tpd: 200000, maxConcurrency: 1 } };
    const h = { requestsLimit: 1000, tokensLimit: 8000, requestsRemaining: 999, tokensRemaining: 7999, requestsResetSeconds: 180, tokensResetSeconds: 8 };
    expect(() => verificarHeadersCuentaGroq(c, 200, h)).not.toThrow();
    for (const cambios of [{ requestsLimit: 999 }, { tokensLimit: 7999 }, { requestsRemaining: 0 }, { tokensRemaining: 1499 }, { tokensResetSeconds: undefined }]) {
      expect(() => verificarHeadersCuentaGroq(c, 200, { ...h, ...cambios })).toThrow('Proveedor no disponible');
    }
    expect(() => verificarHeadersCuentaGroq(c, 429, h)).toThrow('Proveedor no disponible');
  });
  test('secreto diferido inválido y body/request cap no abren socket ni exponen valor', async () => {
    const d = deps(); d.leerClave.mockReturnValue('ficticio\r\nHEADER:malicioso');
    await expect(new TransporteGroqHttps(d).enviar(peticion())).rejects.toThrow('Proveedor no disponible'); expect(spy).not.toHaveBeenCalled();
    await expect(new TransporteGroqHttps(deps()).enviar({ ...peticion(), cuerpo: 'a'.repeat(262145) })).rejects.toThrow(); expect(spy).not.toHaveBeenCalled();
  });
});
