import { SeguridadOperacionGlobal, type CredencialSesionGlobal } from '../../src/aplicacion/operacion-global/seguridad-operacion-global';
import type { TransporteControladoGlobal } from '../../src/aplicacion/operacion-global/entrega-controlada-global';
import type { TransaccionSeguridadGlobal } from '../../src/dominio/puertos/seguridad-operacion-global.port';
import { NucleoProtocoloPgLocal as ProtocoloPgLocal, validarAprobacionPgLocal, type AprobacionPgLocal } from '../../src/infraestructura/operacion-global/pg-local/protocolo-pg-local';
import { escenarioPrisma } from './dobles-prisma-seguridad-global';
import { PgLocalDoble, aprobacionPgDoble } from './dobles-pg-local';
import { DiarioPreCoreGlobal } from '../../src/infraestructura/operacion-global/prisma-auditoria-operacion-global.repository';
import { PrismaAdmisionAuthGlobal } from '../../src/infraestructura/operacion-global/transaccion-seguridad-global';
import { CriptografiaSeguridadGlobal } from '../../src/infraestructura/operacion-global/criptografia-seguridad-global';
import { randomUUID } from 'node:crypto';

function escenarioPg() {
  const e = escenarioPrisma(), db = new PgLocalDoble(e.db);
  // Núcleo interno compartido, no mock/bypass de las entradas operativas503.
  const unidad = new ProtocoloPgLocal(db, e.db.tiempo, aprobacionPgDoble());
  db.estado.raices.push({ posicion: 1, claveReferencia: 'test', claveVersion: 'v1', retiradaEn: null });
  for (const dominio of ['PREAUTH', 'DESAFIO_MFA', 'SESION', 'TOTP'] as const)
    db.estado.usos.push({ raizPosicion: 1, dominio, usados: 0, version: 1 });
  const primitivas = new CriptografiaSeguridadGlobal({ activa: { referencia: 'test', version: 'v1' },
    claves: [{ referencia: 'test', version: 'v1', material: Buffer.alloc(32, 7) }] }, unidad);
  const contexto = e.c;
  // Cada acceso representa una solicitud servidor nueva; no dedup de credenciales.
  Object.defineProperty(e, 'c', { get: () => ({ ...contexto, requestId: randomUUID() }) });
  const diarioPreCore = new DiarioPreCoreGlobal(unidad, () => unidad.conocida(tx => e.db.tiempo.ahora(tx)), 'instancia_test', e.deps.politica.referencia);
  const admision = new PrismaAdmisionAuthGlobal(unidad.conocida.bind(unidad), e.db.tiempo, primitivas, diarioPreCore);
  const casos = new SeguridadOperacionGlobal({ ...e.deps, unidad, admision, primitivas });
  async function preauth() {
    const r = await casos.prepararPreauth(e.c); let m!: TransporteControladoGlobal;
    r.consumirTransporte(t => { m = t; }); return { navegador: m.preauth!, csrf: m.csrf! };
  }
  async function desafio() {
    const p = await preauth();
    const r = await casos.iniciarPassword(e.c, p.navegador, p.csrf, { identificador: 'operador@sintetico.invalid', contrasena: 'password-sintetico' });
    let csrf!: string; r.consumirTransporte(t => { csrf = t.csrf!; }); return { ...p, csrf, desafioId: r.respuesta.desafioId };
  }
  const mfa = (d: Awaited<ReturnType<typeof desafio>>, anterior?: CredencialSesionGlobal) =>
    casos.verificarMfa(e.c, d.navegador, d.csrf, { desafioId: d.desafioId, respuestaMfa: '123456' }, anterior);
  async function login() {
    const d = await desafio(), r = await mfa(d); let token!: string;
    r.consumirTransporte(t => { token = t.sesion!; });
    const credencial: CredencialSesionGlobal = { clase: 'SESION_OPACA_OPERACION', identificador: token };
    const s = await casos.validarSesion(e.c, credencial); return { credencial, csrf: s.csrfToken };
  }
  const diario = async (tx: TransaccionSeguridadGlobal) => tx.auditoria.anexar({ actor: { preauthReferenciaNoReversible: 'actor-opaco-sintetico' },
    operacion: 'PREAUTH', capacidad: null, ocurridoEn: new Date(e.db.reloj), ambito: { categoria: 'AUTENTICACION', referenciaOpaca: null },
    resultado: 'ACEPTADO', codigo: 200, requestId: 'request-sintetico', actoCli: null });
  const trabajo = jest.fn(async (tx: TransaccionSeguridadGlobal) => { await diario(tx); return 'resultado-privado'; });
  return { e, db, unidad, casos, preauth, desafio, mfa, login, diario, trabajo };
}

