/** Pruebas OFFLINE del núcleo preparado, no de PostgreSQL ni composición habilitada.
 * Usa los repos/UOW internos originales; barrera, TX/ACK/slots son DOBLES. */
import { createRequire } from 'node:module';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { SeguridadOperacionGlobal } from '../../src/aplicacion/operacion-global/seguridad-operacion-global';
import { ejecutarTrabajoSeguridad } from '../../src/infraestructura/operacion-global/transaccion-seguridad-global';
import { ContextoTxSeguridadGlobal } from '../../src/infraestructura/operacion-global/prisma-seguridad-global.types';
import { PrismaOperadorGlobalRepository } from '../../src/infraestructura/operacion-global/prisma-operador-global.repository';
import { PrismaSesionOperacionGlobalRepository } from '../../src/infraestructura/operacion-global/prisma-sesion-operacion-global.repository';
import { PrismaAuditoriaOperacionGlobalRepository } from '../../src/infraestructura/operacion-global/prisma-auditoria-operacion-global.repository';
import { CriptografiaSeguridadGlobal, TotpSeguridadGlobal, codigoHotpGlobal } from '../../src/infraestructura/operacion-global/criptografia-seguridad-global';
import { ProtocoloPgLocal, registrarPreparacionPgLocal, reservarUsoAeadEnT1 } from '../../src/infraestructura/operacion-global/pg-local/protocolo-pg-local';
import type { TransaccionSeguridadGlobal, UnidadSeguridadOperacionGlobal } from '../../src/dominio/puertos/seguridad-operacion-global.port';
import type { ResumenSeguro } from '../../src/dominio/operacion-global/registros-internos';
import type { TransporteControladoGlobal } from '../../src/aplicacion/operacion-global/entrega-controlada-global';
import { escenarioPrisma } from './dobles-prisma-seguridad-global';
import { ReservaAeadDoble } from './dobles-seguridad-global';
import { PgLocalDoble, aprobacionPgDoble } from './dobles-pg-local';

