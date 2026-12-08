/** Aceptación de lógica B1-a, no PG/TLS ni prueba de durabilidad. */
import { createDecipheriv, hkdfSync } from 'node:crypto';
import cryptoNode from 'node:crypto';
import type { Request } from 'express';
import { SeguridadOperacionGlobal, evaluarCuotaGlobal } from '../../src/aplicacion/operacion-global/seguridad-operacion-global';
import { csrfGlobalValido, identificadorGlobalValido, passwordGlobalValido, tokenGlobalCanonico } from '../../src/dominio/operacion-global/entradas-auth-global';
import { CATEGORIAS_RECHAZO_GLOBAL, contarRechazoGlobal, margenDiarioGlobal, type ConteosRechazoGlobal } from '../../src/dominio/puertos/auditoria-operacion-global.repository';
import type { VinculoCsrfGlobal } from '../../src/dominio/puertos/seguridad-operacion-global.port';
import { CriptografiaSeguridadGlobal, TotpSeguridadGlobal, codigoHotpGlobal } from '../../src/infraestructura/operacion-global/criptografia-seguridad-global';
import { exigirPersistenciaAuthB1 } from '../../src/infraestructura/operacion-global/compatibilidad-auth-b1';
import { InicioHttpGlobalDto, MfaHttpGlobalDto } from '../../src/interfaces/http/operacion-global/dtos-http-global';
import { contentTypeAuthGlobal, normalizarIpAuthGlobal, parsearAuthGlobal, verifierEnteteAuthGlobal } from '../../src/interfaces/http/operacion-global/parser-auth-global';
import { COOKIE_PREAUTH_GLOBAL, CookieHttpGlobal } from '../../src/interfaces/http/operacion-global/cookie-http-global';
import { ReservaAeadDoble, escenario } from './dobles-seguridad-global';
import { escenarioPrisma } from './dobles-prisma-seguridad-global';
import { ErrorSeguridadGlobal } from '../../src/aplicacion/operacion-global/error-seguridad-global';

const material = Buffer.alloc(32, 7); // Público/sintético, NO custodia operativa.
const anillo = { activa: { referencia: 'fixture', version: 'v1' }, claves: [{ referencia: 'fixture', version: 'v1', material }] };
const token = Buffer.alloc(32, 9).toString('base64url');
const vinculo: VinculoCsrfGlobal = { clase: 'PREAUTH', referenciaInterna: 'fila_fixture', versionEstado: 1, creadoMs: 0, expiraMs: 300000 };
const seed = Buffer.from('12345678901234567890'); // RFC6238 público.
const bytes = (v: string) => Buffer.from(v, 'utf8');
function fixture() {
  const e = escenario(); const reservas = new ReservaAeadDoble(() => !e.unidad.bloqueada);
  const crypto = new CriptografiaSeguridadGlobal(anillo, reservas);
  const casos = new SeguridadOperacionGlobal({ ...e.deps, primitivas: crypto, totp: new TotpSeguridadGlobal(crypto, { algoritmo: 'sha1', t0: 0 }) });
  const init = async () => {
    const f = e.unidad.estado.factores.get('operador-prueba')!;
    e.unidad.estado.factores.set('operador-prueba', { ...f, secreto: crypto.protegerFactor(seed, 'operador-prueba', 1, await crypto.reservarSellados('sobre-totp', 1)) });
  };
  const pre = async () => {
    const entrega = await casos.prepararPreauth(e.c); let browser = '', csrf = '';
    entrega.consumirTransporte(m => { browser = m.preauth!; csrf = m.csrf!; });
    return { browser, csrf, entrega };
  };
  const desafio = async (p?: Awaited<ReturnType<typeof pre>>) => {
    const d = p ?? await pre();
    const entrega = await casos.iniciarPassword(e.c, d.browser, d.csrf, { identificador: 'operador@sintetico.invalid', contrasena: 'password-sintetico' });
    let csrf = ''; entrega.consumirTransporte(m => { csrf = m.csrf!; });
    return { ...d, csrfMfa: csrf, id: entrega.respuesta.desafioId };
  };
  const mfa = (d: Awaited<ReturnType<typeof desafio>>, codigo = codigoHotpGlobal(seed, Math.floor(e.unidad.ahora.getTime() / 30000), 'sha1', 6)) =>
    casos.verificarMfa(e.c, d.browser, d.csrfMfa, { desafioId: d.id, respuestaMfa: codigo });
  return { ...e, casos, crypto, reservas, init, pre, desafio, mfa };
}

