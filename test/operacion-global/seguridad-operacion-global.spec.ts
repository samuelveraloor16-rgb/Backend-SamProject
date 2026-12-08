import { SeguridadOperacionGlobal, type CredencialSesionGlobal, type DependenciasSeguridadGlobal } from '../../src/aplicacion/operacion-global/seguridad-operacion-global';
import { AutorizacionPrivadaConsultasGlobal } from '../../src/infraestructura/operacion-global/autorizacion-consultas-global';
import type { TransaccionSeguridadGlobal } from '../../src/dominio/puertos/seguridad-operacion-global.port';
import { escenario, politicaPrueba } from './dobles-seguridad-global';

const capacidad = 'plataforma:resumen:leer' as const;
const entradaPassword = { identificador: 'operador@sintetico.invalid', contrasena: 'password-sintetico' };
type Escenario = ReturnType<typeof escenario>;
const mfa = (e: Escenario, d: Awaited<ReturnType<Escenario['desafio']>>, codigo = '123456', anterior?: CredencialSesionGlobal) =>
  e.casos.verificarMfa(e.c, d.preauth, d.csrfMfa, { desafioId: d.desafioId, respuestaMfa: codigo }, anterior);
function barrera() {
  let resolver!: () => void;
  const promesa = new Promise<void>(r => { resolver = r; });
  return { promesa, resolver };
}