const root = path.resolve(__dirname, '../..');
const cargar = createRequire(__filename);
const schema: { prepararSchemaAuth(s: string): string; schemaPrivado(root: string, pg?: boolean): string } = cargar('../../scripts/global-private-auth-schema.cjs');
const parser: { inspect(schema: string, sql: string): unknown; load(root: string): { sql: string }; authManifest(root: string): unknown } = cargar('../../scripts/global-private-sql.cjs');
const seed = Buffer.from('12345678901234567890'); // RFC público
const alias = (v = 'v1'): ResumenSeguro => ({ esquemaVersion: v, resumen: 'HMAC_SERVIDOR_DOBLE_NO_IP' });
function preparado() {
  const e = escenarioPrisma();
  const reserva = new ReservaAeadDoble();
  const key = { referencia: 'public-fixture', version: 'v1', material: Buffer.alloc(32, 7) };
  const crypto = new CriptografiaSeguridadGlobal({ activa: key, claves: [key] }, reserva);
  // Solo fixture: NO implementa reserva/gate persistente ni habilita composición.
  const unidad: UnidadSeguridadOperacionGlobal = { ejecutar: async <T>(trabajo: (tx: TransaccionSeguridadGlobal) => Promise<T>) => {
    const cierre = await e.barrera.adquirir();
    const r = await e.db.$transaction(tx => ejecutarTrabajoSeguridad(tx, e.db.tiempo, trabajo), { isolationLevel: 'Serializable' });
    await cierre.confirmarCommit(); return r.valor;
  } };
  e.db.estado.ips.push({ posicion: 1, version: 1, aliasResumenes: [JSON.stringify(['v1', alias().resumen])], observadoEn: e.db.reloj,
    solicitudesEn: [], emisionesEn: [], enVuelo: 0, retenidaHasta: new Date(e.db.reloj.getTime() + 900000) });
  const admision = { admitirSolicitud: jest.fn(async () => {}),
    reservarEmision: async (tx: TransaccionSeguridadGlobal, ref: string) => tx.admision!.reservarEmision(ref, 1),
    transicionarDesafio: async (tx: TransaccionSeguridadGlobal, padre: string, d: Parameters<TransaccionSeguridadGlobal['sesiones']['iniciarDesafioAtomico']>[1]) => tx.sesiones.iniciarDesafioAtomico(padre, d) };
  const casos = new SeguridadOperacionGlobal({ ...e.deps, unidad, primitivas: crypto, admision, totp: new TotpSeguridadGlobal(crypto, { algoritmo: 'sha1', t0: 0 }) });
  const inicializar = async () => {
    const f = e.db.estado.factores[0]!;
    const s = crypto.protegerFactor(seed, f.operadorReferencia, f.version, await crypto.reservarSellados('sobre-totp', 1));
    Object.assign(f, { secretoSobreCifrado: s.sobreCifrado, secretoFormatoVersion: s.formatoVersion, secretoClaveReferencia: s.claveReferencia, secretoClaveVersion: s.claveVersion });
  };
  const preauth = async () => {
    const p = await casos.prepararPreauth(e.c); let m!: TransporteControladoGlobal; p.consumirTransporte(v => { m = v; });
    return { preauth: m.preauth!, csrf: m.csrf!, expira: p.respuesta.expiraEn };
  };
  const desafio = async () => {
    const p = await preauth(); const d = await casos.iniciarPassword(e.c, p.preauth, p.csrf, { identificador: 'operador@sintetico.invalid', contrasena: 'password-sintetico' });
    let csrf = ''; d.consumirTransporte(m => { csrf = m.csrf!; }); return { ...p, id: d.respuesta.desafioId, csrfMfa: csrf };
  };
  const mfa = async (d: Awaited<ReturnType<typeof desafio>>, valido = true) => {
    const codigo = codigoHotpGlobal(seed, Math.floor(e.db.reloj.getTime() / 30000), 'sha1', 6);
    return casos.verificarMfa(e.c, d.preauth, d.csrfMfa, { desafioId: d.id, respuestaMfa: valido ? codigo : codigo === '000000' ? '000001' : '000000' });
  };
  return { ...e, casos, reserva, crypto, inicializar, preauth, desafio, mfa, unidadPreparada: unidad };
}
async function kernel<T>(e: ReturnType<typeof escenarioPrisma>, trabajo: (repo: PrismaSesionOperacionGlobalRepository) => Promise<T>) {
  return e.db.$transaction(async tx => {
    const c = new ContextoTxSeguridadGlobal(tx, e.db.tiempo);
    try { return await trabajo(new PrismaSesionOperacionGlobalRepository(c, new PrismaOperadorGlobalRepository(c), new PrismaAuditoriaOperacionGlobalRepository(c))); }
    finally { c.cerrar(); }
  }, { isolationLevel: 'Serializable' });
}

