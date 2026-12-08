/** Offline exclusivamente: repositorios reales, PostgreSQL/COMMIT/ACK/UTC DOBLES.
 * Ninguna llamada al protocolo público bloqueado ni desactivación de su guard. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import type { TransaccionSeguridadGlobal, UnidadSeguridadOperacionGlobal } from '../../src/dominio/puertos/seguridad-operacion-global.port';
import { DiarioPreCoreGlobal } from '../../src/infraestructura/operacion-global/prisma-auditoria-operacion-global.repository';
import { PrismaAdmisionAuthGlobal, ejecutarTrabajoSeguridad } from '../../src/infraestructura/operacion-global/transaccion-seguridad-global';
import { RechazoAdmisionConocido } from '../../src/aplicacion/operacion-global/error-seguridad-global';
import { PrismaSeguridadDoble, escenarioPrisma } from './dobles-prisma-seguridad-global';

function diarioPreparado() {
  const db = new PrismaSeguridadDoble(); let n = 0;
  let antes: (() => Promise<void>) | undefined, despues: (() => Promise<void>) | undefined;
  const unidad: UnidadSeguridadOperacionGlobal = { ejecutar: async <T>(trabajo: (tx: TransaccionSeguridadGlobal) => Promise<T>) => {
    await antes?.(); const id = `intencion_${++n}`;
    const r = await db.$transaction(tx => ejecutarTrabajoSeguridad(tx, db.tiempo, trabajo, id, true), { isolationLevel: 'Serializable' });
    await despues?.(); return r.valor;
  } };
  const diario = new DiarioPreCoreGlobal(unidad, async () => new Date(db.reloj), 'instancia_fixture', 'politica_fixture');
  return { db, diario, antes: (f?: () => Promise<void>) => { antes = f; }, despues: (f?: () => Promise<void>) => { despues = f; } };
}
function admisionPreparada() {
  const e = diarioPreparado();
  const primitivas = { resumenesConocidos: async (v: string) => [{ esquemaVersion: 'v1', resumen: Buffer.from(v).toString('base64url') }] };
  const admision = new PrismaAdmisionAuthGlobal(trabajo => e.db.$transaction(trabajo, { isolationLevel: 'Serializable' }), e.db.tiempo, primitivas, e.diario);
  return { ...e, admision };
}
afterEach(() => jest.restoreAllMocks());

describe('Diario real preparado: ventanas, cierre y ACK modelado', () => {
  test('apertura ACK, seis categorías y rollover atómico, sin heartbeat vacío', async () => {
    const e = diarioPreparado(); await e.diario.verificar();
    for (const c of ['TRANSPORTE_ORIGEN', 'ENTRADA', 'CONTEXTO_CSRF', 'CUOTA', 'CAPACIDAD_ADMISION', 'DEPENDENCIA_NO_VERIFICABLE'] as const) e.diario.rechazar(c);
    await e.diario.verificar(); expect(e.db.txs).toHaveLength(1);
    e.db.avanzar(60000); await e.diario.verificar();
    expect(e.db.estado.intervalos.map(i => i.tipo)).toEqual(['COBERTURA', 'AGREGADO', 'COBERTURA']);
    const a = e.db.estado.intervalos[1]!;
    expect([a.transporteOrigen, a.entrada, a.contextoCsrf, a.cuota, a.capacidadAdmision, a.dependenciaNoVerificable]).toEqual(Array(6).fill('1'));
    expect(a.intencionReferencia).toBe(e.db.estado.intervalos[2]!.intencionReferencia);
    expect(e.db.txs).toHaveLength(2);
  });
  test('cierre limpio en MISMO minuto flushea sin exigir fin futuro; no reabre', async () => {
    const e = diarioPreparado(); await e.diario.verificar(); e.diario.rechazar('CUOTA'); e.db.avanzar(1234);
    await e.diario.verificar(true);
    expect(e.db.estado.intervalos).toHaveLength(2);
    expect(e.db.estado.intervalos[1]).toMatchObject({ tipo: 'AGREGADO', cuota: '1', finEn: e.db.reloj });
    await e.diario.verificar(true); expect(e.db.txs).toHaveLength(2);
    await expect(e.diario.verificar()).rejects.toMatchObject({ codigo: 503 });
  });
  test('cierre sin tráfico no escribe; frontera exacta y salto de minutos no abren vacías', async () => {
    const e = diarioPreparado(); await e.diario.verificar(true); expect(e.db.txs).toHaveLength(0);
    const f = diarioPreparado(); await f.diario.verificar(); f.db.avanzar(180000); await f.diario.verificar();
    expect(f.db.estado.intervalos.map(i => i.tipo)).toEqual(['COBERTURA', 'AGREGADO', 'COBERTURA']);
    expect(f.db.estado.intervalos[1]!.finEn!.getTime() - f.db.estado.intervalos[0]!.inicioEn.getTime()).toBe(60000);
  });
  test('ACK concurrente pausa503 sin tercera ventana; espera se agrega como capacidad', async () => {
    const e = diarioPreparado(); await e.diario.verificar(); e.db.avanzar(60000);
    let liberar!: () => void, enAck!: () => void;
    const esperando = new Promise<void>(r => { enAck = r; }); const ack = new Promise<void>(r => { liberar = r; });
    e.despues(async () => { enAck(); await ack; }); const operacion = e.diario.verificar(); await esperando;
    await expect(e.diario.verificar()).rejects.toMatchObject({ codigo: 503 }); expect(e.db.txs).toHaveLength(2);
    liberar(); await operacion; e.despues(); e.db.avanzar(60000); await e.diario.verificar();
    expect(e.db.estado.intervalos[3]).toMatchObject({ tipo: 'AGREGADO', capacidadAdmision: '1' });
  });
  test('ACK conocido tardío no sirve cobertura expirada; nueva petición puede rollover', async () => {
    const e = diarioPreparado(); e.despues(async () => { e.db.avanzar(60000); });
    await expect(e.diario.verificar()).rejects.toBeInstanceOf(RechazoAdmisionConocido);
    e.despues(); await e.diario.verificar(); expect(e.db.estado.intervalos).toHaveLength(3);
  });
  test.each(['INCIERTO_APLICADO', 'INCIERTO_ABORTADO', 'P2034'] as const)('%s terminal sin retry ni otro flush', async commit => {
    const e = diarioPreparado(); await e.diario.verificar(); e.db.avanzar(60000); e.db.commit = commit;
    await expect(e.diario.verificar()).rejects.toMatchObject({ codigo: 503 }); const n = e.db.txs.length;
    e.db.commit = 'NORMAL'; await expect(e.diario.verificar()).rejects.toMatchObject({ codigo: 503 }); expect(e.db.txs).toHaveLength(n);
    expect(e.db.estado.intervalos).toHaveLength(commit === 'INCIERTO_APLICADO' ? 3 : 1);
  });
  test('sin margen conocido PRE T1 restaura ventana, no confunde con error TX', async () => {
    const e = diarioPreparado(); await e.diario.verificar(); e.diario.rechazar('ENTRADA'); e.db.avanzar(60000);
    e.antes(async () => { throw new RechazoAdmisionConocido(503); });
    await expect(e.diario.verificar()).rejects.toBeInstanceOf(RechazoAdmisionConocido);
    expect(e.db.txs).toHaveLength(1); e.antes(); await e.diario.verificar(); expect(e.db.estado.intervalos[1]!.entrada).toBe('1');
  });
  test('clock rollback incluso dentro del minuto cierra conservador, sin escribir de nuevo', async () => {
    const e = diarioPreparado(); e.db.avanzar(1000); await e.diario.verificar(); e.db.avanzar(-1);
    await expect(e.diario.verificar()).rejects.toMatchObject({ codigo: 503 }); e.db.avanzar(1);
    await expect(e.diario.verificar()).rejects.toMatchObject({ codigo: 503 }); expect(e.db.txs).toHaveLength(1);
  });
});

describe('Admisión exterior real preparada con repositorios y TX/ACK dobles', () => {
  test('referencia servidor sesión→bootstrap cuenta una; libera/reactiva vuelo sin autoridad RAM', async () => {
    const e = admisionPreparada(), req = {};
    await e.admision.admitirSolicitud('request_fixture', '127.0.0.1', false, req);
    await e.admision.finalizarSolicitud(req); expect(e.db.estado.ips[0]!.enVuelo).toBe(0);
    await e.admision.admitirSolicitud('request_fixture', '127.0.0.1', false, req);
    expect(e.db.estado.admision[0]!.solicitudesEn).toHaveLength(1); expect(e.db.estado.ips[0]!.enVuelo).toBe(1);
    await e.admision.finalizarSolicitud(req); await e.admision.finalizarSolicitud(req); expect(e.db.estado.ips[0]!.enVuelo).toBe(0);
  });
  test('concurrentes misma referencia cuentan una, otra identidad no reutiliza permiso', async () => {
    const e = admisionPreparada(), req = {};
    await Promise.all(Array.from({ length: 3 }, () => e.admision.admitirSolicitud('r1', '127.0.0.1', false, req)));
    expect(e.db.estado.admision[0]!.solicitudesEn).toHaveLength(1);
    await expect(e.admision.admitirSolicitud('r2', '127.0.0.1', false, req)).rejects.toMatchObject({ codigo: 503 });
  });
  test('30/IP, negativas solo deniegan: flood no escribe/TX ni empuja deadline', async () => {
    let monotono = 0; jest.spyOn(performance, 'now').mockImplementation(() => monotono);
    const e = admisionPreparada();
    for (let n = 0; n < 30; n++) { const r = {}; await e.admision.admitirSolicitud(`r${n}`, '127.0.0.1', false, r); await e.admision.finalizarSolicitud(r); }
    await expect(e.admision.admitirSolicitud('denegada', '127.0.0.1', false, {})).rejects.toMatchObject({ codigo: 429, reintentarEnSegundos: 60 });
    const n = e.db.txs.length, estado = structuredClone(e.db.estado);
    for (let i = 0; i < 40; i++) await expect(e.admision.admitirSolicitud(`d${i}`, '127.0.0.1', false, {})).rejects.toMatchObject({ codigo: 429 });
    expect(e.db.txs).toHaveLength(n); expect(e.db.estado).toEqual(estado);
    monotono = 60000; e.db.avanzar(60000); await e.admision.admitirSolicitud('recuperada', '127.0.0.1', false, {});
    expect(e.db.estado.admision[0]!.solicitudesEn).toHaveLength(1);
  });
  test('reserva emisión T0 fija TTL, solicitud y cuota sobreviven abortar T2', async () => {
    const e = admisionPreparada(), req = {};
    await e.admision.admitirSolicitud('r1', '127.0.0.1', false, req); await e.admision.prepararOperacion(req, 'PREAUTH');
    const tiempos = e.admision.tiemposEmision(req), antes = structuredClone(e.db.estado);
    expect(tiempos.expiraEn.getTime() - tiempos.creadoEn.getTime()).toBe(300000);
    await expect(e.db.$transaction(async () => { throw Error('T2_ABORTADA'); }, { isolationLevel: 'Serializable' })).rejects.toThrow('T2_ABORTADA');
    expect(e.db.estado).toEqual(antes); expect(e.db.estado.contextos[0]).toMatchObject({ reservaSolicitud: 'r1', unidadActiva: true, identificadorResumen: null });
    e.db.avanzar(1000); await e.admision.prepararOperacion(req, 'PREAUTH'); expect(e.admision.tiemposEmision(req)).toEqual(tiempos);
    expect(e.db.estado.admision[0]!.emisionesEn).toHaveLength(1);
  });
  test('ACK T0 incierto aplicado cierra sin retry; no confundir error TX con cuota', async () => {
    const e = admisionPreparada(); await e.diario.verificar(); e.db.commit = 'INCIERTO_APLICADO';
    await expect(e.admision.admitirSolicitud('r1', '127.0.0.1', false, {})).rejects.toMatchObject({ codigo: 503 });
    const n = e.db.txs.length; expect(e.db.estado.admision[0]!.solicitudesEn).toHaveLength(1); e.db.commit = 'NORMAL';
    await expect(e.admision.admitirSolicitud('r2', '127.0.0.1', false, {})).rejects.toMatchObject({ codigo: 503 }); expect(e.db.txs).toHaveLength(n);
  });
  test('pool vencido se recupera legítimamente sin purga/evicción viva ni blackout manual', async () => {
    const e = admisionPreparada(), now = e.db.reloj;
    e.db.estado.ips = Array.from({ length: 300 }, (_, i) => ({ posicion: i + 1, version: 1, aliasResumenes: [JSON.stringify(['v1', `ip_${i}`])],
      observadoEn: now, retenidaHasta: now, enVuelo: i === 0 ? 0 : 1, solicitudesEn: [], emisionesEn: [] }));
    await e.admision.admitirSolicitud('r1', '127.0.0.1', false, {});
    expect(e.db.estado.ips).toHaveLength(300); expect(e.db.estado.ips[0]).toMatchObject({ posicion: 1, enVuelo: 1, version: 3 });
    expect(e.db.estado.ips.slice(1).every(i => i.version === 1)).toBe(true);
  });
  test('cache301 acotada no borra negativas vigentes al llenarse; jamás autoriza', async () => {
    jest.spyOn(performance, 'now').mockReturnValue(0);
    const e = admisionPreparada(), now = e.db.reloj;
    e.db.estado.ips = Array.from({ length: 300 }, (_, i) => ({ posicion: i + 1, version: 1,
      aliasResumenes: [JSON.stringify(['v1', Buffer.from(JSON.stringify(['COMPARTIDA', `ip${i}`])).toString('base64url')])],
      observadoEn: now, retenidaHasta: new Date(now.getTime() + 900000), enVuelo: 0, solicitudesEn: Array(30).fill(now), emisionesEn: [] }));
    for (let i = 0; i < 300; i++) await expect(e.admision.admitirSolicitud(`r${i}`, `ip${i}`, false, {})).rejects.toMatchObject({ codigo: 429 });
    await expect(e.admision.admitirSolicitud('extra', 'ip_extra', false, {})).rejects.toMatchObject({ codigo: 503 });
    const n = e.db.txs.length;
    await expect(e.admision.admitirSolicitud('otra', 'ip0', false, {})).rejects.toMatchObject({ codigo: 429 }); expect(e.db.txs).toHaveLength(n);
    expect(e.db.estado.admision[0]!.solicitudesEn).toHaveLength(0);
  });
  test('liberación por TTL preserva hijo vivo y elimina material expirado, NO filas', async () => {
    const e = admisionPreparada(), req = {}; await e.admision.admitirSolicitud('r1', '127.0.0.1', false, req);
    await e.admision.prepararOperacion(req, 'PREAUTH'); const padre = e.db.estado.contextos[0]!;
    padre.consumidoEn = new Date(e.db.reloj); padre.reservaSolicitud = null;
    e.db.estado.contextos.push({ ...padre, referenciaInterna: 'hijo_fixture', clase: 'DESAFIO_MFA', contextoReferencia: padre.referenciaInterna,
      unidadActiva: false, consumidoEn: null, expiraEn: new Date(e.db.reloj.getTime() + 600000) });
    e.db.avanzar(300000); await e.admision.admitirSolicitud('r2', '127.0.0.1', false, {});
    expect(e.db.estado.contextos[0]!.unidadActiva).toBe(true);
    e.db.avanzar(300000); await e.admision.admitirSolicitud('r3', '127.0.0.1', false, {});
    expect(e.db.estado.contextos).toHaveLength(2); expect(e.db.estado.contextos.every(c => !c.unidadActiva && c.consumidoEn !== null)).toBe(true);
  });
});

describe('Presupuesto/autoridad y delta SQL estáticos, NO sintaxis PostgreSQL acreditada', () => {
  test.each([false, true])('verificable=%s sin margen no admite trabajo normal ni crea efectos', async verificable => {
    const e = escenarioPrisma(); e.db.presupuesto = { verificable, margen: false }; const trabajo = jest.fn();
    await expect(e.db.$transaction(tx => ejecutarTrabajoSeguridad(tx, e.db.tiempo, trabajo, 'intencion'), { isolationLevel: 'Serializable' })).rejects.toMatchObject({ codigo: 503 });
    expect(trabajo).not.toHaveBeenCalled(); expect(e.db.estado.diario).toHaveLength(0);
  });
  test('purga solo con prueba independiente, recibo individual en mismo T2/reserva cierre', async () => {
    const e = escenarioPrisma(); e.db.presupuesto.margen = false; e.db.purgados = 3;
    const autoridad = { verificar: jest.fn(async () => ({ actoReferencia: 'acto', autorizacionReferencia: 'autorizacion_independiente', ejecutorReferencia: 'custodio' })) };
    const r = await e.db.$transaction(tx => ejecutarTrabajoSeguridad(tx, e.db.tiempo, async t => t.auditoria.purgarAutorizado!('acto', 'request', autoridad), 'intencion', true), { isolationLevel: 'Serializable' });
    expect(r.valor).toBe(3); expect(autoridad.verificar).toHaveBeenCalledWith('acto', 'request');
    expect(e.db.estado.diario[0]).toMatchObject({ operacion: 'MANTENIMIENTO_CLI', actoCliAutorizacionReferencia: 'autorizacion_independiente' });
  });
  test('string de acto sin autoridad NO llama purga ni deja evento', async () => {
    const e = escenarioPrisma(); const autoridad = { verificar: jest.fn(async () => null) };
    await expect(e.db.$transaction(tx => ejecutarTrabajoSeguridad(tx, e.db.tiempo,
      async t => t.auditoria.purgarAutorizado!('acto_cliente', 'request', autoridad), 'intencion', true), { isolationLevel: 'Serializable' })).rejects.toMatchObject({ codigo: 503 });
    expect(e.db.estado.diario).toHaveLength(0);
  });
  test('allowlist32 LAB y desconocido no inventan identidad durable desde texto', async () => {
    const e = escenarioPrisma(); const lookup = async (identificador: string) => e.db.$transaction(tx => ejecutarTrabajoSeguridad(tx, e.db.tiempo, async t => {
      const o = await t.operadores.buscarPorIdentificador(identificador);
      await t.auditoria.anexar({ actor: { preauthReferenciaNoReversible: 'servidor' }, operacion: 'INICIO', capacidad: null,
        ocurridoEn: new Date(e.db.reloj), ambito: { categoria: 'AUTENTICACION', referenciaOpaca: null }, resultado: 'RECHAZADO', codigo: 401, requestId: 'request', actoCli: null }); return o;
    }, 'intencion'), { isolationLevel: 'Serializable' });
    expect((await lookup('arbitrario')).valor).toBeNull(); expect(e.db.estado.admision[0]!.operadores).toEqual(['operador-prueba']);
    e.db.estado.admision[0]!.operadores = Array.from({ length: 33 }, (_, i) => `op${i}`);
    await expect(lookup(e.db.estado.operadores[0]!.identificadorInterno)).rejects.toMatchObject({ codigo: 503 });
  });
  test('delta incluye presupuesto conjunto, fin parcial, NULL failclosed y purga90d/sin gate/root DELETE', () => {
    const sql = readFileSync(path.resolve(__dirname, '../../docs/borradores/B1_B_AUTH_PRIVADA.NO_EJECUTAR.sql'), 'utf8');
    for (const t of ['operadores_globales', 'concesiones_globales', 'factores_totp_globales', 'sesiones_operacion_global', 'contextos_temporales_globales',
      'limites_globales', 'eventos_auditoria_operacion_global', 'raices_aead_globales', 'usos_aead_globales', 'admision_auth_global', 'plazas_ip_auth_global',
      'gate_ensayo_pg_local', 'intentos_ensayo_pg_local', 'intervalos_auditoria_auth_global']) expect(sql).toContain(`'${t}'`);
    expect(sql).toContain('AUTH_B1_CANONICO_NO_CONVERGE'); expect(sql).toContain('"csrfFormatoVersion" IS NOT NULL');
    expect(sql.indexOf('AUTH_B1_DESTINO_NO_VACIO')).toBeLessThan(sql.indexOf('DROP COLUMN "pasosConsumidos"'));
    expect(sql).toContain('"tipo" = \'AGREGADO\''); expect(sql).toContain('"finEn" <= "inicioEn" + interval \'60 seconds\'');
    expect(sql).toContain('"finEn" IS NOT NULL AND "finEn"<=t-interval \'90 days\'');
    expect(sql).not.toMatch(/DELETE FROM public\.(gate_ensayo_pg_local|raices_aead_globales|factores_totp_globales|usos_aead_globales)/);
    // Checks de contrato de texto, deliberadamente NO parser de sintaxis PG.
  });
  test('snapshots nuevos son watermark, no contador inventado de pasos quemados', () => {
    const root = path.resolve(__dirname, '../..');
    for (const p of ['harness/pg-local/resources.ts', 'harness/operacion-global/ejecutar.ts']) {
      const s = readFileSync(path.join(root, p), 'utf8'); expect(s).toContain('ultimoPasoAceptado'); expect(s).not.toContain('pasosConsumidos');
    }
  });
});