describe('B1-a AEAD real y reservas DOBLES', () => {
  test('HKDF/AAD sg2 exactos, nonce96/tag128, HMAC por propósito', async () => {
    const reservas = new ReservaAeadDoble(); const c = new CriptografiaSeguridadGlobal(anillo, reservas);
    const s = await c.protegerSincronizador(token, vinculo, await c.reservarSellados('PREAUTH', 1));
    const [nonce, ciphertext, tag] = s.sobreCifrado.split('.').map(v => Buffer.from(v, 'base64url'));
    expect(nonce).toHaveLength(12); expect(tag).toHaveLength(16);
    const key = Buffer.from(hkdfSync('sha256', material, 'samproject/operacion/seguridad/sg2', JSON.stringify(['csrf', 'fixture', 'v1', 'PREAUTH']), 32));
    const abrir = createDecipheriv('aes-256-gcm', key, nonce!, { authTagLength: 16 });
    abrir.setAAD(bytes(JSON.stringify(['sg2-a256gcm-csrf', 'samproject-operacion', 'fixture', 'v1', 'PREAUTH', 'fila_fixture', 1, 0, 300000])));
    abrir.setAuthTag(tag!); expect(Buffer.concat([abrir.update(ciphertext!), abrir.final()]).toString()).toBe(token);
    expect(await c.coincide(token, await c.resumir(token, 'CSRF'), 'CSRF')).toBe(true);
    expect(await c.coincide(token, await c.resumir(token, 'CSRF'), 'SESION')).toBe(false);
  });
  test.each([
    { clase: 'SESION' as const }, { clase: 'DESAFIO_MFA' as const }, { referenciaInterna: 'otra_fila' },
    { versionEstado: 2 }, { creadoMs: 1 }, { expiraMs: 300001 },
  ])('copiar sobre o alterar vínculo %j falla cerrado', async cambio => {
    const c = new CriptografiaSeguridadGlobal(anillo, new ReservaAeadDoble());
    const s = await c.protegerSincronizador(token, vinculo, await c.reservarSellados('PREAUTH', 1));
    await expect(c.recuperarSincronizador(s, { ...vinculo, ...cambio })).rejects.toMatchObject({ codigo: 503 });
  });
  test('permiso previo, un uso, dominio/instancia exactos y sin sellado libre', async () => {
    const r = new ReservaAeadDoble(); const c = new CriptografiaSeguridadGlobal(anillo, r);
    const permiso = await c.reservarSellados('PREAUTH', 1);
    await expect(c.protegerSincronizador(token, vinculo, { clase: 'RESERVA_AEAD_CONFIRMADA' })).rejects.toMatchObject({ codigo: 503 });
    await expect(c.protegerSincronizador(token, { ...vinculo, clase: 'SESION' }, permiso)).rejects.toMatchObject({ codigo: 503 });
    await c.protegerSincronizador(token, vinculo, permiso);
    await expect(c.protegerSincronizador(token, vinculo, permiso)).rejects.toMatchObject({ codigo: 503 });
    await expect(new CriptografiaSeguridadGlobal(anillo, r).protegerSincronizador(token, vinculo, permiso)).rejects.toMatchObject({ codigo: 503 });
    await expect(new CriptografiaSeguridadGlobal(anillo).reservarSellados('PREAUTH', 1)).rejects.toMatchObject({ codigo: 503 });
  });
  test('fallo CSPRNG quema permiso, contador no se devuelve', async () => {
    const r = new ReservaAeadDoble(); const c = new CriptografiaSeguridadGlobal(anillo, r); const p = await c.reservarSellados('PREAUTH', 1);
    const spy = jest.spyOn(cryptoNode, 'randomBytes').mockImplementation(() => { throw Error('fallo sintético'); });
    try { await expect(c.protegerSincronizador(token, vinculo, p)).rejects.toMatchObject({ codigo: 503 }); } finally { spy.mockRestore(); }
    await expect(c.protegerSincronizador(token, vinculo, p)).rejects.toMatchObject({ codigo: 503 });
    expect([...r.contadores.values()]).toEqual([1]);
  });
  test('q65536 quemados incluyendo sobrantes/abortos, abrir no consume ni agotar afecta otro dominio', async () => {
    const r = new ReservaAeadDoble(); const c = new CriptografiaSeguridadGlobal(anillo, r);
    const s = await c.protegerSincronizador(token, vinculo, await c.reservarSellados('PREAUTH', 1));
    await c.reservarSellados('PREAUTH', 65535);
    await expect(c.reservarSellados('PREAUTH', 1)).rejects.toMatchObject({ codigo: 503 });
    expect(await c.recuperarSincronizador(s, vinculo)).toBe(token);
    await expect(c.reservarSellados('SESION', 1)).resolves.toMatchObject({ clase: 'RESERVA_AEAD_CONFIRMADA' });
    await expect(new CriptografiaSeguridadGlobal(anillo, r).reservarSellados('PREAUTH', 1)).rejects.toMatchObject({ codigo: 503 });
  });
  test('ACK perdido antes de cifrar: reserva quemada y sin reintento/permiso ni reinicio crypto permisivo', async () => {
    const r = new ReservaAeadDoble(); r.perderAck = true; const c = new CriptografiaSeguridadGlobal(anillo, r);
    await expect(c.reservarSellados('PREAUTH', 1)).rejects.toMatchObject({ codigo: 503 });
    r.perderAck = false;
    await expect(new CriptografiaSeguridadGlobal(anillo, r).reservarSellados('PREAUTH', 1)).rejects.toMatchObject({ codigo: 503 });
    expect([...r.contadores.values()]).toEqual([1]);
  });
  test('capacidad contractual32 contadores no se convierte en contador por nonce', async () => {
    const r = new ReservaAeadDoble();
    for (let v = 1; v <= 8; v++) for (const dominio of ['PREAUTH', 'DESAFIO_MFA', 'SESION', 'sobre-totp'] as const)
      await r.reservarConfirmada({ claveReferencia: 'fixture', claveVersion: `v${v}`, dominio }, 1);
    expect(r.contadores.size).toBe(32);
    await expect(r.reservarConfirmada({ claveReferencia: 'fixture', claveVersion: 'v9', dominio: 'PREAUTH' }, 1)).rejects.toThrow();
  });
});

