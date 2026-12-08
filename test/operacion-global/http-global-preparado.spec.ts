import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Duplex } from 'node:stream';
import type { Socket } from 'node:net';
import { readFileSync } from 'node:fs';
import { prepararHttpGlobalPrivado, OperacionGlobalHttpPreparadoModule } from '../../src/interfaces/http/operacion-global/operacion-global-http-preparado.module';
import { type DependenciasHttpGlobal, FRONTERA_HTTP_GLOBAL, FronteraHttpGlobal } from '../../src/interfaces/http/operacion-global/frontera-http-global';
import { COOKIE_PREAUTH_GLOBAL, COOKIE_SESION_GLOBAL } from '../../src/interfaces/http/operacion-global/cookie-http-global';
import { escenario } from './dobles-seguridad-global';
import { doblesConsultas } from './dobles-consultas-global';

/** Nest routing/Express parser/guards/filter/serialization sobre streams en memoria.
 * NUNCA listen, supertest, sockets TCP, AppModule, PG o operador real.
 * Casos de uso + autorización privados REALES; unidad/driver/TLS son DOBLES.
 */
async function enviar(app: INestApplication, metodo: string, ruta: string,
  opts: { raw?: string; headers?: Record<string, string | undefined>; rawHeaders?: string[] } = {}) {
  const bloques: Buffer[] = [];
  const socket = new Duplex({ read() {}, write(chunk: Buffer, _encoding, done) { bloques.push(Buffer.from(chunk)); done(); } });
  const req = new IncomingMessage(socket as Socket);
  req.method = metodo; req.url = `/api/v1/operacion${ruta}`; req.httpVersion = '1.1';
  req.httpVersionMajor = 1; req.httpVersionMinor = 1; req.complete = true;
  req.headers = { host: 'operacion.invalid', ...(metodo === 'POST' ? { origin: 'https://operacion.invalid' } : {}),
    'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty', ...opts.headers };
  if (opts.raw !== undefined) {
    req.headers['content-type'] ??= 'application/json'; req.headers['content-length'] = String(Buffer.byteLength(opts.raw));
  }
  req.rawHeaders = opts.rawHeaders ?? Object.entries(req.headers).flatMap(([k, v]) => v === undefined ? [] : [k, String(v)]);
  const res = new ServerResponse(req); res.assignSocket(socket as Socket);
  const fin = new Promise<void>((done, reject) => {
    const timer = setTimeout(() => reject(new Error('Pipeline en memoria incompleto')), 3000);
    res.once('finish', () => { clearTimeout(timer); done(); });
    res.once('error', e => { clearTimeout(timer); reject(e); });
  });
  try {
    const handler = app.getHttpAdapter().getInstance() as (req: IncomingMessage, res: ServerResponse) => void;
    handler(req, res); if (opts.raw !== undefined) req.push(Buffer.from(opts.raw)); req.push(null); await fin;
    const wire = Buffer.concat(bloques).toString('utf8'); const raw = wire.slice(wire.indexOf('\r\n\r\n') + 4);
    return { status: res.statusCode, headers: res.getHeaders(), body: raw ? JSON.parse(raw) : undefined, raw, wire };
  } finally { socket.destroy(); }
}
type Wire = Awaited<ReturnType<typeof enviar>>;
const jwtMovilFixture = new JwtService({ secret: 'PUBLIC_FIXTURE_JWT_NO_OPERATIVO' })
  .sign({ sub: 'usuario-movil-fixture', tokenVersion: 1 }, { expiresIn: '5m' });
function cookies(w: Wire): string[] {
  const v = w.headers['set-cookie']; return v === undefined ? [] : Array.isArray(v) ? v : [String(v)];
}
function cookie(w: Wire, nombre: string) {
  return cookies(w).find(v => v.startsWith(`${nombre}=`))?.split(';')[0];
}
function seguro(w: Wire, status: number, material = false) {
  expect(w.status).toBe(status); expect(w.headers['cache-control']).toBe('no-store');
  expect(w.headers.vary).toBe('Origin, Sec-Fetch-Site, Sec-Fetch-Mode, Sec-Fetch-Dest, Sec-Fetch-User, Cookie');
  expect(w.headers['access-control-allow-origin']).toBeUndefined();
  expect(w.headers['access-control-allow-credentials']).toBeUndefined();
  expect(w.wire).not.toMatch(/passwordHash|tokenVersion|NO_EXPORTAR|NO reflejar|stack|sobreCifrado|PUBLIC_FIXTURE/);
  if (!material && status >= 400) { expect(w.headers['set-cookie']).toBeUndefined(); expect(w.headers['x-csrf-token']).toBeUndefined(); }
}

