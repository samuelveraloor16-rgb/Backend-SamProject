import type { EventoAuditoriaOperacionGlobal } from '../../src/dominio/puertos/auditoria-operacion-global.repository';
import type { TransaccionSeguridadGlobal } from '../../src/dominio/puertos/seguridad-operacion-global.port';
import { PrismaUnidadSeguridadGlobal } from '../../src/infraestructura/operacion-global/prisma-unidad-seguridad-global';
import { validarEventoGlobal } from '../../src/infraestructura/operacion-global/prisma-auditoria-operacion-global.repository';
import { escenarioPrisma } from './dobles-prisma-seguridad-global';

const capacidad = 'plataforma:resumen:leer' as const;
type Escenario = ReturnType<typeof escenarioPrisma>;
function evento(e: Escenario): EventoAuditoriaOperacionGlobal {
  return { actor: { operadorReferencia: 'operador-prueba' }, operacion: 'SESION', capacidad: null,
    ocurridoEn: new Date(e.db.reloj), ambito: { categoria: 'AUTENTICACION', referenciaOpaca: null }, resultado: 'ACEPTADO',
    codigo: 200, requestId: e.c.requestId, actoCli: null };
}
const diario = async (e: Escenario, tx: TransaccionSeguridadGlobal) => tx.auditoria.anexar(evento(e));