describe('B1-a casos reales, UOW/admisión DOBLES', () => {
  test('reuse recupera mismo par/TTL sin emisión/sellado ni actividad', async () => {
    const e = fixture(); const p = await e.pre(); e.unidad.avanzar(1000);
    const total = [...e.reservas.contadores.values()];
    const repetido = await e.casos.prepararPreauth(e.c, p.browser); let csrf = '', cookie = '';
    repetido.consumirTransporte(m => { csrf = m.csrf!; cookie = m.preauth!; });
    expect(csrf).toBe(p.csrf); expect(cookie).toBe(p.browser); expect(repetido.respuesta.expiraEn).toBe(p.entrega.respuesta.expiraEn);
    expect([...e.reservas.contadores.values()]).toEqual(total);
    expect(e.deps.admision!.reservarEmision).toHaveBeenCalledTimes(1); expect(e.unidad.estado.diario).toHaveLength(2);
  });
  test('HMAC recuperado inconsistente no entrega token ni hace segundo intento de diario', async () => {
    const e = fixture(); const p = await e.pre(); const fila = [...e.unidad.estado.contextos.values()][0]!;
    e.unidad.estado.contextos.set(fila.referenciaInterna, { ...fila, csrfResumen: await e.crypto.resumir(token, 'CSRF') });
    const spy = jest.spyOn(e.unidad, 'ejecutar');
    await expect(e.casos.prepararPreauth(e.c, p.browser)).rejects.toMatchObject({ codigo: 503 }); expect(spy).toHaveBeenCalledTimes(1);
  });
  test('rotar clave activa no olvida cookie ni presupuesto de fallos en anillo conocido', async () => {
    const e = fixture(); const p = await e.pre();
    await expect(e.casos.iniciarPassword(e.c, p.browser, p.csrf, { identificador: 'operador@sintetico.invalid', contrasena: 'incorrecta' })).rejects.toMatchObject({ codigo: 401 });
    const activa = { referencia: 'fixture', version: 'v2' };
    const crypto = new CriptografiaSeguridadGlobal({ activa, claves: [...anillo.claves, { ...activa, material: Buffer.alloc(32, 8) }] }, e.reservas);
    const casos = new SeguridadOperacionGlobal({ ...e.deps, primitivas: crypto });
    const reuse = await casos.prepararPreauth(e.c, p.browser); let csrf = ''; reuse.consumirTransporte(m => { csrf = m.csrf!; }); expect(csrf).toBe(p.csrf);
    await expect(casos.iniciarPassword(e.c, p.browser, p.csrf, { identificador: 'operador@sintetico.invalid', contrasena: 'password-sintetico' })).rejects.toMatchObject({ codigo: 429 });
    expect(e.unidad.estado.contextos.size).toBe(1); expect(e.password.comparar).toHaveBeenCalledTimes(1);
  });
  test.each(['basura', Buffer.alloc(32, 1).toString('base64url')])('cookie inválida/desconocida401 sin bootstrap %s', async cookie => {
    const e = fixture(); await expect(e.casos.prepararPreauth(e.c, cookie)).rejects.toMatchObject({ codigo: 401, borrarPreauth: true });
    expect(e.unidad.estado.contextos.size).toBe(0); expect(e.reservas.contadores.size).toBe(0);
    await e.pre(); expect(e.unidad.estado.contextos.size).toBe(1);
  });
  test('padre consumido mantiene desafío5min propios después de TTL padre; GET no revela hijo', async () => {
    const e = fixture(); await e.init(); const p = await e.pre(); e.unidad.avanzar(299000); const d = await e.desafio(p);
    e.unidad.avanzar(2000);
    await expect(e.casos.prepararPreauth(e.c, p.browser)).rejects.toMatchObject({ codigo: 401, borrarPreauth: false });
    await expect(e.mfa(d)).resolves.toBeDefined();
    expect(e.unidad.estado.contextos.size).toBe(1); expect(e.unidad.estado.sesiones.size).toBe(1);
  });
  test('cuatro fallos + quinta TOTP válida completa, CSRF sesión estable y polling no extiende idle', async () => {
    const e = fixture(); await e.init(); const d = await e.desafio();
    for (let i = 0; i < 4; i++) { await expect(e.mfa(d, '000000')).rejects.toMatchObject({ codigo: 401 }); e.unidad.avanzar(1000 * 2 ** i); }
    const aceptada = await e.mfa(d); let id = ''; aceptada.consumirTransporte(m => { id = m.sesion!; });
    const cred = { clase: 'SESION_OPACA_OPERACION' as const, identificador: id };
    const inicial = await e.casos.validarSesion(e.c, cred); const s = [...e.unidad.estado.sesiones.values()][0]!;
    e.unidad.avanzar(10000); expect((await e.casos.validarSesion(e.c, cred)).csrfToken).toBe(inicial.csrfToken);
    expect([...e.unidad.estado.sesiones.values()][0]!.ultimaActividadValidaEn).toEqual(s.ultimaActividadValidaEn);
    await e.casos.salir(e.c, cred, inicial.csrfToken); await expect(e.casos.validarSesion(e.c, cred)).rejects.toMatchObject({ codigo: 401 });
  });
  test('quinto fallo invalida, atraso rechaza sin dormir ni desplazar plazo', async () => {
    const e = fixture(); await e.init(); const d = await e.desafio();
    for (let i = 0; i < 5; i++) {
      await expect(e.mfa(d, '000000')).rejects.toMatchObject({ codigo: 401 });
      if (i < 4) { const before = structuredClone(e.unidad.estado.limites); await expect(e.mfa(d)).rejects.toMatchObject({ codigo: 429, reintentarEnSegundos: 2 ** i }); expect(e.unidad.estado.limites).toEqual(before); }
      e.unidad.avanzar(1000 * 2 ** i);
    }
    expect([...e.unidad.estado.desafios.values()][0]!.intentos).toBe(5);
    await expect(e.mfa(d)).rejects.toMatchObject({ codigo: 401 }); expect(e.unidad.estado.sesiones.size).toBe(0);
  });
  test('shape/CSRF no gastan fallos y nunca invocan TOTP/password', async () => {
    const e = fixture(); await e.init(); const d = await e.desafio();
    const abrir = jest.spyOn(e.crypto, 'abrirFactor'); e.password.comparar.mockClear();
    await expect(e.casos.verificarMfa(e.c, d.browser, 'basura', { desafioId: d.id, respuestaMfa: '123456' })).rejects.toMatchObject({ codigo: 403 });
    await expect(e.casos.verificarMfa(e.c, d.browser, d.csrfMfa, { desafioId: d.id, respuestaMfa: '１２３４５６' })).rejects.toMatchObject({ codigo: 400 });
    expect(e.unidad.estado.limites.size).toBe(0); expect([...e.unidad.estado.desafios.values()][0]!.intentos).toBe(0);
    expect(abrir).not.toHaveBeenCalled(); expect(e.password.comparar).not.toHaveBeenCalled();
  });
  test('password73B jamás se compara ni trunca; login corto válido no recibe mínimo15 retrospectivo', async () => {
    const e = fixture(); const p = await e.pre();
    await expect(e.casos.iniciarPassword(e.c, p.browser, p.csrf, { identificador: 'operador@sintetico.invalid', contrasena: 'x'.repeat(73) })).rejects.toMatchObject({ codigo: 400 });
    expect(e.password.comparar).not.toHaveBeenCalled();
    await expect(e.casos.iniciarPassword(e.c, p.browser, p.csrf, { identificador: 'operador@sintetico.invalid', contrasena: 'x' })).rejects.toMatchObject({ codigo: 401 });
    expect(e.password.comparar).toHaveBeenCalledTimes(1);
  });
  test('password y MFA comparten referencia servidor, no alias ni presupuesto nuevo', async () => {
    const e = fixture(); await e.init(); const p = await e.pre();
    await expect(e.casos.iniciarPassword(e.c, p.browser, p.csrf, { identificador: 'operador@sintetico.invalid', contrasena: 'incorrecta' })).rejects.toMatchObject({ codigo: 401 });
    e.unidad.avanzar(1000); const d = await e.desafio(p);
    await expect(e.mfa(d, '000000')).rejects.toMatchObject({ codigo: 401 });
    expect(e.unidad.estado.limites.size).toBe(2); expect([...e.unidad.estado.limites.values()].map(r => r.ocurrenciasEn.length)).toEqual([2, 2]);
  });
  test('quinta válida no evade presupuesto compartido agotado por password anterior', async () => {
    const e = fixture(); await e.init(); const p = await e.pre();
    await expect(e.casos.iniciarPassword(e.c, p.browser, p.csrf, { identificador: 'operador@sintetico.invalid', contrasena: 'incorrecta' })).rejects.toMatchObject({ codigo: 401 });
    e.unidad.avanzar(1000); const d = await e.desafio(p);
    for (let i = 0; i < 4; i++) { await expect(e.mfa(d, '000000')).rejects.toMatchObject({ codigo: 401 }); e.unidad.avanzar(2000 * 2 ** i); }
    await expect(e.mfa(d)).rejects.toMatchObject({ codigo: 429 });
    expect([...e.unidad.estado.desafios.values()][0]!.intentos).toBe(4); expect(e.unidad.estado.sesiones.size).toBe(0);
  });
  test('TOTP real no se reutiliza entre desafíos; siguiente paso sí tras gates', async () => {
    const e = fixture(); await e.init(); const primero = await e.desafio(); await e.mfa(primero);
    const segundo = await e.desafio(); await expect(e.mfa(segundo)).rejects.toMatchObject({ codigo: 401 });
    expect(e.unidad.estado.sesiones.size).toBe(1); e.unidad.avanzar(30000);
    await expect(e.mfa(segundo)).resolves.toBeDefined(); expect(e.unidad.estado.sesiones.size).toBe(2);
  });
  test('inputs desconocidos usan único bucket y dummy bajo presupuesto', async () => {
    const e = fixture(); const p = await e.pre();
    for (const [i, id] of ['desconocido1', 'desconocido2'].entries()) {
      if (i) e.unidad.avanzar(1000);
      await expect(e.casos.iniciarPassword(e.c, p.browser, p.csrf, { identificador: id, contrasena: 'incorrecta' })).rejects.toMatchObject({ codigo: 401 });
    }
    expect(e.password.comparar).toHaveBeenCalledTimes(2);
    expect(e.password.comparar.mock.calls.every(c => c[1] === e.deps.dummyPasswordHash)).toBe(true);
    expect(e.unidad.estado.limites.size).toBe(2);
  });
  test('marca monotónica elige máximo coincidente y rechaza futuro ya aceptado, sin array paralelo', async () => {
    const e = escenario(); const paso = Math.floor(e.unidad.ahora.getTime() / 30000);
    e.totp.pasosCoincidentes.mockImplementation(async () => [paso - 1, paso, paso + 1]);
    const d = await e.desafio(); await e.casos.verificarMfa(e.c, d.preauth, d.csrfMfa, { desafioId: d.desafioId, respuestaMfa: '123456' });
    const f = e.unidad.estado.factores.get('operador-prueba')!; expect(f.ultimoPasoAceptado).toBe(paso + 1); expect(f).not.toHaveProperty('pasosConsumidos');
    const nuevo = await e.desafio(); await expect(e.casos.verificarMfa(e.c, nuevo.preauth, nuevo.csrfMfa, { desafioId: nuevo.desafioId, respuestaMfa: '123456' })).rejects.toMatchObject({ codigo: 401 });
  });
  test('dos verificaciones concurrentes consumen una sola marca/sesión en UOW doble', async () => {
    const e = fixture(); await e.init(); const d = await e.desafio(); const r = await Promise.allSettled([e.mfa(d), e.mfa(d)]);
    expect(r.filter(v => v.status === 'fulfilled')).toHaveLength(1); expect(e.unidad.estado.sesiones.size).toBe(1);
  });
  test('CAS de marca perdido después de verificar no acepta ni reintenta', async () => {
    const e = fixture(); await e.init(); const d = await e.desafio();
    e.unidad.antesConfirmar = () => { const f = e.unidad.estado.factores.get('operador-prueba')!; e.unidad.estado.factores.set('operador-prueba', { ...f, ultimoPasoAceptado: 1 }); };
    await expect(e.mfa(d)).rejects.toMatchObject({ codigo: 503 }); expect(e.unidad.bloqueada).toBe(true); expect(e.unidad.estado.sesiones.size).toBe(0);
  });
  test('fallo diario/commit no entrega, rollback NO finge quema y no segunda escritura503', async () => {
    const e = fixture(); await e.init(); const d = await e.desafio(); e.unidad.fallarCommit = true;
    const spy = jest.spyOn(e.unidad, 'ejecutar'); await expect(e.mfa(d)).rejects.toMatchObject({ codigo: 503 });
    expect(spy).toHaveBeenCalledTimes(1); expect(e.unidad.estado.factores.get('operador-prueba')!.ultimoPasoAceptado).toBeNull();
    e.unidad.fallarCommit = false; await expect(e.mfa(d)).rejects.toMatchObject({ codigo: 503 }); expect(e.unidad.estado.sesiones.size).toBe(0);
    expect(spy).toHaveBeenCalledTimes(1); // Gate compartido tampoco permite otra reserva/T2.
  });
  test('sin admisión implementada ningún core/T1 criptográfico ni fallback workspace', async () => {
    const e = fixture(); const spy = jest.spyOn(e.unidad, 'ejecutar');
    const casos = new SeguridadOperacionGlobal({ ...e.deps, primitivas: e.crypto, admision: undefined });
    await expect(casos.prepararPreauth(e.c)).rejects.toMatchObject({ codigo: 503 }); expect(spy).not.toHaveBeenCalled(); expect(e.reservas.contadores.size).toBe(0);
    expect(() => exigirPersistenciaAuthB1()).toThrow();
  });
  test('cuota conocida429 no inicia T1/T2; ACK conocido de admisión posterior no exige reconciliación', async () => {
    const e = fixture(); const admitir = jest.fn<Promise<void>, []>();
    admitir.mockRejectedValueOnce(new ErrorSeguridadGlobal(429, 1)).mockResolvedValue();
    const casos = new SeguridadOperacionGlobal({ ...e.deps, primitivas: e.crypto, admision: { ...e.deps.admision!, admitirSolicitud: admitir } });
    const tx = jest.spyOn(e.unidad, 'ejecutar');
    await expect(casos.prepararPreauth(e.c)).rejects.toMatchObject({ codigo: 429, reintentarEnSegundos: 1 });
    expect(tx).not.toHaveBeenCalled(); expect(e.reservas.contadores.size).toBe(0); expect(e.unidad.bloqueada).toBe(false);
    await expect(casos.prepararPreauth(e.c)).resolves.toBeDefined(); // No certifica que exista admisión persistente.
  });
  test('adaptador Prisma legacy falla antes de TX/claim; no simula watermark desde array', async () => {
    const e = escenarioPrisma(); const tx = jest.spyOn(e.db, '$transaction'); const gate = jest.spyOn(e.barrera, 'adquirir');
    await expect(e.preauth()).rejects.toMatchObject({ codigo: 503 }); expect(tx).not.toHaveBeenCalled(); expect(gate).not.toHaveBeenCalled();
  });
});