describe('Autenticación global PRIVADA — casos reales sobre puertos DOBLES', () => {
  it('excepción GET solo preauth: ausencia de Origin sin evidencia interna falla, evidencia nunca habilita POST', async () => {
    const e = escenario();
    const c = { ...e.c, origen: null };
    await expect(e.casos.prepararPreauth(c)).rejects.toMatchObject({ codigo: 403 });
    expect(e.unidad.estado.contextos.size).toBe(0);
    const verificado = { ...c, origenGetVerificado: 'https://operacion.invalid' };
    const p = await e.casos.prepararPreauth(verificado);
    let preauth = '', csrf = ''; p.consumirTransporte(m => { preauth = m.preauth!; csrf = m.csrf!; });
    expect(e.unidad.estado.sesiones.size).toBe(0);
    await expect(e.casos.iniciarPassword(verificado, preauth, csrf, entradaPassword)).rejects.toMatchObject({ codigo: 403 });
    await expect(e.casos.verificarMfa(verificado, preauth, csrf, { desafioId: 'x'.repeat(43), respuestaMfa: '123456' })).rejects.toMatchObject({ codigo: 403 });
    expect(e.password.comparar).not.toHaveBeenCalled(); expect(e.totp.pasosCoincidentes).not.toHaveBeenCalled();
    await expect(e.casos.prepararPreauth({ ...verificado, origen: 'null' })).rejects.toMatchObject({ codigo: 403 });
    await expect(e.casos.prepararPreauth({ ...verificado, fetchSite: 'same-site' })).rejects.toMatchObject({ codigo: 403 });
    await expect(e.casos.prepararPreauth({ ...verificado, origenGetVerificado: 'https://ajeno.invalid' })).rejects.toMatchObject({ codigo: 403 });
  });
  it('password solo emite desafío sin operador, sesión ni autoridad; material de transporte un uso', async () => {
    const e = escenario(); const d = await e.desafio();
    expect(d.inicio.respuesta).toEqual({ desafioId: expect.any(String), expiraEn: new Date(e.unidad.ahora.getTime() + 300000).toISOString(), metodoMfa: 'TOTP', opcionesMfa: {} });
    expect(e.unidad.estado.sesiones.size).toBe(0);
    expect(JSON.stringify(d.inicio)).not.toMatch(/operador|capacidad|password|csrf|preauth/);
    expect(() => d.inicio.consumirTransporte(() => undefined)).toThrow('Entrega ya consumida');
    const leer = jest.fn();
    await expect(e.casos.autorizarLectura(e.c, { clase: 'SESION_OPACA_OPERACION', identificador: d.preauth }, capacidad, leer)).rejects.toMatchObject({ codigo: 401 });
    expect(leer).not.toHaveBeenCalled();
    const estado = JSON.stringify(e.unidad.estado.diario);
    expect(estado).not.toContain(d.preauth); expect(estado).not.toContain(d.desafioId);
  });

  it.each(['password', 'desconocido', 'hash-cost-incorrecto', 'grant-ausente', 'factor-ausente'] as const)('inicio %s falla genérico sin desafío ni sesión', async caso => {
    const e = escenario(); const p = await e.preauth();
    const entrada = { ...entradaPassword };
    if (caso === 'password') entrada.contrasena = 'incorrecto';
    if (caso === 'desconocido') entrada.identificador = 'desconocido@synthetic.invalid';
    if (caso === 'hash-cost-incorrecto') {
      const o = e.unidad.estado.operadores.get('operador-prueba')!;
      e.unidad.estado.operadores.set(o.referencia, { ...o, passwordHash: '$2b$10$no-admisible' });
    }
    if (caso === 'grant-ausente') e.unidad.estado.concesiones.clear();
    if (caso === 'factor-ausente') e.unidad.estado.factores.clear();
    await expect(e.casos.iniciarPassword(e.c, p.preauth, p.csrf, entrada)).rejects.toMatchObject({ codigo: 401, message: 'Solicitud no autorizada' });
    expect(e.unidad.estado.desafios.size).toBe(0); expect(e.unidad.estado.sesiones.size).toBe(0);
    expect(e.unidad.estado.diario.at(-1)).toMatchObject({ operacion: 'INICIO', codigo: 401 });
  });

  it.each(['origin-null', 'origin-ausente', 'origin-otro', 'fetch', 'tls', 'csrf', 'preauth-cruzado'] as const)('inicio %s rechaza antes de comparar password/contar fallos', async caso => {
    const e = escenario(); const p = await e.preauth();
    const c = { ...e.c };
    if (caso === 'origin-null') c.origen = 'null';
    if (caso === 'origin-ausente') c.origen = null;
    if (caso === 'origin-otro') c.origen = 'https://otro.invalid';
    if (caso === 'fetch') c.fetchSite = 'cross-site';
    if (caso === 'tls') c.tlsVerificado = false;
    await expect(e.casos.iniciarPassword(c, caso === 'preauth-cruzado' ? 'otra-cookie' : p.preauth, caso === 'csrf' ? 'csrf-invalido' : p.csrf, entradaPassword)).rejects.toMatchObject({ codigo: 403 });
    expect(e.password.comparar).not.toHaveBeenCalled();
    expect([...e.unidad.estado.limites.values()].filter(l => l.clase === 'IDENTIFICADOR')).toHaveLength(0);
  });

  it('extras/símbolos/prototipo en payload no conceden roles ni capacidades', async () => {
    const e = escenario(); const p = await e.preauth();
    for (const entrada of [{ ...entradaPassword, capacidades: [capacidad] }, { ...entradaPassword, [Symbol('rol')]: 'ADMIN' }, Object.assign(Object.create({ rol: 'ADMIN' }), entradaPassword)]) {
      await expect(e.casos.iniciarPassword(e.c, p.preauth, p.csrf, entrada)).rejects.toMatchObject({ codigo: 400 });
    }
    expect(e.password.comparar).not.toHaveBeenCalled();
  });

  it('cinco fallos/15min y atraso se conservan entre contextos por identificador y origen', async () => {
    const e = escenario();
    for (let i = 0; i < 5; i++) {
      const p = await e.preauth();
      await expect(e.casos.iniciarPassword(e.c, p.preauth, p.csrf, { ...entradaPassword, contrasena: 'mal' })).rejects.toMatchObject({ codigo: 401 });
      await expect(e.casos.iniciarPassword(e.c, p.preauth, p.csrf, entradaPassword)).rejects.toMatchObject({ codigo: 429 });
      e.unidad.avanzar(30000);
    }
    const p = await e.preauth(); const llamadas = e.password.comparar.mock.calls.length;
    await expect(e.casos.iniciarPassword(e.c, p.preauth, p.csrf, { ...entradaPassword, identificador: 'otro-id' })).rejects.toMatchObject({ codigo: 429 });
    expect(e.password.comparar).toHaveBeenCalledTimes(llamadas);
    e.unidad.avanzar(900000);
    await expect(e.desafio()).resolves.toHaveProperty('desafioId'); // no bloqueo permanente
  });

  it('cinco intentos MFA agotan desafío sin renovar su TTL', async () => {
    const e = escenario(); const d = await e.desafio(); const expira = d.inicio.respuesta.expiraEn;
    for (let i = 0; i < 5; i++) {
      await expect(mfa(e, d, '000000')).rejects.toMatchObject({ codigo: 401 }); e.unidad.avanzar(30000);
    }
    await expect(mfa(e, d)).rejects.toMatchObject({ codigo: 401 });
    const registro = [...e.unidad.estado.desafios.values()][0]!;
    expect(registro.intentos).toBe(5); expect(registro.expiraEn.toISOString()).toBe(expira);
    expect(e.unidad.estado.sesiones.size).toBe(0);
  });

  it.each(['000000', '12345', '1234567', 'abcdef', ' 123456', '１２３４５６'])('TOTP inválido %s nunca crea sesión', async codigo => {
    const e = escenario(); const d = await e.desafio();
    const esperado = codigo === '000000' ? 401 : 400; // §11.5 shape precede verificador/fallos.
    await expect(mfa(e, d, codigo)).rejects.toMatchObject({ codigo: esperado });
    expect(e.unidad.estado.sesiones.size).toBe(0);
    expect(e.unidad.estado.diario.at(-1)).toMatchObject({ operacion: 'MFA', codigo: esperado });
  });

  it.each([-2, 2, NaN, 1.5])('paso fuera de ventana/incorrecto offset=%s falla cerrado', async offset => {
    const e = escenario(); const d = await e.desafio();
    e.totp.pasosCoincidentes.mockImplementation(async () => [Math.floor(e.unidad.ahora.getTime() / 30000) + offset]);
    await expect(mfa(e, d)).rejects.toMatchObject({ codigo: 401 });
  });

  it.each([-1, 0, 1])('acepta únicamente perfil TOTP ratificado, ventana offset=%s', async offset => {
    const e = escenario(); const d = await e.desafio();
    e.totp.pasosCoincidentes.mockImplementation(async () => [Math.floor(e.unidad.ahora.getTime() / 30000) + offset]);
    await expect(mfa(e, d)).resolves.toHaveProperty('respuesta.operador');
    expect(e.totp.pasosCoincidentes).toHaveBeenCalledWith(expect.objectContaining({ digitos: 6, pasoSegundos: 30, ventanaPasos: 1, ahora: e.unidad.ahora }));
  });

  it.each([299999, 300000])('desafío vence exactamente a5min: %s ms', async ms => {
    const e = escenario(); const d = await e.desafio(); e.unidad.avanzar(ms);
    if (ms < 300000) await expect(mfa(e, d)).resolves.toHaveProperty('respuesta.operador');
    else await expect(mfa(e, d)).rejects.toMatchObject({ codigo: 401 });
  });

  it('contexto preauth vence >=5min y no se reutiliza después de iniciar', async () => {
    const e = escenario(); const p = await e.preauth(); e.unidad.avanzar(300000);
    await expect(e.casos.iniciarPassword(e.c, p.preauth, p.csrf, entradaPassword)).rejects.toMatchObject({ codigo: 403 });
    const d = await e.desafio();
    await expect(e.casos.iniciarPassword(e.c, d.preauth, d.csrf, entradaPassword)).rejects.toMatchObject({ codigo: 403 });
  });

  it('MFA exige contexto y sincronizador propios, no cruza desafíos', async () => {
    const e = escenario(); const a = await e.desafio(); const b = await e.desafio();
    await expect(e.casos.verificarMfa(e.c, b.preauth, a.csrfMfa, { desafioId: a.desafioId, respuestaMfa: '123456' })).rejects.toMatchObject({ codigo: 403 });
    await expect(e.casos.verificarMfa(e.c, a.preauth, b.csrfMfa, { desafioId: a.desafioId, respuestaMfa: '123456' })).rejects.toMatchObject({ codigo: 403 });
    expect(e.totp.pasosCoincidentes).not.toHaveBeenCalled();
    expect([...e.unidad.estado.desafios.values()].every(d => d.intentos === 0)).toBe(true);
  });

  it('consumo atómico: dos MFA concurrentes del mismo desafío solo una sesión/diario de éxito', async () => {
    const e = escenario(); const d = await e.desafio();
    const resultados = await Promise.allSettled([mfa(e, d), mfa(e, d)]);
    expect(resultados.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(e.unidad.estado.sesiones.size).toBe(1);
    expect(e.unidad.estado.diario.filter(v => v.operacion === 'MFA' && v.codigo === 200)).toHaveLength(1);
    await expect(mfa(e, d)).rejects.toMatchObject({ codigo: 401 });
  });

  it('dos desafíos concurrentes no reutilizan un paso del mismo factor', async () => {
    const e = escenario(); const a = await e.desafio(); const b = await e.desafio();
    const resultados = await Promise.allSettled([mfa(e, a), mfa(e, b)]);
    expect(resultados.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(e.unidad.estado.factores.get('operador-prueba')!.ultimoPasoAceptado).not.toBeNull();
  });

  it.each(['operador', 'grant', 'factor', 'password-version', 'factor-version', 'grant-version'] as const)('revocación/cambio %s entre password y MFA impide sesión', async caso => {
    const e = escenario(); const d = await e.desafio();
    const o = e.unidad.estado.operadores.get('operador-prueba')!;
    const g = e.unidad.estado.concesiones.get(o.referencia)!; const f = e.unidad.estado.factores.get(o.referencia)!;
    if (caso === 'operador') e.unidad.estado.operadores.set(o.referencia, { ...o, revocadoEn: e.unidad.ahora });
    if (caso === 'grant') e.unidad.estado.concesiones.set(o.referencia, { ...g, revocadaEn: e.unidad.ahora });
    if (caso === 'factor') e.unidad.estado.factores.set(o.referencia, { ...f, revocadoEn: e.unidad.ahora });
    if (caso === 'password-version') e.unidad.estado.operadores.set(o.referencia, { ...o, credencialVersion: 2 });
    if (caso === 'factor-version') e.unidad.estado.factores.set(o.referencia, { ...f, version: 2 });
    if (caso === 'grant-version') e.unidad.estado.concesiones.set(o.referencia, { ...g, version: 2 });
    await expect(mfa(e, d)).rejects.toMatchObject({ codigo: 401 }); expect(e.unidad.estado.sesiones.size).toBe(0);
  });

  it('CAS de emisión revalida concesión aunque se revoque justo antes de confirmar', async () => {
    const e = escenario(); const d = await e.desafio();
    e.unidad.antesConfirmar = () => { const g = e.unidad.estado.concesiones.get('operador-prueba')!; e.unidad.estado.concesiones.set(g.referencia, { ...g, revocadaEn: e.unidad.ahora }); };
    await expect(mfa(e, d)).rejects.toMatchObject({ codigo: 401 }); expect(e.unidad.estado.sesiones.size).toBe(0);
  });

  it.each(['diario', 'commit'] as const)('fallo %s durante MFA nunca entrega éxito; gate cerrado sin quema ficticia de rollback', async fallo => {
    const e = escenario(); const d = await e.desafio();
    e.unidad.fallarAuditoria = fallo === 'diario'; e.unidad.fallarCommit = fallo === 'commit';
    await expect(mfa(e, d)).rejects.toMatchObject({ codigo: 503 });
    expect(e.unidad.estado.sesiones.size).toBe(0);
    expect(e.unidad.estado.factores.get('operador-prueba')!.ultimoPasoAceptado).toBeNull(); // rollback + gate cerrado, no quema ficticia.
    expect([...e.unidad.estado.desafios.values()][0]!.identificadorResumen).not.toBeNull();
    expect(e.unidad.bloqueada).toBe(true);
    e.unidad.fallarAuditoria = false; e.unidad.fallarCommit = false;
    await expect(mfa(e, d)).rejects.toMatchObject({ codigo: 503 });
  });

  it('rotación tras MFA invalida sesión/CSRF anteriores y no almacena identificadores claros', async () => {
    const e = escenario(); const a = await e.login(); e.unidad.avanzar(30000);
    const b = await e.login(a.credencial);
    expect(b.credencial.identificador).not.toBe(a.credencial.identificador);
    await expect(e.casos.validarSesion(e.c, a.credencial)).rejects.toMatchObject({ codigo: 401 });
    const filas = [...e.unidad.estado.sesiones.values()];
    expect(filas.find(s => s.revocadaEn)).toMatchObject({ identificadorResumen: null, csrfResumen: null, csrfProtegido: null });
    const persistible = JSON.stringify(filas);
    expect(persistible).not.toContain(a.credencial.identificador); expect(persistible).not.toContain(b.credencial.identificador);
    expect(JSON.stringify(b.entrega)).not.toContain(b.credencial.identificador);
  });

  it('no rota ni revoca una sesión de otro operador ni token anterior desconocido', async () => {
    const e = escenario(); const a = await e.login();
    const s = [...e.unidad.estado.sesiones.values()][0]!;
    e.unidad.estado.sesiones.set(s.referenciaInterna, { ...s, operadorReferencia: 'otro-operador' });
    e.unidad.avanzar(30000); const d = await e.desafio();
    await expect(mfa(e, d, '123456', a.credencial)).rejects.toMatchObject({ codigo: 401 });
    await expect(mfa(e, d, '123456', { ...a.credencial, identificador: 'replayed-unknown' })).rejects.toMatchObject({ codigo: 401 });
    expect(e.unidad.estado.sesiones.get(s.referenciaInterna)!.revocadaEn).toBeNull();
  });

  it.each([899999, 900000])('sesión vence en borde inactividad %s, GET /sesion nunca refresca', async ms => {
    const e = escenario(); const a = await e.login(); const creada = e.unidad.ahora.getTime(); e.unidad.avanzar(ms);
    if (ms < 900000) await expect(e.casos.validarSesion(e.c, a.credencial)).resolves.toMatchObject({ mfaVerificada: true });
    else await expect(e.casos.validarSesion(e.c, a.credencial)).rejects.toMatchObject({ codigo: 401 });
    expect([...e.unidad.estado.sesiones.values()][0]!.ultimaActividadValidaEn.getTime()).toBe(creada);
  });

  it('actividad explícita verificada renueva idle pero jamás creación/expiración absoluta; borde>=1h', async () => {
    const e = escenario(); const a = await e.login(); const creada = e.unidad.ahora.getTime();
    e.actividad.verificar.mockResolvedValue(true);
    for (let i = 0; i < 5; i++) { e.unidad.avanzar(600000); await e.casos.autorizarLectura(e.c, a.credencial, capacidad, async () => 'minimizado', 'accion-servidor'); }
    const s = [...e.unidad.estado.sesiones.values()][0]!;
    expect(s.creadaEn.getTime()).toBe(creada); expect(s.expiraAbsolutaEn.getTime()).toBe(creada + 3600000);
    e.unidad.avanzar(599999); await expect(e.casos.validarSesion(e.c, a.credencial)).resolves.toHaveProperty('csrfToken');
    e.unidad.avanzar(1); await expect(e.casos.validarSesion(e.c, a.credencial)).rejects.toMatchObject({ codigo: 401 });
  });

  it('reloj autoritativo inválido o no verificable falla503 sin refresh ni datos', async () => {
    const e = escenario(); const a = await e.login(); const leer = jest.fn();
    e.unidad.ahora = new Date(NaN);
    await expect(e.casos.autorizarLectura(e.c, a.credencial, capacidad, leer)).rejects.toMatchObject({ codigo: 503 });
    e.unidad.fallarReloj = true;
    await expect(e.casos.validarSesion(e.c, a.credencial)).rejects.toMatchObject({ codigo: 503 }); expect(leer).not.toHaveBeenCalled();
  });

  it.each(['grant', 'factor', 'operador', 'sin-capacidad', 'sin-grant', 'mfa-no-confirmada', 'estado-desconocido', 'fecha-invalida'] as const)('cada lectura revalida %s antes de callback', async caso => {
    const e = escenario(); const a = await e.login(); const leer = jest.fn();
    const o = e.unidad.estado.operadores.get('operador-prueba')!; const g = e.unidad.estado.concesiones.get(o.referencia)!; const f = e.unidad.estado.factores.get(o.referencia)!;
    if (caso === 'grant') e.unidad.estado.concesiones.set(o.referencia, { ...g, revocadaEn: e.unidad.ahora });
    if (caso === 'factor') e.unidad.estado.factores.set(o.referencia, { ...f, revocadoEn: e.unidad.ahora });
    if (caso === 'operador') e.unidad.estado.operadores.set(o.referencia, { ...o, revocadoEn: e.unidad.ahora });
    if (caso === 'sin-capacidad') e.unidad.estado.concesiones.set(o.referencia, { ...g, capacidades: g.capacidades.filter(c => c !== capacidad) });
    if (caso === 'sin-grant') e.unidad.estado.concesiones.clear();
    if (caso === 'mfa-no-confirmada') e.unidad.estado.factores.set(o.referencia, { ...f, confirmadoEn: null });
    if (caso === 'estado-desconocido') e.unidad.estado.concesiones.set(o.referencia, { ...g, capacidades: ['*'] } as unknown as typeof g);
    if (caso === 'fecha-invalida') e.unidad.estado.factores.set(o.referencia, { ...f, confirmadoEn: new Date(NaN) });
    await expect(e.casos.autorizarLectura(e.c, a.credencial, capacidad, leer)).rejects.toMatchObject({ codigo: caso === 'sin-capacidad' ? 403 : 401 });
    expect(leer).not.toHaveBeenCalled();
  });

  it('JWT móvil/rol workspace, preauth, desafío y credenciales con extras nunca autentican global', async () => {
    const e = escenario(); const d = await e.desafio(); const leer = jest.fn();
    for (const credencial of [
      { clase: 'JWT_MOVIL', identificador: 'jwt', rol: 'ADMINISTRADOR' },
      { clase: 'SESION_OPACA_OPERACION', identificador: d.preauth },
      { clase: 'SESION_OPACA_OPERACION', identificador: d.desafioId },
      { clase: 'SESION_OPACA_OPERACION', identificador: 'otro', capacidades: [capacidad] },
    ]) await expect(e.casos.autorizarLectura(e.c, credencial as CredencialSesionGlobal, capacidad, leer)).rejects.toMatchObject({ codigo: 401 });
    expect(leer).not.toHaveBeenCalled();
  });

  it('logout exige contexto/origen y CSRF de esa sesión; errores no refrescan ni revocan', async () => {
    const e = escenario(); const a = await e.login(); const p = await e.preauth();
    await expect(e.casos.salir(e.c, a.credencial, p.csrf)).rejects.toMatchObject({ codigo: 403 });
    await expect(e.casos.salir({ ...e.c, origen: null }, a.credencial, a.csrfSesion)).rejects.toMatchObject({ codigo: 403 });
    await expect(e.casos.validarSesion(e.c, a.credencial)).resolves.toHaveProperty('csrfToken');
    await e.casos.salir(e.c, a.credencial, a.csrfSesion);
    await expect(e.casos.validarSesion(e.c, a.credencial)).rejects.toMatchObject({ codigo: 401 });
    await expect(e.casos.salir(e.c, a.credencial, a.csrfSesion)).rejects.toMatchObject({ codigo: 401 });
  });

  it('revocación administrativa independiente invalida grants/sesiones/desafíos y audita sin recuperación automática', async () => {
    const e = escenario(); const a = await e.login(); const d = await e.desafio();
    await expect(e.casos.revocar(e.c, 'sin-autoridad', 'operador-prueba')).rejects.toMatchObject({ codigo: 403 });
    await e.casos.revocar(e.c, 'acto-administrativo-verificado', 'operador-prueba');
    await expect(e.casos.validarSesion(e.c, a.credencial)).rejects.toMatchObject({ codigo: 401 });
    await expect(mfa(e, d)).rejects.toMatchObject({ codigo: 401 });
    expect(e.unidad.estado.diario.find(v => v.operacion === 'REVOCACION' && v.codigo === 204)?.actoCli).toMatchObject({ autorizacionReferencia: 'autorizacion-independiente-prueba' });
  });

  it('auditoría caída no retorna datos/éxito logout ni confirma revocación parcial', async () => {
    const e = escenario(); const a = await e.login(); e.unidad.fallarAuditoria = true;
    await expect(e.casos.autorizarLectura(e.c, a.credencial, capacidad, async () => 'NO_ENTREGAR')).rejects.toMatchObject({ codigo: 503 });
    await expect(e.casos.salir(e.c, a.credencial, a.csrfSesion)).rejects.toMatchObject({ codigo: 503 });
    await expect(e.casos.revocar(e.c, 'acto-administrativo-verificado', 'operador-prueba')).rejects.toMatchObject({ codigo: 503 });
    expect([...e.unidad.estado.sesiones.values()][0]!.revocadaEn).toBeNull();
    expect(e.unidad.estado.concesiones.get('operador-prueba')!.revocadaEn).toBeNull();
    e.unidad.fallarAuditoria = false;
    await expect(e.casos.validarSesion(e.c, a.credencial)).rejects.toMatchObject({ codigo: 503 }); // Sin reconciliación automática.
  });

  it('logout antes de lectura concurrente gana frontera UOW: callback no ejecutado', async () => {
    const e = escenario(); const a = await e.login(); const leer = jest.fn();
    const resultados = await Promise.allSettled([e.casos.salir(e.c, a.credencial, a.csrfSesion), e.casos.autorizarLectura(e.c, a.credencial, capacidad, leer)]);
    expect(resultados[0]!.status).toBe('fulfilled'); expect(resultados[1]!.status).toBe('rejected'); expect(leer).not.toHaveBeenCalled();
  });

  it('lectura ya en curso se serializa ANTES de logout; no promete retirar dato entregado', async () => {
    const e = escenario(); const a = await e.login(); const iniciada = barrera(); const terminar = barrera();
    const lectura = e.casos.autorizarLectura(e.c, a.credencial, capacidad, async () => { iniciada.resolver(); await terminar.promesa; return 'minimizado'; });
    await iniciada.promesa;
    const logout = e.casos.salir(e.c, a.credencial, a.csrfSesion); terminar.resolver();
    await expect(lectura).resolves.toBe('minimizado'); await logout;
    await expect(e.casos.validarSesion(e.c, a.credencial)).rejects.toMatchObject({ codigo: 401 });
  });

  it('50 lecturas/min agregadas por operador; 51 rechaza sin callback y sin renovar idle', async () => {
    const e = escenario(); const a = await e.login(); const leer = jest.fn(async () => null);
    for (let i = 0; i < 50; i++) await e.casos.autorizarLectura(e.c, a.credencial, i % 2 ? capacidad : 'plataforma:salud:leer', leer);
    await expect(e.casos.autorizarLectura(e.c, a.credencial, capacidad, leer)).rejects.toMatchObject({ codigo: 429, reintentarEnSegundos: 60 });
    expect(leer).toHaveBeenCalledTimes(50);
  });

  it('puertos/configuración propuestos obligatorios: ausencia y configuraciones inseguras no permiten instancia', () => {
    const e = escenario();
    for (const campo of ['unidad', 'primitivas', 'password', 'totp', 'politica', 'autoridadRevocacion', 'actividad'] as const) {
      expect(() => new SeguridadOperacionGlobal({ ...e.deps, [campo]: undefined } as unknown as DependenciasSeguridadGlobal)).toThrow('Seguridad no verificable');
    }
    for (const politica of [{ ...politicaPrueba(), origenExactoHttps: 'http://operacion.invalid' }, { ...politicaPrueba(), atrasoFalloMs: () => 0 }]) {
      expect(() => new SeguridadOperacionGlobal({ ...e.deps, politica })).toThrow('Seguridad no verificable');
    }
  });

  it('adaptador privado aporta vínculo real, audita categoría exacta y no serializa credencial', async () => {
    const e = escenario(); const a = await e.login();
    const adapter = new AutorizacionPrivadaConsultasGlobal(e.casos, e.c, a.credencial);
    const leer = jest.fn(async v => v);
    const vinculo = await adapter.conLecturaAutorizada('plataforma:usuarios:leer-mascarado', 'USUARIO', leer);
    expect(vinculo).toEqual({ operadorReferencia: 'operador-prueba', sesionReferencia: [...e.unidad.estado.sesiones.keys()][0] });
    expect(e.unidad.estado.diario.at(-1)?.ambito.categoria).toBe('USUARIO');
    expect(JSON.stringify(adapter)).toBe('{}');
    await expect(adapter.conLecturaAutorizada(capacidad, 'USUARIO', leer)).rejects.toMatchObject({ codigo: 503 });
    expect(leer).toHaveBeenCalledTimes(1);
  });

  it('dos inicios concurrentes consumen un único contexto preauth mediante CAS', async () => {
    const e = escenario(); const p = await e.preauth();
    const iniciar = () => e.casos.iniciarPassword(e.c, p.preauth, p.csrf, entradaPassword);
    const resultados = await Promise.allSettled([iniciar(), iniciar()]);
    expect(resultados.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(e.unidad.estado.desafios.size).toBe(1); expect(e.unidad.estado.sesiones.size).toBe(0);
  });

  it.each(['PREAUTH', 'INICIO'] as const)('fallo de diario en %s hace rollback de estado técnico, sin éxito parcial', async fase => {
    const e = escenario(); const p = fase === 'INICIO' ? await e.preauth() : null;
    e.unidad.fallarAuditoria = true;
    const trabajo = p ? e.casos.iniciarPassword(e.c, p.preauth, p.csrf, entradaPassword) : e.casos.prepararPreauth(e.c);
    await expect(trabajo).rejects.toMatchObject({ codigo: 503 });
    expect(e.unidad.estado.desafios.size).toBe(0); expect(e.unidad.estado.sesiones.size).toBe(0);
    if (p) expect([...e.unidad.estado.contextos.values()][0]!.consumidoEn).toBeNull();
    else expect(e.unidad.estado.contextos.size).toBe(0);
  });

  it('fallo de commit posterior a lectura no entrega datos ni cuota/actividad parcialmente confirmadas', async () => {
    const e = escenario(); const a = await e.login(); const anteriores = e.unidad.estado.diario.length;
    e.unidad.fallarCommit = true;
    await expect(e.casos.autorizarLectura(e.c, a.credencial, capacidad, async () => 'NO_ENTREGAR')).rejects.toMatchObject({ codigo: 503 });
    expect(e.unidad.estado.diario).toHaveLength(anteriores);
    expect([...e.unidad.estado.limites.values()].filter(r => r.clase === 'LECTURAS_OPERADOR')).toHaveLength(0);
  });

  it.each(['limite', 'intento', 'actividad'] as const)('fallo compare-and-swap %s falla cerrado y no autoriza éxito', async caso => {
    const e = escenario(); const a = await e.login(); e.unidad.avanzar(30000);
    const d = await e.desafio(); const leer = jest.fn(async () => 'NO_ENTREGAR');
    e.unidad.fallarCasLimite = caso === 'limite'; e.unidad.fallarCasIntento = caso === 'intento';
    e.unidad.fallarCasActividad = caso === 'actividad'; e.actividad.verificar.mockResolvedValue(true);
    const trabajo = caso === 'intento' ? mfa(e, d, '000000') : e.casos.autorizarLectura(e.c, a.credencial, capacidad, leer, 'accion-servidor');
    await expect(trabajo).rejects.toMatchObject({ codigo: 503 });
    if (caso === 'limite') expect(leer).not.toHaveBeenCalled();
    expect(e.unidad.estado.sesiones.size).toBe(1);
  });

  it.each(['SESION', 'LECTURA'] as const)('expiración durante append de auditoría impide entrega %s tras última revalidación', async operacion => {
    const e = escenario(); const a = await e.login();
    const ejecutar = e.unidad.ejecutar.bind(e.unidad);
    e.unidad.ejecutar = <T>(trabajo: (tx: TransaccionSeguridadGlobal) => Promise<T>) => ejecutar(tx => trabajo({ ...tx,
      auditoria: { anexar: async evento => {
        await tx.auditoria.anexar(evento);
        if (evento.operacion === operacion && evento.codigo === 200) e.unidad.avanzar(900000);
      } },
    }));
    const trabajo = operacion === 'SESION' ? e.casos.validarSesion(e.c, a.credencial) : e.casos.autorizarLectura(e.c, a.credencial, capacidad, async () => 'NO_ENTREGAR');
    await expect(trabajo).rejects.toMatchObject({ codigo: 401 });
    expect(e.unidad.estado.diario.at(-1)).toMatchObject({ operacion, codigo: 401 });
  });

  it('sincronizador válido de otra sesión no permite logout cruzado', async () => {
    const e = escenario(); const a = await e.login(); e.unidad.avanzar(30000); const b = await e.login();
    await expect(e.casos.salir(e.c, b.credencial, a.csrfSesion)).rejects.toMatchObject({ codigo: 403 });
    await expect(e.casos.validarSesion(e.c, a.credencial)).resolves.toHaveProperty('csrfToken');
    await expect(e.casos.validarSesion(e.c, b.credencial)).resolves.toHaveProperty('csrfToken');
  });

  it.each(['revocacion-ausente', 'version-invalida', 'actividad-futura', 'fecha-absoluta-invalida'] as const)('estado de sesión %s desconocido no autoriza callback', async caso => {
    const e = escenario(); const a = await e.login(); const leer = jest.fn(); const s = [...e.unidad.estado.sesiones.values()][0]!;
    let cambio: object = {};
    if (caso === 'revocacion-ausente') cambio = { revocadaEn: undefined };
    if (caso === 'version-invalida') cambio = { version: NaN };
    if (caso === 'actividad-futura') cambio = { ultimaActividadValidaEn: new Date(e.unidad.ahora.getTime() + 1) };
    if (caso === 'fecha-absoluta-invalida') cambio = { expiraAbsolutaEn: new Date(NaN) };
    e.unidad.estado.sesiones.set(s.referenciaInterna, { ...s, ...cambio });
    await expect(e.casos.autorizarLectura(e.c, a.credencial, capacidad, leer)).rejects.toMatchObject({ codigo: 401 }); expect(leer).not.toHaveBeenCalled();
  });
});
