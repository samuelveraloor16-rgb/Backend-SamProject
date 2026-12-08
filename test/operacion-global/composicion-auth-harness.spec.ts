/** Composición del harness REAL; almacenamiento y ACK exclusivamente DOBLES. */
import { componerAuthGlobalInterna, fixtureCode, FaultController, type Material } from '../../harness/pg-local/scenarios';
import { NucleoProtocoloPgLocal } from '../../src/infraestructura/operacion-global/pg-local/protocolo-pg-local';
import { escenarioPrisma } from './dobles-prisma-seguridad-global';
import { aprobacionPgDoble, PgLocalDoble } from './dobles-pg-local';
import type { TransporteControladoGlobal } from '../../src/aplicacion/operacion-global/entrega-controlada-global';
import type { ContextoSolicitudGlobal } from '../../src/aplicacion/operacion-global/seguridad-operacion-global';
import { randomUUID } from 'node:crypto';
import { RelojBdGlobal } from '../../src/infraestructura/operacion-global/reloj-bd-global';

async function montar() {
  const e = escenarioPrisma(), db = new PgLocalDoble(e.db);
  db.estado.raices = [{ posicion: 1, claveReferencia: 'ram-fixture', claveVersion: 'v1', retiradaEn: null }];
  db.estado.usos = ['PREAUTH', 'DESAFIO_MFA', 'SESION', 'TOTP'].map(dominio => ({ raizPosicion: 1,
    dominio: dominio as 'PREAUTH' | 'DESAFIO_MFA' | 'SESION' | 'TOTP', usados: 0, version: 1 }));
  const hook = jest.fn(async () => {}), fault = new FaultController(db, hook), clock = new RelojBdGlobal();
  const unidad = new NucleoProtocoloPgLocal(fault.client, clock, aprobacionPgDoble());
  const material: Material = { appPassword: '', fixturePassword: 'password-sintetico-valido', seed: Buffer.alloc(20, 9).toString('base64url'),
    security: Buffer.alloc(32, 11).toString('base64url'), queries: Buffer.alloc(32, 12).toString('base64url') };
  const auth = await componerAuthGlobalInterna(material, { ...e.deps.politica, intentoDesafio: 'SOLO_FALLO', agregacionFallos: 'COMPARTIDA' },
    { algoritmo: 'sha1', t0: 0 }, unidad, clock);
  e.db.estado.operadores[0]!.passwordHash = await auth.password.hash(material.fixturePassword);
  // Provisión sintética ya aprobada; sobre generado por LA MISMA reserva/kernel.
  const permiso = await auth.crypt.reservarSellados('sobre-totp', 1);
  await unidad.ejecutar(async tx => {
    const sealed = auth.crypt.protegerFactor(Buffer.from(material.seed, 'base64url'), 'operador-prueba', 1, permiso);
    await tx.auditoria.anexar({ actor: { operadorReferencia: 'operador-prueba' }, operacion: 'PROVISION', capacidad: null,
      ocurridoEn: e.db.reloj, ambito: { categoria: 'OPERADOR', referenciaOpaca: null }, resultado: 'ACEPTADO', codigo: 204,
      requestId: randomUUID(), actoCli: { actoReferencia: 'fixture', autorizacionReferencia: 'doble', ejecutorReferencia: 'custodio_doble' } });
    // Aplicado al factor al salir de la TX doble, sin acceso a BD/semilla real.
    return sealed;
  }, permiso).then(sealed => Object.assign(e.db.estado.factores[0]!, { secretoSobreCifrado: sealed.sobreCifrado,
    secretoFormatoVersion: sealed.formatoVersion, secretoClaveReferencia: sealed.claveReferencia,
    secretoClaveVersion: sealed.claveVersion, ultimoPasoAceptado: null }));
  const context = (): ContextoSolicitudGlobal => ({ ...e.c, requestId: randomUUID() });
  const preauth = async () => {
    const r = await auth.seguridad.prepararPreauth(context()); let t!: TransporteControladoGlobal;
    r.consumirTransporte(v => { t = v; }); return { browser: t.preauth!, csrf: t.csrf! };
  };
  return { ...auth, e, db, unidad, context, preauth, material, fault, hook };
}
describe('Composición privada del harness con admisión/diario/reserva/bcrypt reales', () => {
  test.each(['ack-t1','ack-t2','ack-t3','rollback-t2'] as const)('FaultController %s en MFA no confunde admisión T0 con fases de la misma reserva', async mode => {
    const s = await montar(), p = await s.preauth();
    const r = await s.seguridad.iniciarPassword(s.context(), p.browser, p.csrf,
      { identificador: 'operador@sintetico.invalid', contrasena: s.material.fixturePassword });
    let csrf = ''; r.consumirTransporte(t => { csrf = t.csrf!; });
    const step = Math.floor(s.e.db.reloj.getTime() / 30000), entrada = { desafioId: r.respuesta.desafioId,
      respuestaMfa: fixtureCode(Buffer.from(s.material.seed, 'base64url'), step, 'sha1') };
    s.fault.arm(mode);
    await expect(s.seguridad.verificarMfa(s.context(), p.browser, csrf, entrada)).rejects.toMatchObject({ codigo: 503 });
    const calls = s.db.calls;
    await expect(s.seguridad.verificarMfa(s.context(), p.browser, csrf, entrada)).rejects.toMatchObject({ codigo: 503 });
    expect(s.db.calls).toBe(calls);
    expect(s.hook).toHaveBeenCalledWith(mode === 'rollback-t2' ? 'rollback-t2' : `known-t${mode.at(-1)}`);
    expect(s.db.estado.usos.find(u => u.dominio === 'SESION')!.usados).toBe(1);
    expect(s.db.estado.intentos.at(-1)?.estado).toBe(mode === 'ack-t3' ? 'SELLADA' : mode === 'ack-t2' ? 'CONFIRMADA' : 'PREPARADA');
    expect(s.e.db.estado.sesiones).toHaveLength(mode === 'ack-t2' || mode === 'ack-t3' ? 1 : 0);
    expect(s.e.db.estado.factores[0]!.ultimoPasoAceptado).toBe(mode === 'ack-t2' || mode === 'ack-t3' ? step : null);
  });
  test('cobertura ACK antes de admisión y sg2; reuso exacto sin nueva emisión/TTL', async () => {
    const s = await montar(), p = await s.preauth();
    const original = s.e.db.estado.contextos[0]!;
    const expiracion = original.expiraEn;
    const uso = s.db.estado.usos.find(u => u.dominio === 'PREAUTH')!.usados;
    const r = await s.seguridad.prepararPreauth(s.context(), p.browser); let t!: TransporteControladoGlobal;
    r.consumirTransporte(v => { t = v; });
    expect(t.preauth).toBe(p.browser); expect(t.csrf).toBe(p.csrf);
    expect(s.e.db.estado.contextos).toHaveLength(1);
    expect(s.e.db.estado.contextos[0]!.expiraEn).toEqual(expiracion);
    expect(s.e.db.estado.admision[0]!.emisionesEn).toHaveLength(1);
    expect(s.e.db.estado.admision[0]!.solicitudesEn).toHaveLength(2);
    expect(s.e.db.estado.ips[0]!.enVuelo).toBe(0);
    // Reuso no cifra ni consume una nueva reserva.
    expect(s.db.estado.usos.find(u => u.dominio === 'PREAUTH')!.usados).toBe(uso);
    const cobertura = s.e.db.estado.intervalos.find(i => i.tipo === 'COBERTURA')!;
    expect(cobertura).toBeDefined();
    const intento = s.db.estado.intentos.find(i => i.id === cobertura.intencionReferencia)!;
    expect(intento.estado).toBe('SELLADA');
    expect(s.db.estado.intentos.every(i => i.estado === 'SELLADA')).toBe(true);
    expect(s.db.estado.eventos.filter(e => e.operacion === 'PREAUTH')).toHaveLength(2);
  });
  test('password conocido/MFA/lectura sesión/logout completan con diario y watermark escalar', async () => {
    const s = await montar(), p = await s.preauth();
    const r = await s.seguridad.iniciarPassword(s.context(), p.browser, p.csrf,
      { identificador: 'operador@sintetico.invalid', contrasena: s.material.fixturePassword });
    let csrf = ''; r.consumirTransporte(t => { csrf = t.csrf!; });
    const step = Math.floor(s.e.db.reloj.getTime() / 30000);
    const mfa = await s.seguridad.verificarMfa(s.context(), p.browser, csrf,
      { desafioId: r.respuesta.desafioId, respuestaMfa: fixtureCode(Buffer.from(s.material.seed, 'base64url'), step, 'sha1') });
    let cookie = ''; mfa.consumirTransporte(t => { cookie = t.sesion!; });
    const credencial = { clase: 'SESION_OPACA_OPERACION' as const, identificador: cookie };
    const sesion = await s.seguridad.validarSesion(s.context(), credencial);
    await s.seguridad.salir(s.context(), credencial, sesion.csrfToken);
    expect(s.e.db.estado.factores[0]!.ultimoPasoAceptado).toBe(step);
    expect(s.db.estado.eventos.map(e => e.operacion)).toEqual(['PROVISION', 'PREAUTH', 'INICIO', 'MFA', 'SESION', 'LOGOUT']);
    expect(s.db.estado.usos.map(u => u.usados)).toEqual([1, 1, 1, 1]);
    expect(s.e.db.estado.ips[0]!.enVuelo).toBe(0);
  });
  test('desconocido compara hash dummy bcrypt12 real, bucket compartido y evento individual antes del401', async () => {
    const s = await montar(), p = await s.preauth(), compare = jest.spyOn(s.password, 'comparar');
    await expect(s.seguridad.iniciarPassword(s.context(), p.browser, p.csrf,
      { identificador: 'no_existe', contrasena: 'password-incorrecto' })).rejects.toMatchObject({ codigo: 401 });
    expect(compare).toHaveBeenCalledWith('password-incorrecto', s.dummyPasswordHash);
    expect(s.dummyPasswordHash).toMatch(/^\$2[ab]\$12\$/);
    expect(s.e.db.estado.limites.some(l => l.sujetoResumen.includes('no_existe'))).toBe(false);
    expect(s.db.estado.eventos.at(-1)).toMatchObject({ operacion: 'INICIO', codigo: 401 });
    expect(s.db.estado.intentos.at(-1)?.estado).toBe('SELLADA');
    expect(s.e.db.estado.ips[0]!.enVuelo).toBe(0);
    s.e.db.avanzar(1000);
    await expect(s.seguridad.iniciarPassword(s.context(), p.browser, p.csrf,
      { identificador: 'otro_desconocido', contrasena: 'password-incorrecto' })).rejects.toMatchObject({ codigo: 401 });
    const resumen = (await s.crypt.resumenesConocidos(JSON.stringify(['COMPARTIDA', ['DESCONOCIDO']]), 'IDENTIFICADOR'))[0]!;
    const limites = s.e.db.estado.limites.filter(l => l.sujetoResumen === resumen.resumen);
    expect(limites).toHaveLength(1); expect(limites[0]!.ocurrenciasEn).toHaveLength(2);
  });
  test('cuatro fallos MFA y quinta válida completan bajo presupuestos compartidos y CAS escalar', async () => {
    const s = await montar(), p = await s.preauth();
    const r = await s.seguridad.iniciarPassword(s.context(), p.browser, p.csrf,
      { identificador: 'operador@sintetico.invalid', contrasena: s.material.fixturePassword });
    let csrf = ''; r.consumirTransporte(t => { csrf = t.csrf!; });
    for (let i = 0; i < 4; i++) {
      const validos = [-1, 0, 1].map(delta => fixtureCode(Buffer.from(s.material.seed, 'base64url'), Math.floor(s.e.db.reloj.getTime() / 30000) + delta, 'sha1'));
      const incorrecto = ['000000','111111','222222','333333'].find(c => !validos.includes(c))!;
      await expect(s.seguridad.verificarMfa(s.context(), p.browser, csrf,
        { desafioId: r.respuesta.desafioId, respuestaMfa: incorrecto })).rejects.toMatchObject({ codigo: 401 });
      s.e.db.avanzar(1000 * 2 ** i);
    }
    const step = Math.floor(s.e.db.reloj.getTime() / 30000);
    const result = await s.seguridad.verificarMfa(s.context(), p.browser, csrf,
      { desafioId: r.respuesta.desafioId, respuestaMfa: fixtureCode(Buffer.from(s.material.seed, 'base64url'), step, 'sha1') });
    let token = ''; result.consumirTransporte(t => { token = t.sesion!; }); expect(token).toHaveLength(43);
    expect(s.e.db.estado.factores[0]!.ultimoPasoAceptado).toBe(step);
    expect(s.db.estado.eventos.filter(e => e.operacion === 'MFA').map(e => e.codigo)).toEqual([401,401,401,401,200]);
    expect(s.db.estado.intentos.every(i => i.estado === 'SELLADA')).toBe(true);
  });
  test('ACK incierto de cobertura no entra a bcrypt ni reserva de PREAUTH ni retry', async () => {
    const s = await montar(), compare = jest.spyOn(s.password, 'comparar');
    // T0 claim/reloj conocido y luego T1 de apertura de cobertura.
    s.db.fallos.set(s.db.calls + 2, 'ACK_PERDIDO_APLICADO');
    await expect(s.preauth()).rejects.toMatchObject({ codigo: 503 });
    const calls = s.db.calls;
    await expect(s.preauth()).rejects.toMatchObject({ codigo: 503 });
    expect(s.db.calls).toBe(calls); expect(compare).not.toHaveBeenCalled();
    expect(s.db.estado.usos.find(u => u.dominio === 'PREAUTH')?.usados).toBe(0);
    expect(s.e.db.estado.contextos).toHaveLength(0);
  });
});