describe('B1-a parser puro/bytes sin servidor HTTP', () => {
  test.each(['{"identificador":"a","contrasena":"b","identificador":"c"}', '{"identificador":"a","contrasena":"b","\\u0069dentificador":"c"}', '{"identificador":"a","contrasena":{}}', '{"identificador":"a","contrasena":"b",}', '["a"]', '\ufeff{"identificador":"a","contrasena":"b"}', '{"identificador":"\\ud800","contrasena":"b"}', '{"identificador":"a","contrasena":"b","__proto__":"c"}'])('rechaza JSON lexical inválido sin input reflejado %s', v => {
    expect(() => parsearAuthGlobal(bytes(v), ['identificador', 'contrasena'])).toThrow('Solicitud no autorizada');
  });
  test('escapes legítimos, UTF8 inválido y body8192/8193bytes', () => {
    expect(parsearAuthGlobal(bytes(JSON.stringify({ identificador: 'a"b', contrasena: 'x\\y' })), ['identificador', 'contrasena'])).toEqual({ identificador: 'a"b', contrasena: 'x\\y' });
    expect(() => parsearAuthGlobal(Uint8Array.from([0xc0, 0xaf]), ['a'])).toThrow();
    const pref = '{"a":"'; const suf = '"}';
    expect(parsearAuthGlobal(bytes(pref + 'x'.repeat(8192 - pref.length - suf.length) + suf), ['a']).a).toHaveLength(8184);
    expect(() => parsearAuthGlobal(bytes(pref + 'x'.repeat(8193 - pref.length - suf.length) + suf), ['a'])).toThrow();
  });
  test('codepoints/72B sin truncar, alta15 no retrospectiva, identificador exacto/escalar', () => {
    expect(passwordGlobalValido('a', false)).toBe(true); expect(passwordGlobalValido('a', true)).toBe(false);
    expect(passwordGlobalValido('😀'.repeat(15), true)).toBe(true); expect(passwordGlobalValido('😀'.repeat(19), true)).toBe(false);
    expect(passwordGlobalValido('x'.repeat(72))).toBe(true); expect(passwordGlobalValido('x'.repeat(73))).toBe(false);
    expect(identificadorGlobalValido('é'.repeat(128))).toBe(true); expect(identificadorGlobalValido('😀'.repeat(65))).toBe(false);
    expect(identificadorGlobalValido('a\u0080')).toBe(false); expect(identificadorGlobalValido('\ud800')).toBe(false);
    expect(InicioHttpGlobalDto.leer({ identificador: ' A ', contrasena: 'x' }, 512)).toEqual({ identificador: ' A ', contrasena: 'x' });
    expect(() => InicioHttpGlobalDto.leer({ identificador: 'a', contrasena: 'x'.repeat(73) }, 512)).toThrow();
  });
  test('43 canónico32B; header128ASCII no autoriza44/128 ni padding/bits libres', () => {
    expect(tokenGlobalCanonico(token)).toBe(true); expect(csrfGlobalValido(token)).toBe(true);
    for (const t of [token + '=', token + 'a', 'a'.repeat(128), token.slice(0, -1) + 'B', 'é'.repeat(43), ' '.repeat(43)]) expect(csrfGlobalValido(t)).toBe(false);
    expect(() => MfaHttpGlobalDto.leer({ desafioId: token, respuestaMfa: '１２３４５６' }, 512)).toThrow();
  });
  test.each(['application/json; charset=latin1', 'application/json; charset=utf-8; charset=utf-8', 'text/json', 'application/json;foo=bar'])('content type estricto %s', v => expect(contentTypeAuthGlobal(v)).toBe(false));
  test('raw duplicates/framing/target/headers/cookie y contentEncoding', () => {
    const req = (rawHeaders: string[], headers: Request['headers'] = {}, originalUrl = '/api/v1/operacion/sesion') => ({ rawHeaders, headers, originalUrl, method: 'GET' });
    expect(() => verifierEnteteAuthGlobal(req(['Host', 'localhost:8443']))).not.toThrow();
    for (const r of [req(['Cookie', 'x=y', 'cookie', 'a=b']), req([], { 'content-length': '1', 'transfer-encoding': 'chunked' }), req([], { 'content-encoding': 'identity' }), req([], {}, 'x'.repeat(2049)), req(['Cookie', 'x'.repeat(4097)]), req(['X', 'x'.repeat(16384)]), req(Array.from({ length: 65 }, (_, i) => [`x-${i}`, 'v']).flat())]) expect(() => verifierEnteteAuthGlobal(r)).toThrow();
  });
  test('cookie malformada con whitespace en nombre no se trata como ausente', () => {
    const cookies = new CookieHttpGlobal(512);
    for (const cookie of [`${COOKIE_PREAUTH_GLOBAL} =${token}`, `${COOKIE_PREAUTH_GLOBAL}=${token}; ${COOKIE_PREAUTH_GLOBAL}=${token}`])
      expect(() => cookies.leer({ headers: { cookie }, rawHeaders: ['Cookie', cookie] }, COOKIE_PREAUTH_GLOBAL)).toThrow();
    expect(cookies.leer({ headers: { cookie: `${COOKIE_PREAUTH_GLOBAL}=${token}` }, rawHeaders: ['Cookie', `${COOKIE_PREAUTH_GLOBAL}=${token}`] }, COOKIE_PREAUTH_GLOBAL)).toBe(token);
  });
  test('IP peer canónica comparte IPv4-mapped y rechaza zona/texto/XFF sin atribución', () => {
    expect(normalizarIpAuthGlobal('::ffff:192.0.2.1')).toBe('192.0.2.1');
    expect(normalizarIpAuthGlobal('::ffff:c000:201')).toBe('192.0.2.1');
    expect(normalizarIpAuthGlobal('2001:0DB8:0000:0000:0000:0000:0000:0001')).toBe('2001:db8::1');
    for (const ip of ['fe80::1%eth0', '192.0.2.1, 192.0.2.2', 'texto', '']) expect(() => normalizarIpAuthGlobal(ip)).toThrow();
  });
});