describe('AUTH B1-b repos reales preparados / TX y autoridad durable DOBLES', () => {
  test('PREAUTH persiste sg2, reusa mismo cookie/token/TTL y una emisión', async () => {
    const e = preparado(); await e.inicializar(); const p = await e.preauth(); e.db.avanzar(1000);
    const antes = structuredClone(e.db.estado.contextos);
    const r = await e.casos.prepararPreauth(e.c, p.preauth); let m!: TransporteControladoGlobal; r.consumirTransporte(v => { m = v; });
    expect(m).toMatchObject({ preauth: p.preauth, csrf: p.csrf }); expect(r.respuesta.expiraEn).toBe(p.expira);
    expect(e.db.estado.contextos).toEqual(antes); expect(e.db.estado.admision[0]!.emisionesEn).toHaveLength(1);
    expect(e.db.estado.contextos[0]).toMatchObject({ versionVinculoCsrf: 1, csrfFormatoVersion: 'sg2-a256gcm-csrf', unidadActiva: true, plazaIp: 1 });
  });
  test('password consume padre/sobre; hijo conserva cinco minutos propios al vencer padre', async () => {
    const e = preparado(); await e.inicializar(); const p = await e.preauth(); e.db.avanzar(299000);
    const d = await e.casos.iniciarPassword(e.c, p.preauth, p.csrf, { identificador: 'operador@sintetico.invalid', contrasena: 'password-sintetico' });
    let csrf = ''; d.consumirTransporte(m => { csrf = m.csrf!; }); e.db.avanzar(2000);
    await expect(e.casos.prepararPreauth(e.c, p.preauth)).rejects.toMatchObject({ codigo: 401, borrarPreauth: false });
    const padre = e.db.estado.contextos.find(f => f.clase === 'PREAUTH')!;
    expect(padre).toMatchObject({ csrfResumen: null, csrfSobreCifrado: null, unidadActiva: true });
    const r = await e.casos.verificarMfa(e.c, p.preauth, csrf, { desafioId: d.respuesta.desafioId,
      respuestaMfa: codigoHotpGlobal(seed, Math.floor(e.db.reloj.getTime() / 30000), 'sha1', 6) });
    expect(r.respuesta.operador.referencia).toBe('operador-prueba'); expect(e.db.estado.contextos.every(f => !f.unidadActiva)).toBe(true);
  });
  test('CAS escalar esperado, ancla, consumo, sesión y auditoría usan el mismo tx', async () => {
    const e = preparado(); await e.inicializar(); const d = await e.desafio(); const paso = Math.floor(e.db.reloj.getTime() / 30000);
    await e.mfa(d);
    const t = e.db.txs.at(-1)!;
    expect(t.operadorGlobal.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { credencialVersion: { increment: 0 } } }));
    expect(t.factorTotpGlobal.updateMany).toHaveBeenCalledWith({ where: { operadorReferencia: 'operador-prueba', version: 1,
      confirmadoEn: e.db.estado.factores[0]!.confirmadoEn, revocadoEn: null, ultimoPasoAceptado: null }, data: { ultimoPasoAceptado: paso } });
    expect(t.contextoTemporalGlobal.updateMany).toHaveBeenCalledTimes(2); expect(t.sesionOperacionGlobal.create).toHaveBeenCalledTimes(1);
    expect(t.eventoAuditoriaOperacionGlobal.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ operacion: 'MFA', codigo: 200 }) }));
    expect(e.db.estado.factores[0]).not.toHaveProperty('pasosConsumidos');
    expect(e.db.opciones.every(o => o.isolationLevel === 'Serializable')).toBe(true);
  });
  test('cuatro fallos + quinta válida completa; éxito no limpia presupuesto compartido', async () => {
    const e = preparado(); await e.inicializar(); const d = await e.desafio();
    for (let n = 0; n < 4; n++) { await expect(e.mfa(d, false)).rejects.toMatchObject({ codigo: 401 }); e.db.avanzar(16000); }
    await expect(e.mfa(d)).resolves.toHaveProperty('respuesta.operador');
    expect(e.db.estado.contextos.find(f => f.clase === 'DESAFIO_MFA')!.intentos).toBe(4);
    expect(e.db.estado.limites.filter(l => l.clase === 'IDENTIFICADOR').every(l => l.ocurrenciasEn.length === 4)).toBe(true);
  });
  test('quinto fallo inutiliza hijo y padre/libera unidad; nunca watermark ficticio', async () => {
    const e = preparado(); await e.inicializar(); const d = await e.desafio();
    for (let n = 0; n < 5; n++) { await expect(e.mfa(d, false)).rejects.toMatchObject({ codigo: 401 }); e.db.avanzar(16000); }
    expect(e.db.estado.contextos.every(f => f.consumidoEn !== null && f.csrfSobreCifrado === null && !f.unidadActiva)).toBe(true);
    expect(e.db.estado.factores[0]!.ultimoPasoAceptado).toBeNull(); await expect(e.mfa(d)).rejects.toMatchObject({ codigo: 401 });
  });
  test('replay no retrocede marca, factor revocado conserva tombstone/version', async () => {
    const e = preparado(); await e.inicializar(); const a = await e.desafio(), b = await e.desafio(); await e.mfa(a);
    const marca = e.db.estado.factores[0]!.ultimoPasoAceptado; await expect(e.mfa(b)).rejects.toMatchObject({ codigo: 401 });
    await e.casos.revocar(e.c, 'acto-administrativo-verificado', 'operador-prueba');
    expect(e.db.estado.factores[0]).toMatchObject({ version: 1, ultimoPasoAceptado: marca, secretoSobreCifrado: null, revocadoEn: e.db.reloj });
  });
  test.each(['factor', 'diario', 'sesion', 'P2034', 'INCIERTO_ABORTADO', 'INCIERTO_APLICADO'] as const)('fallo %s: rollback o commit desconocido, no retry ni entrega', async fallo => {
    const e = preparado(); await e.inicializar(); const d = await e.desafio(); const txs = e.db.txs.length;
    if (fallo === 'factor') e.db.antesUpdate = (tabla, s) => { if (tabla === 'factores') s.factores[0]!.ultimoPasoAceptado = 1; };
    if (fallo === 'diario') e.db.fallarAuditoria = true;
    if (fallo === 'sesion') e.db.fallarSesion = true;
    if (['P2034', 'INCIERTO_ABORTADO', 'INCIERTO_APLICADO'].includes(fallo)) e.db.commit = fallo as 'P2034' | 'INCIERTO_ABORTADO' | 'INCIERTO_APLICADO';
    await expect(e.mfa(d)).rejects.toMatchObject({ codigo: 503 }); expect(e.barrera.cerrada).toBe(true);
    expect(e.db.txs.length - txs).toBe(1); expect(e.db.estado.sesiones).toHaveLength(fallo === 'INCIERTO_APLICADO' ? 1 : 0);
    if (fallo !== 'INCIERTO_APLICADO') expect(e.db.estado.factores[0]!.ultimoPasoAceptado).toBeNull();
    await expect(e.mfa(d)).rejects.toMatchObject({ codigo: 503 }); expect(e.db.txs.length - txs).toBe(1);
  });
  test('actividad versiona solo actividad; binding/TTL sg2 estable y GET no renueva', async () => {
    const e = preparado(); await e.inicializar(); const r = await e.mfa(await e.desafio()); let id = ''; r.consumirTransporte(m => { id = m.sesion!; });
    const cred = { clase: 'SESION_OPACA_OPERACION' as const, identificador: id }; const original = structuredClone(e.db.estado.sesiones[0]!);
    const a = await e.casos.validarSesion(e.c, cred); e.db.avanzar(1000); e.actividad.verificar.mockResolvedValue(true);
    await e.casos.autorizarLectura(e.c, cred, 'plataforma:resumen:leer', async () => 'mínimo', 'accion-servidor');
    const b = await e.casos.validarSesion(e.c, cred);
    expect(b.csrfToken).toBe(a.csrfToken); expect(e.db.estado.sesiones[0]).toMatchObject({ version: 2, versionVinculoCsrf: 1,
      csrfSobreCifrado: original.csrfSobreCifrado, creadaEn: original.creadaEn, expiraAbsolutaEn: original.expiraAbsolutaEn });
    e.db.avanzar(900000); await expect(e.casos.validarSesion(e.c, cred)).rejects.toMatchObject({ codigo: 401 });
  });
});