describe('Persistencia global PRIVADA Prisma real con DOBLES (ningun PG)', () => {
  it('flujo completo persiste solo resumenes, vinculos/versiones y sobres; todos los callbacks Serializable', async () => {
    const e = escenarioPrisma(); const a = await e.login();
    expect(e.db.estado.sesiones).toHaveLength(1);
    const s = e.db.estado.sesiones[0]!;
    expect(s).toMatchObject({ audiencia: 'samproject-operacion', credencialVersion: 1, factorVersion: 1, concesionVersion: 1, mfaVerificada: true,
      csrfFormatoVersion: 'DOBLE_NO_ES_CIFRADO', csrfClaveReferencia: 'sin-clave-real' });
    expect(s.identificadorResumen).not.toBe(a.credencial.identificador);
    const dump = JSON.stringify(e.db.estado);
    expect(dump).not.toContain(a.credencial.identificador); expect(dump).not.toContain(a.csrfSesion);
    expect(e.db.estado.contextos.every(c => c.identificadorResumen === null && c.csrfResumen === null && c.navegadorResumen === null)).toBe(true);
    expect(e.db.estado.factores[0]!.ultimoPasoAceptado).toBe(Math.floor(e.db.reloj.getTime() / 30000));
    expect(e.db.opciones.every(o => o.isolationLevel === 'Serializable')).toBe(true);
    expect(e.barrera.cerrada).toBe(false);
    expect(e.db.estado.diario.map(d => d.operacion)).toEqual(['PREAUTH', 'INICIO', 'MFA', 'SESION']);
  });

  it('no hay sesion ni autoridad antes de MFA; vinculo desafio no admite preauth cruzado', async () => {
    const e = escenarioPrisma(); const d = await e.desafio(); const otro = await e.preauth();
    expect(e.db.estado.sesiones).toHaveLength(0);
    const f = e.db.estado.contextos.find(c => c.clase === 'DESAFIO_MFA')!;
    expect(f).toMatchObject({ operadorReferencia: 'operador-prueba', credencialVersion: 1, factorVersion: 1, concesionVersion: 1, contextoReferencia: expect.any(String) });
    await expect(e.casos.verificarMfa(e.c, otro.preauth, d.csrfMfa, { desafioId: d.desafioId, respuestaMfa: '123456' })).rejects.toMatchObject({ codigo: 403 });
    expect(e.db.estado.sesiones).toHaveLength(0); expect(e.db.estado.factores[0]!.ultimoPasoAceptado).toBeNull();
  });

  it.each(['operador', 'grant', 'factor', 'credencial-version', 'grant-version', 'factor-version', 'grant-id', 'sin-caps', 'factor-no-confirmado', 'sin-sobre', 'dos-grants', 'dos-factores'] as const)(
    '%s cambiado entre password y MFA deniega sin sesion', async cambio => {
      const e = escenarioPrisma(); const d = await e.desafio();
      const o = e.db.estado.operadores[0]!; const g = e.db.estado.grants[0]!; const f = e.db.estado.factores[0]!;
      if (cambio === 'operador') o.revocadoEn = e.db.reloj;
      if (cambio === 'grant') g.revocadaEn = e.db.reloj;
      if (cambio === 'factor') f.revocadoEn = e.db.reloj;
      if (cambio === 'credencial-version') o.credencialVersion++;
      if (cambio === 'grant-version') g.version++;
      if (cambio === 'factor-version') f.version++;
      if (cambio === 'grant-id') g.concesionReferencia = 'otro-grant';
      if (cambio === 'sin-caps') g.capacidades = [];
      if (cambio === 'factor-no-confirmado') f.confirmadoEn = null;
      if (cambio === 'sin-sobre') { f.secretoSobreCifrado = null; f.secretoFormatoVersion = null; f.secretoClaveReferencia = null; f.secretoClaveVersion = null; }
      if (cambio === 'dos-grants') e.db.estado.grants.push({ ...g, concesionReferencia: 'grant-ambiguo', version: 2 });
      if (cambio === 'dos-factores') e.db.estado.factores.push({ ...f, version: 2 });
      await expect(e.mfa(d)).rejects.toMatchObject({ codigo: 401 }); expect(e.db.estado.sesiones).toHaveLength(0);
    });

  it('revocacion/versionado justo antes de crear se detecta aun dentro de la frontera final', async () => {
    const e = escenarioPrisma(); const d = await e.desafio();
    e.db.antesSesionCreate = estado => { estado.grants[0]!.version++; };
    await expect(e.mfa(d)).rejects.toMatchObject({ codigo: 503 });
    expect(e.db.estado.sesiones).toHaveLength(0); expect(e.barrera.cerrada).toBe(true);
  });

  it.each(['desafio-consumido', 'factor-replay', 'contexto-quemado'] as const)('CAS perdido %s despues de lectura aborta TODO, no confirma parciales', async caso => {
    const e = escenarioPrisma(); const d = await e.desafio(); let cambiado = false;
    e.db.antesUpdate = (tabla, estado) => {
      if (cambiado) return;
      if (caso === 'factor-replay' && tabla === 'factores') { cambiado = true; estado.factores[0]!.ultimoPasoAceptado = Math.floor(e.db.reloj.getTime() / 30000); }
      if (caso === 'desafio-consumido' && tabla === 'contextos' && estado.factores[0]!.ultimoPasoAceptado !== null) {
        cambiado = true; estado.contextos.find(c => c.clase === 'DESAFIO_MFA')!.consumidoEn = e.db.reloj;
      }
      if (caso === 'contexto-quemado' && tabla === 'contextos' && estado.factores[0]!.ultimoPasoAceptado !== null) {
        cambiado = true; estado.contextos.find(c => c.clase === 'PREAUTH')!.identificadorResumen = null;
      }
    };
    await expect(e.mfa(d)).rejects.toMatchObject({ codigo: 503 });
    expect(e.db.estado.sesiones).toHaveLength(0); expect(e.barrera.cerrada).toBe(true);
  });

  it('CAS de factor usa marca anterior y version activa; desafio y contexto se consumen en el MISMO tx', async () => {
    const e = escenarioPrisma(); await e.login();
    const tx = e.db.txs.find(t => jest.mocked(t.factorTotpGlobal.updateMany).mock.calls.length > 0)!;
    expect(tx.factorTotpGlobal.updateMany).toHaveBeenCalledWith({ where: { operadorReferencia: 'operador-prueba', version: 1,
      revocadoEn: null, confirmadoEn: e.db.estado.factores[0]!.confirmadoEn, ultimoPasoAceptado: null },
      data: { ultimoPasoAceptado: Math.floor(e.db.reloj.getTime() / 30000) } });
    expect(tx.contextoTemporalGlobal.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ clase: 'DESAFIO_MFA', consumidoEn: null, credencialVersion: 1, factorVersion: 1, concesionVersion: 1 }) }));
    expect(tx.contextoTemporalGlobal.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ clase: 'PREAUTH', consumidoEn: expect.any(Date), identificadorResumen: expect.any(String) }) }));
    expect(tx.eventoAuditoriaOperacionGlobal.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ operacion: 'MFA' }) }));
    expect(tx.sesionOperacionGlobal.create).toHaveBeenCalledTimes(1);
  });

  it('segundo desafio no reutiliza ni retrocede watermark del factor', async () => {
    const e = escenarioPrisma(); const a = await e.desafio(); const b = await e.desafio();
    await e.mfa(a); await expect(e.mfa(b)).rejects.toMatchObject({ codigo: 401 });
    expect(e.db.estado.sesiones).toHaveLength(1);
    e.db.avanzar(1000); // Atraso de fallo vigente; no borrarlo para probar replay.
    const actual = Math.floor(e.db.reloj.getTime() / 30000); e.deps.totp.pasosCoincidentes.mockResolvedValue([actual - 1]);
    const c = await e.desafio(); await expect(e.mfa(c)).rejects.toMatchObject({ codigo: 401 });
    expect(e.db.estado.factores[0]!.ultimoPasoAceptado).toBe(actual);
  });

  it('dos solicitudes simultaneas: gate doble exclusivo permite solo una; NO evidencia de concurrencia PG', async () => {
    const e = escenarioPrisma(); const d = await e.desafio();
    const r = await Promise.allSettled([e.mfa(d), e.mfa(d)]);
    expect(r.filter(v => v.status === 'fulfilled')).toHaveLength(1); expect(e.db.estado.sesiones).toHaveLength(1);
    expect(e.db.estado.diario.filter(v => v.operacion === 'MFA' && v.codigo === 200)).toHaveLength(1);
  });

  it.each(['NORMAL', 'INCIERTO_APLICADO', 'INCIERTO_ABORTADO', 'P2034'] as const)('commit %s: solo confirmado libera entrega, nunca retry', async commit => {
    const e = escenarioPrisma(); const d = await e.desafio(); e.db.commit = commit; const antes = e.db.txs.length;
    const resultado = e.mfa(d);
    if (commit === 'NORMAL') await expect(resultado).resolves.toHaveProperty('respuesta.operador');
    else {
      await expect(resultado).rejects.toMatchObject({ codigo: 503, message: 'Seguridad no verificable' });
      expect(e.barrera.cerrada).toBe(true);
      // Nueva UOW comparte gate (simula reinicio con la obligacion durable),
      // aunque el commit pudiera haber persistido la sesion: NADIE la autoriza.
      const otra = new PrismaUnidadSeguridadGlobal(e.db, e.db.tiempo, e.barrera);
      const trabajar = jest.fn(); await expect(otra.ejecutar(trabajar)).rejects.toMatchObject({ codigo: 503 }); expect(trabajar).not.toHaveBeenCalled();
    }
    expect(e.db.txs.length - antes).toBe(1);
    expect(e.db.estado.sesiones).toHaveLength(commit === 'NORMAL' || commit === 'INCIERTO_APLICADO' ? 1 : 0);
    // NO se afirma que rollback PG conserve quemas: gate cerrado las sustituye.
    if (commit === 'INCIERTO_ABORTADO') expect(e.db.estado.factores[0]!.ultimoPasoAceptado).toBeNull();
  });

  it('fallo al confirmar gate despues de commit no entrega aunque la sesion exista', async () => {
    const e = escenarioPrisma(); const d = await e.desafio(); e.barrera.fallarConfirmacion = true;
    await expect(e.mfa(d)).rejects.toMatchObject({ codigo: 503 });
    expect(e.db.estado.sesiones).toHaveLength(1); expect(e.barrera.cerrada).toBe(true);
  });

  it.each(['diario', 'crear-sesion'] as const)('fallo %s hace rollback y gate cerrado impide replay tras fallo de emision/auditoria', async fallo => {
    const e = escenarioPrisma(); const d = await e.desafio(); const prev = structuredClone(e.db.estado);
    e.db.fallarAuditoria = fallo === 'diario'; e.db.fallarSesion = fallo === 'crear-sesion';
    await expect(e.mfa(d)).rejects.toMatchObject({ codigo: 503 }); expect(e.db.estado).toEqual(prev);
    e.db.fallarAuditoria = false; e.db.fallarSesion = false;
    await expect(e.mfa(d)).rejects.toMatchObject({ codigo: 503 }); expect(e.barrera.cerrada).toBe(true);
  });

  it.each(['PREAUTH', 'INICIO', 'LECTURA', 'LOGOUT', 'REVOCACION'] as const)('auditoria falla en %s: rollback de efectos; ninguna entrega', async fase => {
    const e = escenarioPrisma(); const a = ['LECTURA', 'LOGOUT', 'REVOCACION'].includes(fase) ? await e.login() : null;
    const p = fase === 'INICIO' ? await e.preauth() : null; const anterior = structuredClone(e.db.estado);
    e.db.fallarAuditoria = true;
    const promesa = fase === 'PREAUTH' ? e.preauth() : p ? e.casos.iniciarPassword(e.c, p.preauth, p.csrf, { identificador: 'operador@sintetico.invalid', contrasena: 'password-sintetico' })
      : fase === 'LECTURA' ? e.casos.autorizarLectura(e.c, a!.credencial, capacidad, async () => 'NO_ENTREGAR')
        : fase === 'LOGOUT' ? e.casos.salir(e.c, a!.credencial, a!.csrfSesion) : e.casos.revocar(e.c, 'acto-administrativo-verificado', 'operador-prueba');
    await expect(promesa).rejects.toMatchObject({ codigo: 503 }); expect(e.db.estado).toEqual(anterior); expect(e.barrera.cerrada).toBe(true);
  });

  it('sesion rotada pierde todos los resumenes/sobre; nunca rota otra identidad', async () => {
    const e = escenarioPrisma(); const a = await e.login(); e.db.avanzar(30000); await e.login(a.credencial);
    const vieja = e.db.estado.sesiones.find(s => s.revocadaEn !== null)!;
    expect(vieja).toMatchObject({ identificadorResumen: null, identificadorEsquemaVersion: null, csrfResumen: null, csrfEsquemaVersion: null,
      csrfSobreCifrado: null, csrfFormatoVersion: null, csrfClaveReferencia: null, csrfClaveVersion: null });
    await expect(e.casos.validarSesion(e.c, a.credencial)).rejects.toMatchObject({ codigo: 401 });
  });

  it.each([899999, 900000, 3599999, 3600000])('tiempos DB limite %s, GET nunca refresca', async ms => {
    const e = escenarioPrisma(); const a = await e.login(); const s = e.db.estado.sesiones[0]!;
    if (ms > 900000) s.ultimaActividadValidaEn = new Date(e.db.reloj.getTime() + 3000000);
    const antes = structuredClone(s); e.db.avanzar(ms);
    const p = e.casos.validarSesion(e.c, a.credencial);
    if (ms === 899999 || ms === 3599999) await expect(p).resolves.toMatchObject({ mfaVerificada: true });
    else await expect(p).rejects.toMatchObject({ codigo: 401 });
    expect(e.db.estado.sesiones[0]).toEqual(antes);
  });

  it('actividad CAS renueva solo actividad/version y revalida identidad/grant/factor antes de escribir', async () => {
    const e = escenarioPrisma(); const a = await e.login(); const original = structuredClone(e.db.estado.sesiones[0]!);
    e.db.avanzar(600000); e.actividad.verificar.mockResolvedValue(true);
    await e.casos.autorizarLectura(e.c, a.credencial, capacidad, async () => 'minimizado', 'accion-servidor');
    const s = e.db.estado.sesiones[0]!;
    expect(s.version).toBe(2); expect(s.ultimaActividadValidaEn).toEqual(e.db.reloj);
    expect(s.creadaEn).toEqual(original.creadaEn); expect(s.expiraAbsolutaEn).toEqual(original.expiraAbsolutaEn);
    const tx = e.db.txs.at(-1)!;
    expect(tx.sesionOperacionGlobal.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ version: 1, credencialVersion: 1, factorVersion: 1, concesionVersion: 1, revocadaEn: null, invalidadaEn: null }),
      data: { ultimaActividadValidaEn: e.db.reloj, version: { increment: 1 } },
    }));
  });

  it('version de actividad concurrente o revocada no revive sesion; CAS falla cerrado', async () => {
    const e = escenarioPrisma(); const a = await e.login(); e.actividad.verificar.mockResolvedValue(true);
    e.db.antesUpdate = (tabla, estado) => { if (tabla === 'sesiones') estado.sesiones[0]!.version++; };
    await expect(e.casos.autorizarLectura(e.c, a.credencial, capacidad, async () => 'NO_ENTREGAR', 'accion-servidor')).rejects.toMatchObject({ codigo: 503 });
    expect(e.db.estado.sesiones[0]!.version).toBe(1);
  });

  it('revocacion operador anula identidad/grants/factor/sesiones/desafios/contextos, diario en mismo tx; no Usuario', async () => {
    const e = escenarioPrisma(); const a = await e.login(); const d = await e.desafio();
    await e.casos.revocar(e.c, 'acto-administrativo-verificado', 'operador-prueba');
    expect(e.db.estado.operadores[0]).toMatchObject({ revocadoEn: e.db.reloj, credencialVersion: 2 });
    expect(e.db.estado.grants[0]).toMatchObject({ revocadaEn: e.db.reloj });
    expect(e.db.estado.factores[0]).toMatchObject({ revocadoEn: e.db.reloj, secretoSobreCifrado: null, secretoClaveReferencia: null });
    expect(e.db.estado.sesiones.every(s => s.identificadorResumen === null && s.csrfSobreCifrado === null)).toBe(true);
    expect(e.db.estado.contextos.every(s => s.identificadorResumen === null && s.csrfResumen === null && s.navegadorResumen === null)).toBe(true);
    expect(e.db.estado.diario.at(-1)).toMatchObject({ operacion: 'REVOCACION', codigo: 204, actoCliAutorizacionReferencia: 'autorizacion-independiente-prueba' });
    await expect(e.casos.validarSesion(e.c, a.credencial)).rejects.toMatchObject({ codigo: 401 });
    await expect(e.mfa(d)).rejects.toMatchObject({ codigo: 401 });
    expect(Object.keys(e.db.txs.at(-1)!)).not.toContain('usuario');
  });

  it.each(['INCIERTO_APLICADO', 'INCIERTO_ABORTADO'] as const)('revocacion con commit %s deniega TODO hasta reconciliacion sin simular durabilidad inexistente', async commit => {
    const e = escenarioPrisma(); const a = await e.login(); e.db.commit = commit;
    await expect(e.casos.revocar(e.c, 'acto-administrativo-verificado', 'operador-prueba')).rejects.toMatchObject({ codigo: 503 });
    e.db.commit = 'NORMAL'; await expect(e.casos.validarSesion(e.c, a.credencial)).rejects.toMatchObject({ codigo: 503 });
    expect(e.db.estado.grants[0]!.revocadaEn !== null).toBe(commit === 'INCIERTO_APLICADO');
  });

  it('clases/audiencias ajenas y resumen en otro esquema no autentican; JWT no llega a persistencia como Usuario', async () => {
    const e = escenarioPrisma(); const a = await e.login(); const antes = e.db.txs.length;
    await expect(e.casos.validarSesion(e.c, { clase: 'JWT_MOVIL', identificador: a.credencial.identificador } as unknown as typeof a.credencial)).rejects.toMatchObject({ codigo: 401 });
    e.db.estado.sesiones[0]!.audiencia = 'samproject-movil';
    await expect(e.casos.validarSesion(e.c, a.credencial)).rejects.toMatchObject({ codigo: 401 });
    e.db.estado.sesiones[0]!.audiencia = 'samproject-operacion'; e.db.estado.sesiones[0]!.identificadorEsquemaVersion = 'otro-esquema';
    await expect(e.casos.validarSesion(e.c, a.credencial)).rejects.toMatchObject({ codigo: 401 });
    expect(e.db.txs.length - antes).toBe(3);
  });

  it('CAS limites crea con skipDuplicates, version previa exacta y ventana compartida de fallos', async () => {
    const e = escenarioPrisma(); const p = await e.preauth();
    for (let n = 0; n < 5; n++) {
      await expect(e.casos.iniciarPassword(e.c, p.preauth, p.csrf, { identificador: 'operador@sintetico.invalid', contrasena: 'incorrecto' })).rejects.toMatchObject({ codigo: 401 });
      e.db.avanzar(16000);
    }
    await expect(e.casos.iniciarPassword(e.c, p.preauth, p.csrf, { identificador: 'operador@sintetico.invalid', contrasena: 'password-sintetico' })).rejects.toMatchObject({ codigo: 429 });
    expect(e.db.estado.limites.find(l => l.clase === 'IDENTIFICADOR')).toMatchObject({ version: 5, ocurrenciasEn: expect.any(Array) });
    expect(e.db.txs.some(tx => jest.mocked(tx.limiteGlobal.createMany).mock.calls.some(([a]) => a.skipDuplicates === true))).toBe(true);
    expect(e.db.txs.some(tx => jest.mocked(tx.limiteGlobal.updateMany).mock.calls.some(([a]) => a.where?.version === 4))).toBe(true);
  });

  it('CAS perdido limite no permite callback ni overwrite; no retry', async () => {
    const e = escenarioPrisma(); const a = await e.login();
    await e.casos.autorizarLectura(e.c, a.credencial, capacidad, async () => 'primera');
    e.db.antesUpdate = (tabla, estado) => { if (tabla === 'limites') estado.limites.find(l => l.clase === 'LECTURAS_OPERADOR')!.version++; };
    const leer = jest.fn(); await expect(e.casos.autorizarLectura(e.c, a.credencial, capacidad, leer)).rejects.toMatchObject({ codigo: 503 }); expect(leer).not.toHaveBeenCalled();
  });

  it('CAS creacion limite duplicada o version obsoleta retorna false sin sobrescribir', async () => {
    const e = escenarioPrisma(); const sujeto = { esquemaVersion: 'doble-prueba', resumen: 'hash-sintetico-no-token' };
    await e.unidad.ejecutar(async tx => {
      const l = { sujetoResumen: sujeto, clase: 'LECTURAS_OPERADOR' as const, ocurrenciasEn: [new Date(e.db.reloj)], version: 1 };
      expect(await tx.sesiones.registrarLimiteAtomico(l, null)).toBe(true);
      expect(await tx.sesiones.registrarLimiteAtomico(l, null)).toBe(false);
      expect(await tx.sesiones.registrarLimiteAtomico({ ...l, version: 3 }, 2)).toBe(false);
      await diario(e, tx);
    });
    expect(e.db.estado.limites).toHaveLength(1); expect(e.db.estado.limites[0]!.version).toBe(1);
  });

  it('rotacion no consume una sesion anterior de otra identidad', async () => {
    const e = escenarioPrisma(); const a = await e.login(); e.db.estado.sesiones[0]!.operadorReferencia = 'operador-ajeno'; e.db.avanzar(30000);
    const d = await e.desafio();
    await expect(e.mfa(d, a.credencial)).rejects.toMatchObject({ codigo: 401 });
    expect(e.db.estado.sesiones[0]!.revocadaEn).toBeNull(); expect(e.db.estado.sesiones).toHaveLength(1);
  });

  it('logout invalida solo la sesion elegida, no otra sesion del operador', async () => {
    const e = escenarioPrisma(); const a = await e.login(); e.db.avanzar(30000); const b = await e.login();
    await e.casos.salir(e.c, a.credencial, a.csrfSesion);
    await expect(e.casos.validarSesion(e.c, a.credencial)).rejects.toMatchObject({ codigo: 401 });
    await expect(e.casos.validarSesion(e.c, b.credencial)).resolves.toMatchObject({ mfaVerificada: true });
    expect(e.db.estado.sesiones.filter(s => s.invalidadaEn !== null)).toHaveLength(1);
    expect(e.db.estado.grants[0]!.revocadaEn).toBeNull();
  });

  it.each(['factor-parcial', 'sesion-parcial', 'fecha-grant-futura'] as const)('datos persistidos corruptos %s fallan cerrados', async caso => {
    const e = escenarioPrisma(); const a = await e.login(); const leer = jest.fn();
    if (caso === 'factor-parcial') e.db.estado.factores[0]!.secretoClaveVersion = null;
    if (caso === 'sesion-parcial') e.db.estado.sesiones[0]!.csrfClaveReferencia = null;
    if (caso === 'fecha-grant-futura') e.db.estado.grants[0]!.revisadaEn = new Date(e.db.reloj.getTime() + 1);
    await expect(e.casos.autorizarLectura(e.c, a.credencial, capacidad, leer)).rejects.toMatchObject({ codigo: caso === 'fecha-grant-futura' ? 401 : 503 });
    expect(leer).not.toHaveBeenCalled();
  });

  it.each([299999, 300000])('TTL desafio en %sms no se extiende por consultar/contar', async ms => {
    const e = escenarioPrisma(); const d = await e.desafio(); const expira = e.db.estado.contextos.find(c => c.clase === 'DESAFIO_MFA')!.expiraEn;
    e.db.avanzar(ms);
    if (ms < 300000) await expect(e.mfa(d)).resolves.toHaveProperty('respuesta.operador');
    else await expect(e.mfa(d)).rejects.toMatchObject({ codigo: 401 });
    expect(e.db.estado.contextos.find(c => c.clase === 'DESAFIO_MFA')!.expiraEn).toEqual(expira);
  });

  it('cinco intentos MFA se conservan; sexto no crea sesion ni mueve plazo', async () => {
    const e = escenarioPrisma(); const d = await e.desafio();
    for (let n = 0; n < 5; n++) {
      await expect(e.casos.verificarMfa(e.c, d.preauth, d.csrfMfa, { desafioId: d.desafioId, respuestaMfa: '000000' })).rejects.toMatchObject({ codigo: 401 }); e.db.avanzar(16000);
    }
    await expect(e.mfa(d)).rejects.toMatchObject({ codigo: 401 });
    expect(e.db.estado.contextos.find(c => c.clase === 'DESAFIO_MFA')!.intentos).toBe(5); expect(e.db.estado.sesiones).toHaveLength(0);
  });

  it('reloj regresivo/invalido no usa reloj local; cero fallback ni entrega', async () => {
    const e = escenarioPrisma(); e.db.reloj = new Date(NaN);
    await expect(e.preauth()).rejects.toMatchObject({ codigo: 503 }); expect(e.db.estado.contextos).toHaveLength(0);
    const otra = escenarioPrisma();
    await expect(otra.unidad.ejecutar(async tx => { await diario(otra, tx); otra.db.avanzar(-1); return tx.reloj.ahora(); })).rejects.toMatchObject({ codigo: 503 });
  });

  it('expiracion durante auditoria MFA bloquea emision antes de commit', async () => {
    const e = escenarioPrisma(); const d = await e.desafio(); e.db.auditoriaAvanzaMs = 900000;
    await expect(e.mfa(d)).rejects.toMatchObject({ codigo: 503 }); expect(e.db.estado.sesiones).toHaveLength(0); expect(e.barrera.cerrada).toBe(true);
  });

  it('callback sin auditoria y errores de auditoria capturados no autorizan; handles tx no sobreviven', async () => {
    const e = escenarioPrisma(); await expect(e.unidad.ejecutar(async () => 'NO_ENTREGAR')).rejects.toMatchObject({ codigo: 503 });
    const otra = escenarioPrisma(); otra.db.fallarAuditoria = true;
    await expect(otra.unidad.ejecutar(async tx => {
      try { await diario(otra, tx); } catch { /* atacante/callback defectuoso no puede permitir */ }
      otra.db.fallarAuditoria = false; await diario(otra, tx); return 'NO_ENTREGAR';
    })).rejects.toMatchObject({ codigo: 503 });
    const limpia = escenarioPrisma(); let escapado: TransaccionSeguridadGlobal | undefined;
    await limpia.unidad.ejecutar(async tx => { escapado = tx; await diario(limpia, tx); });
    await expect(escapado!.operadores.buscarPorReferencia('operador-prueba')).rejects.toMatchObject({ codigo: 503 });
  });

  it('repo MFA revalida desafio/identidad aunque se invoque directamente sin servicio', async () => {
    const e = escenarioPrisma(); const a = await e.login(); e.db.avanzar(30000); const d = await e.desafio();
    e.db.estado.grants[0]!.version++; // Cambio persistido ANTES del callback, no chequeado por el servicio.
    await e.unidad.ejecutar(async tx => {
      const s = await tx.sesiones.buscarPorResumen(await e.primitivas.resumir(a.credencial.identificador, 'SESION')); expect(s).not.toBeNull();
      const desaf = await tx.sesiones.obtenerDesafio(await e.primitivas.resumir(d.desafioId, 'DESAFIO')); expect(desaf).not.toBeNull();
      const auditoria: EventoAuditoriaOperacionGlobal = { ...evento(e), operacion: 'MFA' };
      expect(await tx.sesiones.confirmarMfaYRotarAtomico({ contextoReferencia: desaf!.contextoReferencia, desafioReferencia: desaf!.referenciaInterna,
        pasoTotpVerificado: Math.floor(e.db.reloj.getTime() / 30000), marcaAnterior: null, sesionAnteriorReferencia: null, requestId: e.c.requestId, auditoria,
        nuevaSesion: { ...s!, referenciaInterna: 'sesion-no-autorizar', identificadorResumen: { esquemaVersion: 'doble-SESION', resumen: 'resumen-nuevo-no-token' },
          creadaEn: new Date(e.db.reloj), ultimaActividadValidaEn: new Date(e.db.reloj), expiraAbsolutaEn: new Date(e.db.reloj.getTime() + 3600000) },
      })).toBe('RECHAZADA');
      await diario(e, tx);
    });
    expect(e.db.estado.sesiones).toHaveLength(1);
    expect(e.db.estado.contextos.find(c => c.clase === 'DESAFIO_MFA' && c.consumidoEn === null)).toBeDefined();
    expect(e.db.estado.factores[0]!.ultimoPasoAceptado).not.toBeNull();
  });
});