describe('B1-a cuotas/presupuesto puros: NO persistencia acreditada', () => {
  test.each([[30, 60000], [120, 60000], [10, 300000], [5, 300000], [60, 60000]])('cuota%s/%sms recuperable y sin deadline pushing', (max, periodo) => {
    const eventos = Array.from({ length: max }, () => new Date(1000));
    expect(evaluarCuotaGlobal(eventos, new Date(1001), periodo, max).retryAfter).toBe(Math.ceil((periodo - 1) / 1000));
    for (let i = 0; i < 1000; i++) expect(evaluarCuotaGlobal(eventos, new Date(1002), periodo, max).retryAfter).not.toBeNull();
    expect(eventos).toHaveLength(max); expect(evaluarCuotaGlobal(eventos, new Date(1000 + periodo), periodo, max).retryAfter).toBeNull();
  });
  test('ventana abierta izquierda/cerrada derecha, RetryAfterceil mínimo1, futuro falla', () => {
    expect(evaluarCuotaGlobal([new Date(1000)], new Date(60999), 60000, 1).retryAfter).toBe(1);
    expect(evaluarCuotaGlobal([new Date(1000)], new Date(61000), 60000, 1).vigentes).toEqual([]);
    expect(() => evaluarCuotaGlobal([new Date(1001)], new Date(1000), 60000, 1)).toThrow();
  });
  test('seis categorías cerradas uint64 saturante, no claves de inputs', () => {
    let counts: ConteosRechazoGlobal = [0n, 0n, 0n, 0n, 0n, 0n];
    for (const categoria of CATEGORIAS_RECHAZO_GLOBAL) counts = contarRechazoGlobal(counts, categoria);
    expect(counts).toEqual([1n, 1n, 1n, 1n, 1n, 1n]);
    expect(contarRechazoGlobal([(1n << 64n) - 1n, 0n, 0n, 0n, 0n, 0n], 'TRANSPORTE_ORIGEN')[0]).toBe((1n << 64n) - 1n);
  });
  test('100000rows/256MiB reserva16/64KiB de cierre; sin purga inventada', () => {
    expect(margenDiarioGlobal(99983, 0, 1, 2048)).toBe(true); expect(margenDiarioGlobal(99984, 0, 1, 1)).toBe(false);
    expect(margenDiarioGlobal(99984, 0, 16, 65536, true)).toBe(true);
    expect(margenDiarioGlobal(0, 256 * 1024 * 1024 - 65536, 1, 1)).toBe(false);
    expect(margenDiarioGlobal(0, 256 * 1024 * 1024, 1, 1, true)).toBe(false);
  });
  test('runner NO_OP/plan declaran incompatible sin cargar artefactos/secretos/runtime', async () => {
    const runner = jest.requireActual<{ main(args: string[]): Promise<{ status: string; runImplementado: boolean }> }>('../../scripts/global-pg-local-runner.cjs');
    expect(await runner.main([])).toMatchObject({ status: 'NO_OP', runImplementado: false });
    expect(await runner.main(['plan'])).toMatchObject({ status: 'OFFLINE_NO_DB', runImplementado: true }); // Preparación, no habilitación B1.
  });
});
