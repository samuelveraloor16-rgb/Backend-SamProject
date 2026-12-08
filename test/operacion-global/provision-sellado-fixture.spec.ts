/** Repos/protocolo/cripto reales, exclusivamente transacciones/ACK DOBLES. */
import { CriptografiaSeguridadGlobal } from '../../src/infraestructura/operacion-global/criptografia-seguridad-global';
import { NucleoProtocoloPgLocal, ProtocoloPgLocal } from '../../src/infraestructura/operacion-global/pg-local/protocolo-pg-local';
import { aliasSelladoSintetico, provisionarSelladoSintetico, ReservaAeadProvision } from '../../harness/pg-local/provision-sellado';
import { aprobacionPgDoble, PgLocalDoble } from './dobles-pg-local';

const clave = { claveReferencia: 'ram-fixture', claveVersion: 'v1', dominio: 'sobre-totp' as const };
const semilla = Buffer.alloc(20, 9);
function montar() {
  const db = new PgLocalDoble(); db.seguridad.estado.admision = [];
  const protocolo = new NucleoProtocoloPgLocal(db, db.seguridad.tiempo, aprobacionPgDoble());
  const reserva = new ReservaAeadProvision(protocolo);
  const crypt = new CriptografiaSeguridadGlobal({ activa: { referencia: 'ram-fixture', version: 'v1' },
    claves: [{ referencia: 'ram-fixture', version: 'v1', material: Buffer.alloc(32, 11) }] }, reserva);
  const provision = jest.fn(async (tx: Parameters<Parameters<typeof reserva.definirProvision>[0]>[0]) => {
    await provisionarSelladoSintetico(tx, { operador: 'fixture_test', ahora: db.seguridad.reloj,
      aliasResumen: aliasSelladoSintetico({ esquemaVersion: 'sg1:ram-fixture:v1:ORIGEN_RED', resumen: 'sintetico' }) });
  });
  reserva.definirProvision(provision);
  const trabajo = jest.fn(async (tx: Parameters<Parameters<typeof reserva.ejecutar>[0]>[0]) => {
    await tx.auditoria.anexar({ actor: { preauthReferenciaNoReversible: 'fixture_test' }, operacion: 'PREAUTH', capacidad: null,
      ocurridoEn: db.seguridad.reloj, ambito: { categoria: 'AUTENTICACION', referenciaOpaca: null },
      resultado: 'ACEPTADO', codigo: 200, requestId: 'fixture_test', actoCli: null });
  });
  return { db, protocolo, reserva, crypt, provision, trabajo };
}
describe('Provisión sintética ligada a gate/epoch y a la MISMA intención T1/T2/T3', () => {
  test('T1 reserva+ACK; solo T2 revalidada permite cifrar; T3 invalida permiso sobrante', async () => {
    const s = montar();
    expect(() => s.crypt.protegerFactor(semilla, 'fixture_test', 1)).toThrow();
    const permiso = await s.crypt.reservarSellados('sobre-totp', 2);
    expect(s.db.calls).toBe(1);
    expect(s.db.estado.intentos).toHaveLength(1);
    expect(s.db.estado.intentos[0]).toMatchObject({ estado: 'PREPARADA', aeadCantidad: 2, aeadDesde: 0, aeadHasta: 2 });
    expect(s.db.estado.usos).toHaveLength(4);
    expect(s.db.seguridad.estado.admision[0]?.operadores).toEqual(['fixture_test']);
    expect(s.db.seguridad.estado.ips).toHaveLength(1);
    expect(s.reserva.permisoVigente(permiso)).toBe(false);
    expect(() => s.crypt.protegerFactor(semilla, 'fixture_test', 1, permiso)).toThrow();
    const id = s.db.estado.intentos[0]!.id;
    await s.reserva.ejecutar(async tx => {
      expect(s.db.calls).toBe(2); expect(s.db.estado.gate?.activaReferencia).toBe(id);
      expect(s.crypt.protegerFactor(semilla, 'fixture_test', 1, permiso).formatoVersion).toBe('sg1-a256gcm');
      await s.trabajo(tx);
    }, permiso);
    expect(s.db.calls).toBe(3); expect(s.db.estado.intentos).toHaveLength(1);
    expect(s.db.estado.intentos[0]).toMatchObject({ id, estado: 'SELLADA' });
    expect(s.db.estado.gate?.activaReferencia).toBeNull();
    expect(s.db.raw.filter(q => q.includes('FOR UPDATE'))).toHaveLength(3);
    expect(s.reserva.permisoVigente(permiso)).toBe(false);
    expect(() => s.crypt.protegerFactor(semilla, 'fixture_test', 1, permiso)).toThrow();
    expect(s.db.estado.usos.find(u => u.dominio === 'TOTP')?.usados).toBe(2);
  });
  test.each(['epoch', 'owner', 'active', 'sequence', 'intention'] as const)('cambio %s antes de T2 deniega antes de cifrado', async cambio => {
    const s = montar(), permiso = await s.crypt.reservarSellados('sobre-totp', 1);
    const g = s.db.estado.gate!;
    if (cambio === 'epoch') g.epoch = 'otra';
    if (cambio === 'owner') g.propietario = 'otro';
    if (cambio === 'active') g.activaReferencia = null;
    if (cambio === 'sequence') g.secuencia++;
    if (cambio === 'intention') s.db.estado.intentos[0]!.estado = 'SELLADA';
    await expect(s.reserva.ejecutar(s.trabajo, permiso)).rejects.toMatchObject({ codigo: 503 });
    expect(s.trabajo).not.toHaveBeenCalled();
    expect(s.reserva.permisoVigente(permiso)).toBe(false);
    expect(s.db.estado.usos.find(u => u.dominio === 'TOTP')?.usados).toBe(1);
  });
  test('aborto T2 quema reserva T1 sin restituir contador ni repetir callback', async () => {
    const s = montar(), permiso = await s.crypt.reservarSellados('sobre-totp', 1);
    s.db.fallos.set(2, 'ROLLBACK');
    await expect(s.reserva.ejecutar(async tx => {
      s.crypt.protegerFactor(semilla, 'fixture_test', 1, permiso); await s.trabajo(tx);
    }, permiso)).rejects.toMatchObject({ codigo: 503 });
    expect(s.db.estado.intentos[0]?.estado).toBe('PREPARADA'); expect(s.db.estado.eventos).toHaveLength(0);
    expect(s.db.estado.usos.find(u => u.dominio === 'TOTP')?.usados).toBe(1);
    await expect(s.reserva.ejecutar(s.trabajo, permiso)).rejects.toMatchObject({ codigo: 503 });
    expect(s.db.calls).toBe(2); expect(s.trabajo).toHaveBeenCalledTimes(1);
  });
  test.each([1, 2, 3])('ACK incierto T%s failclosed sinretry', async fase => {
    const s = montar(); s.db.fallos.set(fase, 'ACK_PERDIDO_APLICADO');
    const operacion = async () => {
      const permiso = await s.crypt.reservarSellados('sobre-totp', 1);
      await s.reserva.ejecutar(async tx => {
        s.crypt.protegerFactor(semilla, 'fixture_test', 1, permiso); await s.trabajo(tx);
      }, permiso);
    };
    await expect(operacion()).rejects.toMatchObject({ codigo: 503 });
    await expect(operacion()).rejects.toMatchObject({ codigo: 503 });
    expect(s.db.calls).toBe(fase); expect(s.provision).toHaveBeenCalledTimes(1);
    expect(s.db.estado.usos.find(u => u.dominio === 'TOTP')?.usados).toBe(1);
    expect(s.reserva.permisoVigente({ clase: 'RESERVA_AEAD_CONFIRMADA' })).toBe(false);
  });
  test('protocolo público bloquea también provisión/conocida/ejecutarEnTx sin tocar cliente', async () => {
    const s = montar(), publico = new ProtocoloPgLocal(s.db, s.db.seguridad.tiempo, aprobacionPgDoble());
    const trabajo = jest.fn(); const permiso = { clase: 'RESERVA_AEAD_CONFIRMADA' as const };
    await expect(publico.reservarConfirmada(clave, 1, permiso)).rejects.toMatchObject({ codigo: 503 });
    await expect(publico.reservarProvision(clave, 1, permiso, trabajo)).rejects.toMatchObject({ codigo: 503 });
    await expect(publico.conocida(trabajo)).rejects.toMatchObject({ codigo: 503 });
    await expect(publico.ejecutarEnTx(trabajo, permiso)).rejects.toMatchObject({ codigo: 503 });
    expect(trabajo).not.toHaveBeenCalled(); expect(s.db.calls).toBe(0);
  });
});