describe('Diario Prisma allowlist/minimizacion estricta', () => {
  it.each(['password', 'code', 'secrets', 'tokenHash', 'email', 'payload', 'detalle', 'simbolo', 'actor-doble', 'actor-extra', 'cli-extra', 'cli-incompleto', 'fecha-string', 'codigo-string', 'operacion-objeto', 'ambito-extra', 'ref-pii', 'request-id-pii', 'resultado-inconsistente', 'accessor'])(
    'rechaza %s ANTES de create; no JSON libre', async caso => {
      const e = escenarioPrisma(); const original = evento(e); let malo: object = original;
      if (['password', 'code', 'secrets', 'tokenHash', 'email', 'payload', 'detalle'].includes(caso)) malo = { ...original, [caso]: 'NO_PERSISTIR' };
      if (caso === 'simbolo') malo = { ...original, [Symbol('secret')]: 'NO' };
      if (caso === 'actor-doble') malo = { ...original, actor: { operadorReferencia: 'op', preauthReferenciaNoReversible: 'otro' } };
      if (caso === 'actor-extra') malo = { ...original, actor: { operadorReferencia: 'op', tokenHash: 'NO' } };
      if (caso === 'cli-extra') malo = { ...original, actoCli: { actoReferencia: 'a', autorizacionReferencia: 'b', ejecutorReferencia: 'c', password: 'NO' } };
      if (caso === 'cli-incompleto') malo = { ...original, actoCli: { actoReferencia: 'a' } };
      if (caso === 'fecha-string') malo = { ...original, ocurridoEn: e.db.reloj.toISOString() };
      if (caso === 'codigo-string') malo = { ...original, codigo: '200' };
      if (caso === 'operacion-objeto') malo = { ...original, operacion: { toString: () => 'MFA' } };
      if (caso === 'ambito-extra') malo = { ...original, ambito: { ...original.ambito, code: 'NO' } };
      if (caso === 'ref-pii') malo = { ...original, actor: { operadorReferencia: 'email@sintetico.invalid' } };
      if (caso === 'request-id-pii') malo = { ...original, requestId: 'email@sintetico.invalid' };
      if (caso === 'resultado-inconsistente') malo = { ...original, codigo: 401 };
      if (caso === 'accessor') malo = Object.defineProperty({ ...original }, 'codigo', { get: () => { throw new Error('NO ejecutar getter'); } });
      expect(() => validarEventoGlobal(malo)).toThrow('Seguridad no verificable');
      await expect(e.unidad.ejecutar(async tx => { await tx.auditoria.anexar(malo as EventoAuditoriaOperacionGlobal); return 'NO'; })).rejects.toMatchObject({ codigo: 503 });
      expect(e.db.txs[0]!.eventoAuditoriaOperacionGlobal.create).not.toHaveBeenCalled();
    });

  it('anexa exclusivamente columnas tipadas, actor sin FK; no update/delete/limpieza', async () => {
    const e = escenarioPrisma(); await e.unidad.ejecutar(async tx => diario(e, tx));
    expect(e.db.estado.diario[0]).toEqual({ operadorReferencia: 'operador-prueba', preauthReferenciaNoReversible: null, operacion: 'SESION', capacidad: null,
      ocurridoEn: e.db.reloj, ambitoCategoria: 'AUTENTICACION', ambitoReferenciaOpaca: null, resultado: 'ACEPTADO', codigo: 200,
      requestId: e.c.requestId, actoCliReferencia: null, actoCliAutorizacionReferencia: null, actoCliEjecutorReferencia: null });
    expect(Object.keys(e.db.txs[0]!.eventoAuditoriaOperacionGlobal)).toEqual(['create']);
    e.db.estado.operadores = []; expect(e.db.estado.diario).toHaveLength(1); // Doble sin FK; schema tampoco la declara.
  });
});