describe('Kernel de cuotas/plazas persistentes preparado, sin cobertura/coordinador operativo', () => {
  test('30/IP deslizante; rechazo no mueve ventanas ni gate; recupera al vencer', async () => {
    const e = escenarioPrisma(); for (let n = 0; n < 30; n++) await kernel(e, r => r.admitirSolicitudPreparada([alias()], false));
    const anterior = structuredClone(e.db.estado); await expect(kernel(e, r => r.admitirSolicitudPreparada([alias()], false))).rejects.toMatchObject({ codigo: 429, reintentarEnSegundos: 60 });
    expect(e.db.estado).toEqual(anterior); expect(e.barrera.entradas).toBe(0);
    e.db.avanzar(60000); await kernel(e, r => r.admitirSolicitudPreparada([alias()], false)); expect(e.db.estado.ips[0]!.solicitudesEn).toHaveLength(1);
  });
  test('120 global compartido con lecturas, IP30 no sustituye cuota lecturas', async () => {
    const e = escenarioPrisma(); for (let n = 0; n < 120; n++) await kernel(e, r => r.admitirSolicitudPreparada([alias()], true));
    expect(e.db.estado.ips[0]!.solicitudesEn).toHaveLength(0);
    await expect(kernel(e, r => r.admitirSolicitudPreparada([alias()], true))).rejects.toMatchObject({ codigo: 429 });
  });
  test('rotar activo conserva plaza/presupuesto; quitar alias retenido no resetea', async () => {
    const e = escenarioPrisma(); await kernel(e, r => r.admitirSolicitudPreparada([alias()], false));
    await kernel(e, r => r.admitirSolicitudPreparada([alias('v2'), alias()], false));
    expect(e.db.estado.ips).toHaveLength(1); expect(e.db.estado.ips[0]!.solicitudesEn).toHaveLength(2);
    await expect(kernel(e, r => r.admitirSolicitudPreparada([alias('v2')], false))).rejects.toMatchObject({ codigo: 503 });
  });
  test('pool300 lleno rechaza nueva plaza sin evictar; reuso conocido continúa', async () => {
    const e = escenarioPrisma(); const now = e.db.reloj;
    e.db.estado.ips = Array.from({ length: 300 }, (_, i) => ({ posicion: i + 1, version: 1, aliasResumenes: [JSON.stringify(['v1', `servidor${i}`])],
      observadoEn: now, solicitudesEn: [], emisionesEn: [], enVuelo: 0, retenidaHasta: new Date(now.getTime() + 900000) }));
    await expect(kernel(e, r => r.admitirSolicitudPreparada([alias()], false))).rejects.toMatchObject({ codigo: 503 });
    await kernel(e, r => r.admitirSolicitudPreparada([{ esquemaVersion: 'v1', resumen: 'servidor0' }], false)); expect(e.db.estado.ips).toHaveLength(300);
  });
  test('10 emisiones IP/5min y60global/min, sin pushdeadline/reintento/CAS parcial', async () => {
    const e = preparado(); await e.inicializar(); for (let n = 0; n < 10; n++) await e.preauth();
    const antes = structuredClone(e.db.estado); await expect(e.preauth()).rejects.toMatchObject({ codigo: 429 });
    expect(e.db.estado.contextos).toEqual(antes.contextos); expect(e.db.estado.ips).toEqual(antes.ips);
    expect(e.db.estado.admision).toEqual(antes.admision); // Diario individual del intento admitido sí se anexa.
    const f = escenarioPrisma(); f.db.estado.admision[0]!.emisionesEn = Array.from({ length: 60 }, () => new Date(f.db.reloj));
    f.db.estado.ips = e.db.estado.ips; await expect(kernel(f, r => r.reservarEmisionPreparada('nuevo', 1))).rejects.toMatchObject({ codigo: 429 });
  });
  test('hora UTC regresiva y CAS global perdido abortan sin retry', async () => {
    const e = escenarioPrisma(); e.db.estado.admision[0]!.observadoEn = new Date(e.db.reloj.getTime() + 1);
    await expect(kernel(e, r => r.admitirSolicitudPreparada([alias()], false))).rejects.toMatchObject({ codigo: 503 });
    const f = escenarioPrisma(); f.db.antesUpdate = (tabla, s) => { if (tabla === 'admision') s.admision[0]!.version++; };
    await expect(kernel(f, r => r.admitirSolicitudPreparada([alias()], false))).rejects.toMatchObject({ codigo: 503 });
    expect(f.db.estado.ips).toHaveLength(0); expect(f.db.txs).toHaveLength(1);
  });
});