describe('PG local PROPUESTO: adaptador real, transacciones/ACK/restart DOBLES; ningun PG/OS/red', () => {
  it.each(['sin-flag', 'otro-protocolo', 'sin-limites', 'destino-viejo', 'extra-owner', 'sin-aprobacion'])(
    'composicion explicita rechaza %s sin construir cliente ni fallback', cambio => {
      const c = aprobacionPgDoble();
      if (cambio === 'sin-flag') Object.assign(c, { propuestaLocalAprobada: false });
      if (cambio === 'otro-protocolo') Object.assign(c, { protocolo: 'NTFS' });
      if (cambio === 'sin-limites') Object.assign(c, { limitacionesAceptadas: '' });
      if (cambio === 'destino-viejo') c.destino.database = 'samproject_expo';
      if (cambio === 'extra-owner') Object.assign(c, { propietario: 'reusar-proceso' });
      if (cambio === 'sin-aprobacion') c.aprobacionReferencia = '';
      expect(() => validarAprobacionPgLocal(c)).toThrow();
    });

  it('T1 confirmada precede callback; T2 recibo/diario atomicos; T3 conocida precede entrega', async () => {
    const s = escenarioPg(); let entregada = false;
    s.db.antes = async n => {
      expect(entregada).toBe(false);
      if (n === 2) { expect(s.db.estado.intentos[0]?.estado).toBe('PREPARADA'); expect(s.trabajo).not.toHaveBeenCalled(); }
      if (n === 3) { expect(s.db.estado.intentos[0]?.estado).toBe('CONFIRMADA'); expect(s.db.estado.eventos).toHaveLength(1); }
    };
    await expect(s.unidad.ejecutar(s.trabajo).then(r => { entregada = true; return r; })).resolves.toBe('resultado-privado');
    expect(s.db.calls).toBe(3); expect(s.trabajo).toHaveBeenCalledTimes(1);
    expect(s.db.estado.intentos[0]).toMatchObject({ estado: 'SELLADA', auditoriaReferencia: 'evento-1' });
    expect(s.db.estado.gate?.activaReferencia).toBeNull();
    expect(s.db.opciones.every(o => o.isolationLevel === 'Serializable')).toBe(true);
    expect(s.db.raw.filter(q => q.includes('FOR UPDATE'))).toHaveLength(3);
  });

  it.each([1, 2, 3])('ACK perdido aplicado T%s: ninguna entrega/retry; restart denegado aun con gate libre T3', async fase => {
    const s = escenarioPg(); s.db.fallos.set(fase, 'ACK_PERDIDO_APLICADO');
    await expect(s.unidad.ejecutar(s.trabajo)).rejects.toMatchObject({ codigo: 503 });
    expect(s.db.calls).toBe(fase); expect(s.trabajo).toHaveBeenCalledTimes(fase === 1 ? 0 : 1);
    const estado = s.db.estado.intentos[0]?.estado;
    expect(estado).toBe(fase === 1 ? 'PREPARADA' : fase === 2 ? 'CONFIRMADA' : 'SELLADA');
    await expect(s.unidad.ejecutar(s.trabajo)).rejects.toMatchObject({ codigo: 503 }); expect(s.db.calls).toBe(fase);
    const restart = new ProtocoloPgLocal(s.db, s.e.db.tiempo, aprobacionPgDoble()), otra = jest.fn();
    await expect(restart.ejecutar(otra)).rejects.toMatchObject({ codigo: 503 }); expect(otra).not.toHaveBeenCalled();
    expect(s.db.estado.intentos).toHaveLength(1); // Claim persiste incluso T3 SELLADA.
  });

  it.each([1, 2, 3])('rollback T%s: no retry ni falsa quema durable', async fase => {
    const s = escenarioPg(); s.db.fallos.set(fase, 'ROLLBACK');
    await expect(s.unidad.ejecutar(s.trabajo)).rejects.toMatchObject({ codigo: 503 });
    expect(s.db.estado.intentos).toHaveLength(fase === 1 ? 0 : 1);
    if (fase > 1) expect(s.db.estado.intentos[0]?.estado).toBe(fase === 2 ? 'PREPARADA' : 'CONFIRMADA');
    expect(s.db.estado.eventos).toHaveLength(fase === 3 ? 1 : 0);
    await expect(s.unidad.ejecutar(s.trabajo)).rejects.toMatchObject({ codigo: 503 }); expect(s.db.calls).toBe(fase);
  });

  it('dos workers compiten: un efecto; perdedor no altera intento sano (NO prueba concurrencia PG)', async () => {
    const s = escenarioPg(), otra = new ProtocoloPgLocal(s.db, s.e.db.tiempo, aprobacionPgDoble());
    let liberar!: () => void, entrar!: () => void;
    const espera = new Promise<void>(r => { liberar = r; }), entrada = new Promise<void>(r => { entrar = r; });
    const primero = s.unidad.ejecutar(async tx => { entrar(); await espera; await s.diario(tx); return 1; });
    await entrada;
    const perdedor = jest.fn(); await expect(otra.ejecutar(perdedor)).rejects.toMatchObject({ codigo: 503 });
    await expect(s.unidad.ejecutar(perdedor)).rejects.toMatchObject({ codigo: 503 });
    liberar(); await expect(primero).resolves.toBe(1); expect(perdedor).not.toHaveBeenCalled();
    expect(s.db.estado.eventos).toHaveLength(1);
    await expect(s.unidad.ejecutar(s.trabajo)).resolves.toBe('resultado-privado');
  });

  it('restart limpio tampoco retoma claim; no TTL ni borrado de marcadores', async () => {
    const s = escenarioPg(); await s.unidad.ejecutar(s.trabajo); s.e.db.avanzar(365 * 86400000);
    const r = new ProtocoloPgLocal(s.db, s.e.db.tiempo, aprobacionPgDoble());
    await expect(r.ejecutar(jest.fn())).rejects.toMatchObject({ codigo: 503 }); expect(s.db.estado.intentos).toHaveLength(1);
  });

  it.each(['epoch', 'secuencia', 'activaReferencia'] as const)('fencing %s cambiado entre T1/T2 aborta sin callback ni liberar gate', async campo => {
    const s = escenarioPg();
    // Cambio persistido MODELADO antes de crear el snapshot doble de T2.
    const original = s.db.$transaction.bind(s.db); let n = 0;
    s.db.$transaction = async (trabajo, opciones) => {
      if (++n === 2) Object.assign(s.db.estado.gate!, { [campo]: campo === 'secuencia' ? 999 : 'otro-fence' });
      return original(trabajo, opciones);
    };
    await expect(s.unidad.ejecutar(s.trabajo)).rejects.toMatchObject({ codigo: 503 });
    expect(s.trabajo).not.toHaveBeenCalled(); expect(s.db.estado.intentos[0]?.estado).toBe('PREPARADA');
  });

  it.each(['fsync', 'sync', 'recovery', 'owner', 'host', 'database', 'oid', 'systemId', 'elevada'] as const)(
    'readiness %s no verificable falla antes de callback/T2', async campo => {
      const s = escenarioPg(); Object.assign(s.db.destino, { [campo]: typeof s.db.destino[campo] === 'boolean' ? true : campo === 'oid' ? 999 : 'rechazado' });
      await expect(s.unidad.ejecutar(s.trabajo)).rejects.toMatchObject({ codigo: 503 });
      expect(s.trabajo).not.toHaveBeenCalled(); expect(s.db.estado.gate).toBeNull();
    });

  it('MFA/lectura/logout reutilizan repos/CAS reales; recibos solo referencias, sin replay de resultado', async () => {
    const s = escenarioPg(), a = await s.login();
    await expect(s.casos.autorizarLectura(s.e.c, a.credencial, 'plataforma:resumen:leer', async () => 'dato-sensible-sintetico')).resolves.toBe('dato-sensible-sintetico');
    await s.casos.salir(s.e.c, a.credencial, a.csrf);
    await expect(s.casos.validarSesion(s.e.c, a.credencial)).rejects.toMatchObject({ codigo: 401 });
    expect(s.e.db.estado.factores[0]?.ultimoPasoAceptado).not.toBeNull();
    expect(s.e.db.estado.sesiones[0]?.identificadorResumen).toBeNull();
    expect(s.db.estado.eventos.map(e => e.operacion)).toEqual(['PREAUTH', 'INICIO', 'MFA', 'SESION', 'LECTURA', 'LOGOUT', 'SESION']);
    const dump = JSON.stringify({ gate: s.db.estado.gate, intentos: s.db.estado.intentos });
    for (const secreto of [a.credencial.identificador, a.csrf, 'password-sintetico', '123456', 'dato-sensible-sintetico', 'operador@sintetico.invalid']) expect(dump).not.toContain(JSON.stringify(secreto));
    expect(s.db.estado.intentos.every(i => i.estado === 'SELLADA')).toBe(true);
  });

  it('dos desafios no reutilizan un paso; version de factor cambiada deniega sin nueva sesion', async () => {
    const s = escenarioPg(), a = await s.desafio(), b = await s.desafio();
    await s.mfa(a); await expect(s.mfa(b)).rejects.toMatchObject({ codigo: 401 });
    expect(s.e.db.estado.sesiones).toHaveLength(1);
    const t = escenarioPg(), d = await t.desafio(); t.e.db.estado.factores[0]!.version++;
    await expect(t.mfa(d)).rejects.toMatchObject({ codigo: 401 }); expect(t.e.db.estado.sesiones).toHaveLength(0);
  });

  it.each(['credencial', 'concesion'] as const)('MFA version %s obsoleta no crea sesion', async clase => {
    const s = escenarioPg(), d = await s.desafio();
    if (clase === 'credencial') s.e.db.estado.operadores[0]!.credencialVersion++;
    else s.e.db.estado.grants[0]!.version++;
    await expect(s.mfa(d)).rejects.toMatchObject({ codigo: 401 }); expect(s.e.db.estado.sesiones).toHaveLength(0);
  });

  it('doble invocacion MFA concurrente admite una; rechazo competidor no congela la admitida', async () => {
    const s = escenarioPg(), d = await s.desafio();
    const resultados = await Promise.allSettled([s.mfa(d), s.mfa(d)]);
    expect(resultados.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(s.e.db.estado.sesiones).toHaveLength(1);
    expect(s.db.estado.eventos.filter(e => e.operacion === 'MFA' && e.codigo === 200)).toHaveLength(1);
    await expect(s.mfa(d)).rejects.toMatchObject({ codigo: 401 }); // Sin replay/idempotencia publica.
  });

  it('MFA T3 aplicado ACK perdido no entrega token ni permite nuevo intento aun con gate vacio', async () => {
    const s = escenarioPg(), d = await s.desafio(); s.db.fallos.set(s.db.calls + 5, 'ACK_PERDIDO_APLICADO');
    await expect(s.mfa(d)).rejects.toMatchObject({ codigo: 503 });
    expect(s.e.db.estado.sesiones).toHaveLength(1); expect(s.db.estado.intentos.at(-1)?.estado).toBe('SELLADA');
    expect(s.db.estado.gate?.activaReferencia).toBeNull(); const calls = s.db.calls;
    await expect(s.mfa(d)).rejects.toMatchObject({ codigo: 503 }); expect(s.db.calls).toBe(calls);
    const restart = new ProtocoloPgLocal(s.db, s.e.db.tiempo, aprobacionPgDoble());
    await expect(restart.ejecutar(jest.fn())).rejects.toMatchObject({ codigo: 503 });
  });

  it.each(['diario', 'rollback', 'ack-perdido', 'P2034'] as const)('MFA %s conserva T1, no entrega ni vuelve a aceptar credenciales', async fallo => {
    const s = escenarioPg(), d = await s.desafio(); const n = s.db.calls;
    if (fallo === 'diario') s.e.db.fallarAuditoria = true;
    else s.db.fallos.set(n + 4, fallo === 'ack-perdido' ? 'ACK_PERDIDO_APLICADO' : fallo === 'P2034' ? 'P2034' : 'ROLLBACK');
    await expect(s.mfa(d)).rejects.toMatchObject({ codigo: 503 });
    expect(s.e.db.estado.sesiones).toHaveLength(fallo === 'ack-perdido' ? 1 : 0);
    expect(s.e.db.estado.factores[0]?.ultimoPasoAceptado !== null).toBe(fallo === 'ack-perdido');
    expect(s.db.estado.gate?.activaReferencia).not.toBeNull();
    const calls = s.db.calls; await expect(s.mfa(d)).rejects.toMatchObject({ codigo: 503 }); expect(s.db.calls).toBe(calls);
  });

  it.each(['revocacion', 'capacidad', 'tiempo', 'diario-ilegible'] as const)('T3 %s bloquea aunque recibo T2 exista; SELECT exists nunca concede entrega', async fallo => {
    const s = escenarioPg(), a = await s.login(), n = s.db.calls;
    s.db.antes = async c => {
      if (c !== n + 5) return;
      if (fallo === 'revocacion') s.e.db.estado.operadores[0]!.revocadoEn = new Date(s.e.db.reloj);
      if (fallo === 'capacidad') s.e.db.estado.grants[0]!.capacidades = ['SALUD_LEER'];
      if (fallo === 'tiempo') s.e.db.avanzar(900000);
      if (fallo === 'diario-ilegible') s.db.falloLecturaDiario = true;
    };
    await expect(s.casos.autorizarLectura(s.e.c, a.credencial, 'plataforma:resumen:leer', async () => 'NO_ENTREGAR')).rejects.toMatchObject({ codigo: 503 });
    expect(s.db.estado.intentos.at(-1)?.estado).toBe('CONFIRMADA'); expect(s.db.estado.gate?.activaReferencia).not.toBeNull();
  });

  it('copia aprobacion y no permite modificar destino ni inyectar propietario despues de componer', async () => {
    const e = escenarioPrisma(), db = new PgLocalDoble(e.db), c = aprobacionPgDoble();
    const u = new ProtocoloPgLocal(db, e.db.tiempo, c); c.destino.database = 'samproject_expo';
    expect(() => validarAprobacionPgLocal({ ...c, protocolo: 'NTFS' } as unknown as AprobacionPgLocal)).toThrow();
    await expect(u.ejecutar(async () => 'sin-diario')).rejects.toMatchObject({ codigo: 503 });
    expect(db.estado.intentos[0]?.estado).toBe('PREPARADA');
  });
});