describe('vertical HTTP global PREPARADA, solo pipeline Nest en memoria con dobles', () => {
  let app: INestApplication;
  let s: ReturnType<typeof escenario>;
  let q: ReturnType<typeof doblesConsultas>;
  let conexion: jest.Mock;
  beforeEach(async () => {
    s = escenario(); q = doblesConsultas();
    // Misma normalización de realm Date de los tests previos, exclusivamente doble.
    const ejecutar = s.unidad.ejecutar.bind(s.unidad);
    s.deps.unidad.ejecutar = trabajo => ejecutar(tx => trabajo({ ...tx, reloj: { ahora: async () => new Date((await tx.reloj.ahora()).getTime()) } }));
    conexion = jest.fn(async () => ({ tlsVerificado: true, origenHttpsVerificado: 'https://operacion.invalid', origenRedConfiable: 'red-sintetica' }));
    const preparado = prepararHttpGlobalPrivado({ seguridad: s.deps, consultas: q,
      transporte: { maxBodyBytes: 4096, verificarConexion: conexion } });
    const mod = await Test.createTestingModule({ imports: [preparado.modulo] }).compile();
    app = mod.createNestApplication({ logger: false, bodyParser: false });
    app.setGlobalPrefix('api/v1'); preparado.instalarTransporte(app); await app.init();
  });
  afterEach(async () => { await app.close(); });

  async function bootstrap() {
    const w = await enviar(app, 'GET', '/sesion'); seguro(w, 401, true);
    expect(w.body).toEqual({ statusCode: 401, message: 'Solicitud no autorizada', error: 'Unauthorized' });
    expect(w.body.operador).toBeUndefined(); expect(cookie(w, COOKIE_SESION_GLOBAL)).toBeUndefined();
    return { navegador: cookie(w, COOKIE_PREAUTH_GLOBAL)!, csrf: w.headers['x-csrf-token'] as string, wire: w };
  }
  async function desafio() {
    const b = await bootstrap();
    const w = await enviar(app, 'POST', '/auth/iniciar', { headers: { cookie: b.navegador, 'x-csrf-token': b.csrf },
      raw: JSON.stringify({ identificador: 'operador@sintetico.invalid', contrasena: 'password-sintetico' }) });
    seguro(w, 202); expect(Object.keys(w.body).sort()).toEqual(['desafioId', 'expiraEn', 'metodoMfa', 'opcionesMfa']);
    expect(w.body.metodoMfa).toBe('TOTP'); expect(w.body.opcionesMfa).toEqual({});
    expect(cookie(w, COOKIE_SESION_GLOBAL)).toBeUndefined();
    return { ...b, csrf: w.headers['x-csrf-token'] as string, desafioId: w.body.desafioId as string, inicio: w };
  }
  async function login(anterior?: string) {
    const d = await desafio();
    const w = await enviar(app, 'POST', '/auth/verificar-mfa', { headers: { cookie: [d.navegador, anterior].filter(Boolean).join('; '), 'x-csrf-token': d.csrf },
      raw: JSON.stringify({ desafioId: d.desafioId, respuestaMfa: '123456' }) });
    seguro(w, 200); expect(Object.keys(w.body).sort()).toEqual(['expiraEn', 'operador']);
    return { sesion: cookie(w, COOKIE_SESION_GLOBAL)!, d, wire: w };
  }
  test('bootstrap401 conserva envelope, HttpOnly host-only Strict Secure Path=/ y 5min sin sesión', async () => {
    const b = await bootstrap(); const linea = cookies(b.wire)[0]!;
    expect(linea).toMatch(/; Path=\/; Expires=/); expect(linea).toMatch(/; HttpOnly; Secure; SameSite=Strict$/);
    expect(linea).not.toContain('Domain='); expect(linea).toContain('12:05:00 GMT');
    expect(s.unidad.estado.sesiones.size).toBe(0); expect(s.unidad.estado.diario.at(-1)?.codigo).toBe(401);
    expect(b.csrf).toHaveLength(43);
  });
  test.each(['', 'null', 'https://ajeno.invalid'])('bootstrap Origin presente no exacto %s no emite contexto', async origin => {
    const w = await enviar(app, 'GET', '/sesion', { headers: { origin } }); seguro(w, 403);
    expect(s.unidad.estado.contextos.size).toBe(0);
  });
  test.each([undefined, 'cross-site', 'same-site'])('bootstrap Fetch Metadata %s no emite contexto', async site => {
    seguro(await enviar(app, 'GET', '/sesion', { headers: { 'sec-fetch-site': site } }), 403);
  });
  test.each(['cors', 'same-origin'])('GET fetch %s sin Origin conserva bootstrap401, luego sesión200 sin refresh', async mode => {
    const headers = { origin: undefined, 'sec-fetch-mode': mode };
    const b = await enviar(app, 'GET', '/sesion', { headers }); seguro(b, 401, true);
    expect(b.body).toEqual({ statusCode: 401, message: 'Solicitud no autorizada', error: 'Unauthorized' });
    expect(b.headers['x-csrf-token']).toHaveLength(43); expect(cookie(b, COOKIE_PREAUTH_GLOBAL)).toBeDefined();
    expect(cookie(b, COOKIE_SESION_GLOBAL)).toBeUndefined(); expect(s.unidad.estado.sesiones.size).toBe(0);
    const l = await login(); const creada = [...s.unidad.estado.sesiones.values()][0]!; s.unidad.avanzar(1000);
    const w = await enviar(app, 'GET', '/sesion', { headers: { ...headers, cookie: l.sesion } }); seguro(w, 200);
    expect(w.body.operador.capacidades).toContain('plataforma:resumen:leer'); expect(w.headers['set-cookie']).toBeUndefined();
    expect(w.body.expiraEn).toBe('2026-12-03T12:15:00.000Z');
    expect([...s.unidad.estado.sesiones.values()][0]!.ultimaActividadValidaEn).toEqual(creada.ultimaActividadValidaEn);
  });
  test('GET con Origin exacto y Metadata coherente también conserva bootstrap401', async () => {
    const w = await enviar(app, 'GET', '/sesion', { headers: { origin: 'https://operacion.invalid' } }); seguro(w, 401, true);
    expect(cookie(w, COOKIE_PREAUTH_GLOBAL)).toBeDefined();
  });
  test('Origin exacto presente no sustituye Metadata ausente', async () => {
    seguro(await enviar(app, 'GET', '/sesion', { headers: { origin: 'https://operacion.invalid', 'sec-fetch-site': undefined,
      'sec-fetch-mode': undefined, 'sec-fetch-dest': undefined } }), 403);
    expect(s.unidad.estado.contextos.size).toBe(0);
  });
  test('origen de preparación localhost:8443: puerto/autoridad exactos, sin aliases ni rebinding', async () => {
    const preparado = prepararHttpGlobalPrivado({ seguridad: { ...s.deps, politica: { ...s.deps.politica, origenExactoHttps: 'https://localhost:8443' } }, consultas: q,
      transporte: { maxBodyBytes: 4096, verificarConexion: async () => ({ tlsVerificado: true, origenHttpsVerificado: 'https://localhost:8443', origenRedConfiable: 'fixture' }) } });
    const mod = await Test.createTestingModule({ imports: [preparado.modulo] }).compile();
    const aislada = mod.createNestApplication({ logger: false, bodyParser: false });
    try {
      aislada.setGlobalPrefix('api/v1'); preparado.instalarTransporte(aislada); await aislada.init();
      const b = await enviar(aislada, 'GET', '/sesion', { headers: { host: 'localhost:8443' } }); seguro(b, 401, true);
      for (const host of ['localhost', 'localhost:443', 'localhost:8444', '127.0.0.1:8443', 'localhost.evil:8443', 'localhost.:8443']) {
        seguro(await enviar(aislada, 'GET', '/sesion', { headers: { host } }), 403);
      }
      for (const origin of ['https://localhost', 'https://localhost:443', 'https://localhost:8444', 'https://127.0.0.1:8443', 'null']) {
        seguro(await enviar(aislada, 'GET', '/sesion', { headers: { host: 'localhost:8443', origin } }), 403);
      }
      const w = await enviar(aislada, 'POST', '/auth/iniciar', { headers: { host: 'localhost:8443', origin: 'https://localhost:8443',
        cookie: cookie(b, COOKIE_PREAUTH_GLOBAL), 'x-csrf-token': b.headers['x-csrf-token'] as string },
        raw: JSON.stringify({ identificador: 'operador@sintetico.invalid', contrasena: 'password-sintetico' }) });
      seguro(w, 202); expect(cookie(w, COOKIE_SESION_GLOBAL)).toBeUndefined();
    } finally { await aislada.close(); }
  });
  const metadataInvalidos: Record<string, string | undefined>[] = [
    { 'sec-fetch-site': 'none', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document', 'sec-fetch-user': '?1' },
    { 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' },
    { 'sec-fetch-site': 'same-site' }, { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'bogus' },
    { 'sec-fetch-site': 'same-origin, cross-site' }, { 'sec-fetch-site': 'Same-Origin' },
    { 'sec-fetch-site': undefined, 'sec-fetch-mode': undefined, 'sec-fetch-dest': undefined },
    { 'sec-fetch-mode': undefined }, { 'sec-fetch-mode': 'no-cors' }, { 'sec-fetch-mode': 'cors, same-origin' },
    { 'sec-fetch-dest': undefined }, { 'sec-fetch-dest': 'iframe' }, { 'sec-fetch-dest': '' }, { 'sec-fetch-user': '?1' },
  ];
  test.each(metadataInvalidos)('GET Metadata ausente/incoherente %j no bootstrap ni lectura aun con sesión', async headers => {
    seguro(await enviar(app, 'GET', '/sesion', { headers }), 403); expect(s.unidad.estado.contextos.size).toBe(0);
    const l = await login();
    seguro(await enviar(app, 'GET', '/sesion', { headers: { ...headers, cookie: l.sesion } }), 403);
    seguro(await enviar(app, 'GET', '/resumen', { headers: { ...headers, cookie: l.sesion } }), 403);
    expect(q.cliente.$transaction).not.toHaveBeenCalled();
  });
  test.each(['https://operacion.invalid:443', 'https://OPERACION.invalid', 'https://operacion.invalid/',
    'http://operacion.invalid', 'null', 'https://operacion.invalid.evil', 'https://operacion.invalid https://ajeno.invalid'])('Origin presente %s no se salva por Metadata same-origin', async origin => {
    seguro(await enviar(app, 'GET', '/sesion', { headers: { origin } }), 403);
    expect(s.unidad.estado.contextos.size).toBe(0);
  });
  test.each(['host', 'origin', 'sec-fetch-site', 'sec-fetch-mode', 'sec-fetch-dest'])('header de seguridad %s duplicado/ambiguo se rechaza', async nombre => {
    seguro(await enviar(app, 'GET', '/sesion', { rawHeaders: [nombre, 'valor', nombre, 'otro'] }), 403);
    seguro(await enviar(app, 'GET', '/sesion', { headers: { [nombre]: ['valor', 'otro'] as unknown as string } }), 403);
    expect(s.unidad.estado.contextos.size).toBe(0);
  });
  test.each(['/auth/iniciar', '/auth/verificar-mfa', '/auth/salir'])('POST %s mantiene Origin exacto y Metadata aunque tenga CSRF válido', async ruta => {
    const l = await login();
    const csrf = ruta === '/auth/salir' ? (await enviar(app, 'GET', '/sesion', { headers: { cookie: l.sesion } })).body.csrfToken : l.d.csrf;
    const payload = ruta === '/auth/iniciar' ? { identificador: 'operador@sintetico.invalid', contrasena: 'password-sintetico' }
      : ruta === '/auth/verificar-mfa' ? { desafioId: l.d.desafioId, respuestaMfa: '123456' } : undefined;
    s.password.comparar.mockClear(); s.totp.pasosCoincidentes.mockClear();
    for (const h of [{ origin: undefined }, { origin: 'null' }, ...metadataInvalidos]) {
      seguro(await enviar(app, 'POST', ruta, { headers: { cookie: `${l.d.navegador}; ${l.sesion}`, 'x-csrf-token': csrf, ...h },
        ...(payload ? { raw: JSON.stringify(payload) } : {}) }), 403);
    }
    expect(s.password.comparar).not.toHaveBeenCalled(); expect(s.totp.pasosCoincidentes).not.toHaveBeenCalled();
    seguro(await enviar(app, 'GET', '/resumen', { headers: { cookie: l.sesion } }), 200);
  });
  test.each([undefined, `Bearer ${jwtMovilFixture}`])('POST sin contexto/sesión, con JWT móvil %s no adquiere autoridad', async authorization => {
    const headers = { authorization, 'x-csrf-token': 'x'.repeat(43) };
    seguro(await enviar(app, 'POST', '/auth/iniciar', { headers, raw: JSON.stringify({ identificador: 'operador@sintetico.invalid', contrasena: 'password-sintetico' }) }), 403);
    seguro(await enviar(app, 'POST', '/auth/verificar-mfa', { headers, raw: JSON.stringify({ desafioId: 'x'.repeat(43), respuestaMfa: '123456' }) }), 403);
    seguro(await enviar(app, 'POST', '/auth/salir', { headers }), 401);
    expect(s.password.comparar).not.toHaveBeenCalled(); expect(s.totp.pasosCoincidentes).not.toHaveBeenCalled();
    expect(s.unidad.estado.sesiones.size).toBe(0);
  });
  test.each([undefined, `Bearer ${jwtMovilFixture}`])('anónimo/JWT móvil firmado fixture no autentica resumen (%s)', async authorization => {
    seguro(await enviar(app, 'GET', '/resumen', { headers: { authorization } }), 401);
    expect(q.cliente.$transaction).not.toHaveBeenCalled();
  });
  test.each(['abc', 'x'.repeat(513), 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJtb3ZpbCJ9.firma', 'x'.repeat(43)])('cookie inválida no da acceso %s', async id => {
    seguro(await enviar(app, 'GET', '/resumen', { headers: { cookie: `${COOKIE_SESION_GLOBAL}=${id}` } }), 401);
    expect(q.cliente.$transaction).not.toHaveBeenCalled();
  });
  test('cookie duplicada no selecciona la primera', async () => {
    const l = await login(); seguro(await enviar(app, 'GET', '/resumen', { headers: { cookie: `${l.sesion}; ${l.sesion}` } }), 401);
    expect(q.cliente.$transaction).not.toHaveBeenCalled();
  });
  test('preauth y password202 no dan autoridad, ni filtran operador/capacidades', async () => {
    const d = await desafio();
    expect(d.inicio.raw).not.toMatch(/operador|capacidades|grant/);
    seguro(await enviar(app, 'GET', '/resumen', { headers: { cookie: d.navegador } }), 401);
    expect(s.unidad.estado.sesiones.size).toBe(0); expect(q.cliente.$transaction).not.toHaveBeenCalled();
  });
  test.each([undefined, 'null', 'https://operacion.invalid.evil'])('POST Origin %s precede password y efectos', async origin => {
    const b = await bootstrap(); const contexts = s.unidad.estado.contextos.size;
    seguro(await enviar(app, 'POST', '/auth/iniciar', { headers: { origin, cookie: b.navegador, 'x-csrf-token': b.csrf },
      raw: JSON.stringify({ identificador: 'operador@sintetico.invalid', contrasena: 'password-sintetico' }) }), 403);
    expect(s.password.comparar).not.toHaveBeenCalled(); expect(s.unidad.estado.desafios.size).toBe(0);
    expect(s.unidad.estado.contextos.size).toBe(contexts); expect(s.unidad.estado.diario.at(-1)?.operacion).toBe('INICIO');
  });
  test.each([undefined, 'incorrecto', 'x'.repeat(257)])('CSRF %s no comprueba password', async csrf => {
    const b = await bootstrap();
    seguro(await enviar(app, 'POST', '/auth/iniciar', { headers: { cookie: b.navegador, 'x-csrf-token': csrf },
      raw: JSON.stringify({ identificador: 'operador@sintetico.invalid', contrasena: 'password-sintetico' }) }), 403);
    expect(s.password.comparar).not.toHaveBeenCalled();
  });
  test('CSRF sin cookie preauth no inicia sesión', async () => {
    const b = await bootstrap(); seguro(await enviar(app, 'POST', '/auth/iniciar', { headers: { 'x-csrf-token': b.csrf }, raw: '{}' }), 403);
    expect(s.password.comparar).not.toHaveBeenCalled();
  });
  test.each(['{"identificador":"privado","contrasena":"secreto","capacidades":["*"]}', '{"identificador":7,"contrasena":"secreto"}',
    '{"identificador":"privado","contrasena":""}', '{', '[]', JSON.stringify({ identificador: 'a'.repeat(513), contrasena: 'privado' }),
    JSON.stringify({ identificador: 'a'.repeat(4100), contrasena: 'privado' })])('DTO/parser minimiza fallo %s', async raw => {
    const b = await bootstrap(); const w = await enviar(app, 'POST', '/auth/iniciar', { headers: { cookie: b.navegador, 'x-csrf-token': b.csrf }, raw });
    seguro(w, 400); expect(w.raw).not.toMatch(/privado|secreto|capacidades/); expect(s.password.comparar).not.toHaveBeenCalled();
  });
  test('credenciales desconocidas o erróneas tienen el mismo401 sin cookie privilegiada', async () => {
    const b = await bootstrap(); const cuerpos = [];
    for (const identificador of ['operador@sintetico.invalid', 'desconocido@fixture.invalid']) {
      const w = await enviar(app, 'POST', '/auth/iniciar', { headers: { cookie: b.navegador, 'x-csrf-token': b.csrf }, raw: JSON.stringify({ identificador, contrasena: 'erronea' }) });
      seguro(w, 401); cuerpos.push(w.body); s.unidad.avanzar(1000);
    }
    expect(cuerpos[0]).toEqual(cuerpos[1]); expect(s.unidad.estado.sesiones.size).toBe(0);
  });
  test('MFA formato no string6dígitos400; código incorrecto401, nunca sesión', async () => {
    const d = await desafio();
    for (const [respuestaMfa, status] of [[123456, 400], ['abcdef', 400], ['000000', 401]] as const) {
      seguro(await enviar(app, 'POST', '/auth/verificar-mfa', { headers: { cookie: d.navegador, 'x-csrf-token': d.csrf }, raw: JSON.stringify({ desafioId: d.desafioId, respuestaMfa }) }), status);
    }
    expect(s.unidad.estado.sesiones.size).toBe(0);
  });
  test('desafío de otro navegador/CSRF incorrecto no autentica', async () => {
    const d = await desafio(); const otro = await bootstrap();
    for (const headers of [{ cookie: otro.navegador, 'x-csrf-token': d.csrf }, { cookie: d.navegador, 'x-csrf-token': otro.csrf }]) {
      seguro(await enviar(app, 'POST', '/auth/verificar-mfa', { headers, raw: JSON.stringify({ desafioId: d.desafioId, respuestaMfa: '123456' }) }), 403);
    }
    expect(s.totp.pasosCoincidentes).not.toHaveBeenCalled();
  });
  test('desafío expira exactamente5min y no emite sesión', async () => {
    const d = await desafio(); s.unidad.avanzar(300000);
    seguro(await enviar(app, 'POST', '/auth/verificar-mfa', { headers: { cookie: d.navegador, 'x-csrf-token': d.csrf }, raw: JSON.stringify({ desafioId: d.desafioId, respuestaMfa: '123456' }) }), 401);
  });
  test('cinco intentos de MFA agotan desafío; sexto no llega al verificador', async () => {
    const d = await desafio();
    for (let i = 0; i < 5; i++) {
      seguro(await enviar(app, 'POST', '/auth/verificar-mfa', { headers: { cookie: d.navegador, 'x-csrf-token': d.csrf },
        raw: JSON.stringify({ desafioId: d.desafioId, respuestaMfa: '000000' }) }), 401);
      s.unidad.avanzar(32000);
    }
    seguro(await enviar(app, 'POST', '/auth/verificar-mfa', { headers: { cookie: d.navegador, 'x-csrf-token': d.csrf },
      raw: JSON.stringify({ desafioId: d.desafioId, respuestaMfa: '123456' }) }), 401);
    expect(s.totp.pasosCoincidentes).toHaveBeenCalledTimes(5); expect(s.unidad.estado.sesiones.size).toBe(0);
  });
  test('sesión200, resumen legítimo con shape exacto stock; no polling refresh', async () => {
    const l = await login(); const creada = [...s.unidad.estado.sesiones.values()][0]!;
    const w = await enviar(app, 'GET', '/sesion', { headers: { cookie: l.sesion, origin: undefined } }); seguro(w, 200);
    expect(Object.keys(w.body).sort()).toEqual(['csrfToken', 'expiraEn', 'mfaVerificada', 'operador']);
    expect(w.body.mfaVerificada).toBe(true); expect(w.headers['set-cookie']).toBeUndefined();
    expect(w.body.expiraEn).toBe('2026-12-03T12:15:00.000Z');
    s.unidad.avanzar(1000);
    const resumen = await enviar(app, 'GET', '/resumen', { headers: { cookie: l.sesion } }); seguro(resumen, 200);
    expect(resumen.body).toEqual({ asOf: '2026-12-03T12:00:00.000Z', definicionVersion: 'global-stock-v1', ventana: null,
      poblacion: { usuarios: 'EXISTENTES', espacios: 'EXISTENTES_PERSONALES_Y_EQUIPO', proyectos: 'ORDINARIOS_NO_ELIMINADOS', bandejas: 'NO_ELIMINADAS_SEPARADAS' },
      totales: { usuariosRegistrados: 9, espaciosExistentes: 5, espaciosPersonales: 2, espaciosEquipo: 3, proyectosActivos: 7, proyectosArchivados: 2, bandejasExistentes: 6, bandejasActivas: 5, bandejasArchivadas: 1 } });
    expect([...s.unidad.estado.sesiones.values()][0]!.ultimaActividadValidaEn).toEqual(creada.ultimaActividadValidaEn);
    expect(s.actividad.verificar).not.toHaveBeenCalled();
    expect(s.unidad.estado.diario.at(-1)).toMatchObject({ operacion: 'LECTURA', capacidad: 'plataforma:resumen:leer', codigo: 200 });
  });
  test('sesión sin MFA401 y capacidad específica ausente403 antes de resumen', async () => {
    const l = await login(); const r = [...s.unidad.estado.sesiones.values()][0]!;
    s.unidad.estado.sesiones.set(r.referenciaInterna, { ...r, mfaVerificada: false } as unknown as typeof r);
    seguro(await enviar(app, 'GET', '/resumen', { headers: { cookie: l.sesion } }), 401);
    s.unidad.estado.sesiones.set(r.referenciaInterna, r);
    const g = s.unidad.estado.concesiones.get('operador-prueba')!;
    s.unidad.estado.concesiones.set('operador-prueba', { ...g, capacidades: ['plataforma:usuarios:leer-mascarado'] });
    seguro(await enviar(app, 'GET', '/resumen', { headers: { cookie: l.sesion } }), 403);
    expect(q.cliente.$transaction).not.toHaveBeenCalled();
  });
  test.each(['credencial', 'factor', 'concesion'])('versión durable %s cambiada invalida sesión', async version => {
    const l = await login();
    if (version === 'credencial') { const o = s.unidad.estado.operadores.get('operador-prueba')!; s.unidad.estado.operadores.set('operador-prueba', { ...o, credencialVersion: o.credencialVersion + 1 }); }
    if (version === 'factor') { const f = s.unidad.estado.factores.get('operador-prueba')!; s.unidad.estado.factores.set('operador-prueba', { ...f, version: f.version + 1 }); }
    if (version === 'concesion') { const g = s.unidad.estado.concesiones.get('operador-prueba')!; s.unidad.estado.concesiones.set('operador-prueba', { ...g, version: g.version + 1 }); }
    seguro(await enviar(app, 'GET', '/resumen', { headers: { cookie: l.sesion } }), 401); expect(q.cliente.$transaction).not.toHaveBeenCalled();
  });
  test('revocación durante query es401 antes de entrega sensible', async () => {
    const l = await login(); q.tx.usuario.count.mockImplementation(async () => {
      const g = s.unidad.estado.concesiones.get('operador-prueba')!; s.unidad.estado.concesiones.set('operador-prueba', { ...g, version: g.version + 1 }); return 9;
    });
    const w = await enviar(app, 'GET', '/resumen', { headers: { cookie: l.sesion } }); seguro(w, 401); expect(w.raw).not.toContain('totales');
  });
  test('capacidad retirada después de query se vuelve a verificar antes de entrega', async () => {
    const l = await login(); q.tx.usuario.count.mockImplementation(async () => {
      const g = s.unidad.estado.concesiones.get('operador-prueba')!;
      s.unidad.estado.concesiones.set('operador-prueba', { ...g, capacidades: ['plataforma:usuarios:leer-mascarado'] }); return 9;
    });
    const w = await enviar(app, 'GET', '/resumen', { headers: { cookie: l.sesion } }); seguro(w, 403); expect(w.raw).not.toContain('totales');
  });
  test('fallo de lectura o commit no devuelve ceros/parciales ni datos proveedor', async () => {
    const l = await login(); q.tx.usuario.count.mockRejectedValue(new Error('PUBLIC_FIXTURE secreto SQL'));
    seguro(await enviar(app, 'GET', '/resumen', { headers: { cookie: l.sesion } }), 503);
    q.tx.usuario.count.mockResolvedValue(9); s.unidad.fallarCommit = true;
    seguro(await enviar(app, 'GET', '/resumen', { headers: { cookie: l.sesion } }), 503);
  });
  test('fallo inesperado pasa por filtro privado500 sin stack, causa, cookies o logger', async () => {
    const l = await login(); const logger = jest.spyOn(console, 'error').mockImplementation(() => {});
    const frontera = app.get<FronteraHttpGlobal>(FRONTERA_HTTP_GLOBAL);
    const metodo = jest.spyOn(frontera, 'resumen').mockImplementation(() => { throw new Error('PUBLIC_FIXTURE password secreto stack'); });
    try {
      const w = await enviar(app, 'GET', '/resumen', { headers: { cookie: l.sesion } }); seguro(w, 500);
      expect(w.body).toEqual({ statusCode: 500, message: 'No se pudo completar la solicitud', error: 'Internal Server Error' });
      expect(logger).not.toHaveBeenCalled();
    } finally { metodo.mockRestore(); logger.mockRestore(); }
  });
  test('GET sesion con auditoría caída503 no degrada a bootstrap401', async () => {
    const l = await login(); const contextos = s.unidad.estado.contextos.size; s.unidad.fallarAuditoria = true;
    seguro(await enviar(app, 'GET', '/sesion', { headers: { cookie: l.sesion } }), 503);
    expect(s.unidad.estado.contextos.size).toBe(contextos);
  });
  test('expiración absoluta1h no se extiende aunque exista última actividad posterior', async () => {
    const l = await login(); const r = [...s.unidad.estado.sesiones.values()][0]!; s.unidad.avanzar(3600000);
    s.unidad.estado.sesiones.set(r.referenciaInterna, { ...r, ultimaActividadValidaEn: new Date(s.unidad.ahora.getTime() - 1) });
    seguro(await enviar(app, 'GET', '/resumen', { headers: { cookie: l.sesion } }), 401);
  });
  test.each(['bootstrap', 'mfa', 'resumen', 'logout', 'rechazo'])('auditoría falla cerrada durante %s', async paso => {
    let l: Awaited<ReturnType<typeof login>> | undefined; let d: Awaited<ReturnType<typeof desafio>> | undefined;
    if (paso === 'mfa') d = await desafio();
    if (paso === 'resumen' || paso === 'logout') l = await login();
    let csrf = ''; if (l) csrf = (await enviar(app, 'GET', '/sesion', { headers: { cookie: l.sesion } })).body.csrfToken;
    s.unidad.fallarAuditoria = true;
    const w = paso === 'mfa' ? await enviar(app, 'POST', '/auth/verificar-mfa', { headers: { cookie: d!.navegador, 'x-csrf-token': d!.csrf }, raw: JSON.stringify({ desafioId: d!.desafioId, respuestaMfa: '123456' }) })
      : paso === 'logout' ? await enviar(app, 'POST', '/auth/salir', { headers: { cookie: l!.sesion, 'x-csrf-token': csrf } })
      : paso === 'resumen' ? await enviar(app, 'GET', '/resumen', { headers: { cookie: l!.sesion } })
      : paso === 'rechazo' ? await enviar(app, 'POST', '/auth/iniciar', { headers: { origin: 'null' }, raw: '{}' }) : await enviar(app, 'GET', '/sesion');
    seguro(w, 503); expect(w.raw).not.toContain('totales'); if (paso === 'mfa') expect(s.unidad.estado.sesiones.size).toBe(0);
  });
  test('logout CSRF incorrecto no invalida ni refresca; correcto204 borra atributos; replay401', async () => {
    const l = await login(); const csrf = (await enviar(app, 'GET', '/sesion', { headers: { cookie: l.sesion } })).body.csrfToken;
    seguro(await enviar(app, 'POST', '/auth/salir', { headers: { cookie: l.sesion, 'x-csrf-token': l.d.csrf } }), 403);
    seguro(await enviar(app, 'GET', '/resumen', { headers: { cookie: l.sesion } }), 200);
    const w = await enviar(app, 'POST', '/auth/salir', { headers: { cookie: l.sesion, 'x-csrf-token': csrf } }); seguro(w, 204); expect(w.raw).toBe('');
    expect(cookies(w)).toEqual([`${COOKIE_SESION_GLOBAL}=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=Strict`]);
    seguro(await enviar(app, 'POST', '/auth/salir', { headers: { cookie: l.sesion, 'x-csrf-token': csrf } }), 401);
    seguro(await enviar(app, 'GET', '/resumen', { headers: { cookie: l.sesion } }), 401);
  });
  test('rotación MFA invalida sesión/CSRF anteriores; desafío consumido no reutilizable', async () => {
    const l = await login(); s.unidad.avanzar(30000); const nueva = await login(l.sesion);
    expect(nueva.sesion).not.toBe(l.sesion);
    seguro(await enviar(app, 'GET', '/resumen', { headers: { cookie: l.sesion } }), 401);
    seguro(await enviar(app, 'GET', '/resumen', { headers: { cookie: nueva.sesion } }), 200);
    seguro(await enviar(app, 'POST', '/auth/verificar-mfa', { headers: { cookie: nueva.d.navegador, 'x-csrf-token': nueva.d.csrf }, raw: JSON.stringify({ desafioId: nueva.d.desafioId, respuestaMfa: '123456' }) }), 401);
  });
  test('expiración inactividad>=15min y GET automático no renueva', async () => {
    const l = await login(); s.unidad.avanzar(899999); seguro(await enviar(app, 'GET', '/resumen', { headers: { cookie: l.sesion } }), 200);
    s.unidad.avanzar(1); seguro(await enviar(app, 'GET', '/resumen', { headers: { cookie: l.sesion } }), 401);
  });
  test('cuota persistente50/min termina429 con Retry-After, sin datos', async () => {
    const l = await login();
    for (let i = 0; i < 50; i++) seguro(await enviar(app, 'GET', '/resumen', { headers: { cookie: l.sesion } }), 200);
    const w = await enviar(app, 'GET', '/resumen', { headers: { cookie: l.sesion } }); seguro(w, 429);
    expect(w.headers['retry-after']).toBe('60'); expect(w.body.message).toBe('Límite temporal'); expect(q.cliente.$transaction).toHaveBeenCalledTimes(50);
  });
  test.each(['/sesion?rol=ADMIN', '/resumen?x=1'])('GET sin query %s', async ruta => { seguro(await enviar(app, 'GET', ruta), 400); });
  test.each(['/sesion', '/resumen'])('GET sin body %s', async ruta => { seguro(await enviar(app, 'GET', ruta, { raw: '{}' }), 400); });
  test('logout sin body/query aun con sesión válida', async () => {
    const l = await login(); seguro(await enviar(app, 'POST', '/auth/salir', { headers: { cookie: l.sesion }, raw: '{}' }), 400);
    seguro(await enviar(app, 'POST', '/auth/salir?x=1', { headers: { cookie: l.sesion } }), 400);
  });
  test('Host exacto y conexión TLS obligatorios, X-Forwarded-* no autoriza', async () => {
    seguro(await enviar(app, 'GET', '/sesion', { headers: { host: 'operacion.invalid:443' } }), 403);
    conexion.mockResolvedValue({ tlsVerificado: false, origenRedConfiable: 'fixture' });
    seguro(await enviar(app, 'GET', '/sesion', { headers: { 'x-forwarded-proto': 'https', 'x-forwarded-for': '127.0.0.1' } }), 403);
    expect(s.unidad.estado.contextos.size).toBe(0);
  });
  test.each(['127.0.0.1', 'operacion.invalid.evil', 'OPERACION.invalid', 'operacion.invalid.', 'operacion.invalid:8443', undefined])('Host %s no se autoriza con forwarded forjado', async host => {
    seguro(await enviar(app, 'GET', '/sesion', { headers: { host, 'x-forwarded-host': 'operacion.invalid', 'x-forwarded-proto': 'https', forwarded: 'proto=https;host=operacion.invalid' } }), 403);
    expect(s.unidad.estado.contextos.size).toBe(0);
  });
  test.each([undefined, 'http://operacion.invalid', 'https://ajeno.invalid'])('origen HTTPS de adaptador %s no verificable: Host/forwarded no lo sustituyen', async origenHttpsVerificado => {
    conexion.mockResolvedValue({ tlsVerificado: true, origenHttpsVerificado, origenRedConfiable: 'fixture' });
    seguro(await enviar(app, 'GET', '/sesion', { headers: { 'x-forwarded-proto': 'https', 'x-forwarded-host': 'operacion.invalid' } }), 403);
    expect(s.unidad.estado.contextos.size).toBe(0);
  });
  test('GET autenticado rechaza Origin/Metadata foráneos sin consulta', async () => {
    const l = await login();
    for (const headers of [{ origin: 'https://ajeno.invalid' }, { 'sec-fetch-site': 'cross-site' }]) {
      seguro(await enviar(app, 'GET', '/resumen', { headers: { cookie: l.sesion, ...headers } }), 403);
    }
    expect(q.cliente.$transaction).not.toHaveBeenCalled();
  });
  test('HEAD/OPTIONS derivados no crean estado ni negocio; sin CORS reflejado', async () => {
    for (const metodo of ['HEAD', 'OPTIONS']) {
      const w = await enviar(app, metodo, '/sesion'); expect(w.status).toBe(403); expect(w.headers['cache-control']).toBe('no-store');
      expect(w.headers['access-control-allow-origin']).toBeUndefined(); expect(w.headers['set-cookie']).toBeUndefined();
    }
    expect(s.unidad.estado.contextos.size).toBe(0); expect(q.cliente.$transaction).not.toHaveBeenCalled();
  });
  test('composición privada no registra rutas ni servicio workspace (no prueba guard móvil real)', async () => {
    const l = await login();
    expect((await enviar(app, 'GET', '/../perfil', { headers: { cookie: l.sesion } })).status).toBe(404);
    // No importa JwtStrategy/AuthService ni workspace; no acredita regresión real móvil.
    expect(() => app.get('AuthService')).toThrow();
  });
  test('tipo de contenido no JSON se rechaza400 antes de password', async () => {
    const b = await bootstrap(); seguro(await enviar(app, 'POST', '/auth/iniciar', {
      headers: { cookie: b.navegador, 'x-csrf-token': b.csrf, 'content-type': 'text/plain' }, raw: '{}' }), 400);
    expect(s.password.comparar).not.toHaveBeenCalled();
  });
  test('sin middleware explícito falla503; sin factory no hay controller', async () => {
    for (const instalar of [false, true]) {
      const imports = instalar ? [OperacionGlobalHttpPreparadoModule] : [prepararHttpGlobalPrivado({ seguridad: s.deps, consultas: q, transporte: { maxBodyBytes: 4096, verificarConexion: conexion } }).modulo];
      const mod = await Test.createTestingModule({ imports }).compile(); const aislada = mod.createNestApplication({ logger: false, bodyParser: false });
      try { aislada.setGlobalPrefix('api/v1'); await aislada.init(); expect((await enviar(aislada, 'GET', '/sesion')).status).toBe(instalar ? 404 : 503); }
      finally { await aislada.close(); }
    }
  });
  test('dependencias/config ausentes no producen módulo permisivo', () => {
    expect(() => prepararHttpGlobalPrivado(undefined!)).toThrow();
    for (const cambio of [{ seguridad: undefined }, { consultas: undefined }, { transporte: undefined }, { transporte: { maxBodyBytes: 0 } }]) {
      expect(() => prepararHttpGlobalPrivado({ seguridad: s.deps, consultas: q, transporte: { maxBodyBytes: 4096, verificarConexion: conexion }, ...cambio } as unknown as DependenciasHttpGlobal)).toThrow();
    }
    expect(() => app.get('JwtService')).toThrow(); expect(() => app.get('PrismaService')).toThrow(); expect(app.get(FRONTERA_HTTP_GLOBAL)).toBeDefined();
  });
  test('root no importa módulo ni instalación; fuentes no incorporan dobles ni fallback workspace', () => {
    for (const p of ['src/main.ts', 'src/app.module.ts']) expect(readFileSync(p, 'utf8')).not.toMatch(/operacion-global|prepararHttpGlobalPrivado/);
    for (const p of ['frontera-http-global', 'operacion-global-http-preparado.module', 'guards-http-global', 'operacion-global.controller']) {
      expect(readFileSync(`src/interfaces/http/operacion-global/${p}.ts`, 'utf8')).not.toMatch(/from ['"].*(test\/|dobles|prisma\.service|jwt-auth\.guard|jwt\.strategy)|process\.env/);
    }
  });
});