describe('Reserva T1 AEAD preparada, no durabilidad acreditada por dobles', () => {
  const clave = { claveReferencia: 'public-fixture', claveVersion: 'v1', dominio: 'PREAUTH' as const };
  function store(usados = 0) {
    const db = new PgLocalDoble(); db.estado.raices = [{ posicion: 1, claveReferencia: clave.claveReferencia, claveVersion: 'v1', retiradaEn: null }];
    db.estado.usos = [{ raizPosicion: 1, dominio: 'PREAUTH', usados, version: 1 }]; return db;
  }
  test('permiso ligado al gate no autoriza un sellado tardío después de su cierre', async () => {
    let abierto = true;
    const reserva = new ReservaAeadDoble(() => abierto);
    const key = { referencia: 'public-fixture', version: 'v1', material: Buffer.alloc(32, 7) };
    const c = new CriptografiaSeguridadGlobal({ activa: key, claves: [key] }, reserva);
    const permiso = await c.reservarSellados('PREAUTH', 2);
    const vinculo = { clase: 'PREAUTH' as const, referenciaInterna: 'fixture', versionEstado: 1, creadoMs: 0, expiraMs: 300000 };
    await c.protegerSincronizador(Buffer.alloc(32, 1).toString('base64url'), vinculo, permiso);
    abierto = false;
    await expect(c.protegerSincronizador(Buffer.alloc(32, 2).toString('base64url'), vinculo, permiso)).rejects.toMatchObject({ codigo: 503 });
    expect([...reserva.contadores.values()]).toEqual([2]); // Sobrantes no devueltos.
  });
  test('CAS exacto clave/dominio yq65536, sin ledger nonces ni reset', async () => {
    const db = store(65535); const r = await db.$transaction(tx => reservarUsoAeadEnT1(tx, clave, 1), { isolationLevel: 'Serializable' });
    expect(r).toEqual({ aeadRaizPosicion: 1, aeadDominio: 'PREAUTH', aeadCantidad: 1, aeadDesde: 65535, aeadHasta: 65536 });
    await expect(db.$transaction(tx => reservarUsoAeadEnT1(tx, clave, 1), { isolationLevel: 'Serializable' })).resolves.toBeNull();
    expect(db.estado.usos[0]!.usados).toBe(65536); expect(db.estado.usos).toHaveLength(1);
  });
  test('T1 indivisible liga contador+gate+intención; abortar T2 NO deshace reserva ni reabre', async () => {
    const db = store();
    const datos = { propietario: '11111111-1111-4111-8111-111111111111', epoch: '22222222-2222-4222-8222-222222222222',
      id: '33333333-3333-4333-8333-333333333333', correlacion: '44444444-4444-4444-8444-444444444444',
      preparadaEn: db.seguridad.reloj, clave, cantidad: 1 };
    await db.$transaction(async tx => registrarPreparacionPgLocal(tx, await tx.gateEnsayoPgLocal.findUnique({ where: { id: 1 } }), datos), { isolationLevel: 'Serializable' });
    expect(db.estado.gate).toMatchObject({ activaReferencia: datos.id, secuencia: 1 });
    expect(db.estado.intentos[0]).toMatchObject({ estado: 'PREPARADA', aeadCantidad: 1, aeadDesde: 0, aeadHasta: 1, aeadRaizPosicion: 1, aeadDominio: 'PREAUTH' });
    await expect(db.$transaction(async () => { throw Error('T2 abortada'); }, { isolationLevel: 'Serializable' })).rejects.toThrow('T2 abortada');
    expect(db.estado.usos[0]!.usados).toBe(1); expect(db.estado.gate!.activaReferencia).toBe(datos.id);
    await expect(db.$transaction(async tx => registrarPreparacionPgLocal(tx, await tx.gateEnsayoPgLocal.findUnique({ where: { id: 1 } }), datos), { isolationLevel: 'Serializable' })).rejects.toMatchObject({ codigo: 503 });
    expect(db.estado.intentos).toHaveLength(1); expect(db.estado.usos[0]!.usados).toBe(1);
  });
  test('fallar CAS de cierre en T1 revierte también contador/intención; no otorgar permiso', async () => {
    const db = store();
    await expect(db.$transaction(async tx => {
      tx.gateEnsayoPgLocal.updateMany = async () => ({ count: 0 });
      return registrarPreparacionPgLocal(tx, null, { propietario: 'owner-fixture', epoch: 'epoch-fixture', id: 'intencion-fixture',
        correlacion: 'correlacion-fixture', preparadaEn: db.seguridad.reloj, clave, cantidad: 1 });
    }, { isolationLevel: 'Serializable' })).rejects.toMatchObject({ codigo: 503 });
    expect(db.estado.usos[0]!.usados).toBe(0); expect(db.estado.intentos).toHaveLength(0); expect(db.estado.gate).toBeNull();
    expect(db.calls).toBe(1); // La instancia operativa, si se acreditara, queda fallida ante ese error.
  });
  test.each(['clave', 'dominio', 'retirada', 'novena', 'cantidad'] as const)('rechaza %s sin insertar contadores/raíces', async caso => {
    const db = store(); if (caso === 'retirada') db.estado.raices[0]!.retiradaEn = db.seguridad.reloj;
    if (caso === 'novena') db.estado.raices[0]!.posicion = 9;
    await expect(db.$transaction(tx => reservarUsoAeadEnT1(tx, { ...clave, ...(caso === 'clave' ? { claveVersion: 'v2' } : {}),
      ...(caso === 'dominio' ? { dominio: 'SESION' as const } : {}) }, caso === 'cantidad' ? 0 : 1), { isolationLevel: 'Serializable' })).rejects.toMatchObject({ codigo: 503 });
    expect(db.estado.usos[0]!.usados).toBe(0);
  });
  test('ACK perdido no devuelve permiso; reserva aplicada modelada permanece y no retry', async () => {
    const db = store(); db.fallos.set(1, 'ACK_PERDIDO_APLICADO'); const otorgar = jest.fn();
    await expect(db.$transaction(tx => reservarUsoAeadEnT1(tx, clave, 1), { isolationLevel: 'Serializable' }).then(otorgar)).rejects.toThrow();
    expect(otorgar).not.toHaveBeenCalled(); expect(db.calls).toBe(1); expect(db.estado.usos[0]!.usados).toBe(1);
  });
  test('rollover abre intervalo en MISMA T1: ACK perdido/aborto T2 no inventan fin', async () => {
    const db = store(); db.fallos.set(1, 'ACK_PERDIDO_APLICADO');
    const datos = { propietario: 'owner_fixture', epoch: 'epoch_fixture', id: 'intencion_fixture', correlacion: 'correlacion_fixture',
      preparadaEn: db.seguridad.reloj, rollover: { instanciaReferencia: 'instancia_fixture', politicaReferencia: 'politica_fixture', inicioEn: db.seguridad.reloj } };
    await expect(db.$transaction(tx => registrarPreparacionPgLocal(tx, null, datos), { isolationLevel: 'Serializable' })).rejects.toThrow();
    expect(db.estado.intentos[0]).toMatchObject({ id: datos.id, cierreDiario: true, estado: 'PREPARADA' });
    expect(db.seguridad.estado.intervalos[0]).toMatchObject({ tipo: 'ROLLOVER', intencionReferencia: datos.id, finEn: null });
    expect(db.estado.gate!.activaReferencia).toBe(datos.id); expect(db.calls).toBe(1);
    await expect(db.$transaction(async () => { throw Error('T2_ABORTADA'); }, { isolationLevel: 'Serializable' })).rejects.toThrow();
    expect(db.seguridad.estado.intervalos[0]!.finEn).toBeNull();
  });
  test('guard operativo503 bloquea UOW y reserva antes de PG/T1 aunque tipos estén generados', async () => {
    const db = store(); const p = new ProtocoloPgLocal(db, db.seguridad.tiempo, aprobacionPgDoble());
    await expect(p.reservarConfirmada(clave, 1)).rejects.toMatchObject({ codigo: 503 });
    await expect(p.ejecutar(async () => 'NO')).rejects.toMatchObject({ codigo: 503 }); expect(db.calls).toBe(0);
    const e = escenarioPrisma(); const trabajo = jest.fn(); await expect(e.unidad.ejecutar(trabajo)).rejects.toMatchObject({ codigo: 503 });
    expect(trabajo).not.toHaveBeenCalled(); expect(e.barrera.entradas).toBe(0); expect(e.db.txs).toHaveLength(0);
  });
});

describe('Carga CJS deliberada, derivación privada y manifiesto offline', () => {
  test('createRequire carga parser original con misma API/paths y deliberadamente inspecciona DDL histórico', () => {
    const base = readFileSync(path.join(root, 'prisma/schema.prisma'), 'utf8');
    expect(parser.inspect(base, parser.load(root).sql)).toBeDefined();
  });
  test('schema privado escalar, sg2/versión separada y32 contadores: deriva sin tocar principal', () => {
    const base = readFileSync(path.join(root, 'prisma/schema.prisma'), 'utf8'), preparado = schema.schemaPrivado(root);
    expect(base).toContain('pasosConsumidos        Int[]'); expect(preparado).not.toContain('pasosConsumidos        Int[]');
    expect(preparado).toContain('ultimoPasoAceptado     Int?'); expect(preparado).toContain('model UsoAeadGlobal');
    for (const [pg, dir] of [[false, 'operacion-global-prisma'], [true, 'operacion-global-pg-local-prisma']] as const)
      expect(readFileSync(path.join(root, '.artifacts', dir, 'schema.prisma'), 'utf8')).toBe(schema.schemaPrivado(root, pg));
    expect(() => schema.prepararSchemaAuth(base.replace('  pasosConsumidos        Int[]', '  drift Int[]'))).toThrow('STOP_AUTH_SCHEMA_DRIFT');
  });
  test('manifiesto nuevo verifica hashes/familias; no hereda conformidad SQL de v2', () => {
    const m: unknown = JSON.parse(readFileSync(path.join(root, 'docs/borradores/B1_B_AUTH_MANIFIESTO.json'), 'utf8'));
    expect(parser.authManifest(root)).toEqual(m);
  });
});
