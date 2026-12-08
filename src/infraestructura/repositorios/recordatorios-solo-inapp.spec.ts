import { DetectorVencimientos } from '../../aplicacion/push/detector-vencimientos';
import { PushCoordinator } from '../../aplicacion/push/push-coordinator';
import type { ModoRecordatorios } from '../../dominio/puertos/vencimientos.repository';
import { PrismaService } from '../prisma/prisma.service';
import { PrismaPushOutboxRepository } from './prisma-push-outbox.repository';
import { PrismaVencimientosRepository } from './prisma-vencimientos.repository';

const ahora = new Date('2026-12-03T12:00:00Z');

/** Implementación real de coordinador/detector/adaptador/registrarAviso;
 * almacenamiento simulado con unicidad atómica, NO aislamiento PostgreSQL. */
function setup() {
  const candidato = { id: 't-ficticia', responsableId: 'u-autorizado', fechaLimite: new Date(ahora.getTime() + 86400000) };
  const identidades = new Set<string>();
  const avisos: unknown[] = [];
  const prohibido = jest.fn(() => { throw new Error('Contacto externo/outbox prohibido'); });
  const tx = {
    $queryRaw: jest.fn(async () => [{ id: candidato.id }]),
    tarea: {
      findMany: jest.fn(async () => [candidato]),
      findFirst: jest.fn(async (): Promise<{ id: string; fechaLimite: Date } | null> => candidato),
    },
    identidadAviso: { createMany: jest.fn(async ({ data }: { data: { digest: string }[] }) => {
      const digest = data[0]!.digest;
      if (identidades.has(digest)) return { count: 0 };
      identidades.add(digest);
      return { count: 1 };
    }) },
    preferenciaNotificacion: { findUnique: jest.fn(async (): Promise<{ inApp: boolean; push: boolean } | null> => ({ inApp: true, push: true })) },
    notificacion: { create: jest.fn(async (data: unknown) => { avisos.push(data); return data; }) },
    pushOutbox: { createMany: prohibido, findMany: prohibido, updateMany: prohibido },
    dispositivo: { findMany: prohibido },
  };
  const transaction = jest.fn(async (fn: (client: typeof tx) => unknown) => fn(tx));
  const repo = new PrismaVencimientosRepository({ ...tx, $transaction: transaction } as unknown as PrismaService);
  const detector = new DetectorVencimientos(repo);
  const dispatcher = { despachar: prohibido };
  const coordinator = new PushCoordinator(detector, dispatcher, () => false, () => ahora);
  return { candidato, identidades, avisos, prohibido, tx, transaction, repo, detector, dispatcher, coordinator };
}

describe('Generación explícita SOLO_INAPP sin DB, timers ni proveedores', () => {
  let reserva: jest.SpyInstance;
  beforeEach(() => {
    reserva = jest.spyOn(PrismaPushOutboxRepository.prototype, 'enTransaccion').mockImplementation(() => {
      throw new Error('No debe resolver ni reservar outbox externo');
    });
  });
  afterEach(() => { reserva.mockRestore(); });

  it('persiste con opt-in aunque push esté habilitado; repite ticks sin duplicar ni despachar', async () => {
    const s = setup();
    expect(await s.coordinator.ejecutar('SOLO_INAPP')).toEqual({ omitido: false, deteccion: 'OK', despacho: 'OMITIDO', procesadas: 0, generadas: 1 });
    expect(await s.coordinator.ejecutar('SOLO_INAPP')).toMatchObject({ generadas: 0 });
    expect(s.avisos).toEqual([{ data: { usuarioId: s.candidato.responsableId, tipo: 'TAREA_POR_VENCER', titulo: 'Tarea por vencer', cuerpo: null, tareaId: s.candidato.id, comentarioId: null } }]);
    expect(s.identidades.size).toBe(1);
    expect(s.prohibido).not.toHaveBeenCalled();
    expect(reserva).not.toHaveBeenCalled();
    expect(s.transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: 'Serializable' });
  });

  it('dos coordinadores concurrentes y reinicio conservan identidad; cambio de ventana genera otro aviso', async () => {
    const s = setup();
    const otro = new PushCoordinator(s.detector, s.dispatcher, () => false, () => ahora);
    const resultados = await Promise.all([s.coordinator.ejecutar('SOLO_INAPP'), otro.ejecutar('SOLO_INAPP')]);
    expect(resultados.reduce((n, r) => n + ('generadas' in r ? r.generadas! : 0), 0)).toBe(1);
    await new PushCoordinator(s.detector, s.dispatcher, () => false, () => ahora).ejecutar('SOLO_INAPP');
    expect(s.avisos).toHaveLength(1);
    await s.detector.ejecutar(s.candidato.fechaLimite, 100, undefined, 'SOLO_INAPP');
    expect(s.avisos).toHaveLength(2);
    expect(s.tx.notificacion.create).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ tipo: 'TAREA_VENCIDA' }) }));
    expect(s.prohibido).not.toHaveBeenCalled();
    expect(reserva).not.toHaveBeenCalled();
  });

  it.each([null, { inApp: false, push: true }])('respeta preferencia inApp %j y no reprocesa identidad consumida al activar después', async pref => {
    const s = setup();
    s.tx.preferenciaNotificacion.findUnique.mockResolvedValue(pref);
    expect(await s.coordinator.ejecutar('SOLO_INAPP')).toMatchObject({ generadas: 0 });
    s.tx.preferenciaNotificacion.findUnique.mockResolvedValue({ inApp: true, push: true });
    await s.coordinator.ejecutar('SOLO_INAPP');
    expect(s.avisos).toHaveLength(0); // Semántica antirrepetición existente, no replay de opt-out.
    expect(s.tx.preferenciaNotificacion.findUnique).toHaveBeenCalledWith({ where: { usuarioId_tipo: { usuarioId: s.candidato.responsableId, tipo: 'TAREA_POR_VENCER' } }, select: { inApp: true } });
    expect(s.prohibido).not.toHaveBeenCalled();
    expect(reserva).not.toHaveBeenCalled();
  });

  it.each(['sin membresía', 'hecha/archivada/eliminada/reasignada/fecha cambiada', 'fuera de ventana'])('no persiste: %s', async caso => {
    const s = setup();
    if (caso === 'sin membresía') s.tx.$queryRaw.mockResolvedValue([]);
    else if (caso === 'fuera de ventana') s.tx.tarea.findFirst.mockResolvedValue({ ...s.candidato, fechaLimite: new Date(ahora.getTime() + 86400001) });
    else s.tx.tarea.findFirst.mockResolvedValue(null);
    expect(await s.coordinator.ejecutar('SOLO_INAPP')).toMatchObject({ generadas: 0, despacho: 'OMITIDO' });
    expect(s.tx.identidadAviso.createMany).not.toHaveBeenCalled();
    expect(s.avisos).toHaveLength(0);
    expect(s.prohibido).not.toHaveBeenCalled();
    expect(reserva).not.toHaveBeenCalled();
  });

  it('fallo de persistencia informa ERROR sin fake failure externo ni despacho', async () => {
    const s = setup();
    s.tx.notificacion.create.mockRejectedValueOnce(new Error('persistencia fallida'));
    expect(await s.coordinator.ejecutar('SOLO_INAPP')).toMatchObject({ deteccion: 'ERROR', despacho: 'OMITIDO', procesadas: 0 });
    expect(s.prohibido).not.toHaveBeenCalled();
    expect(reserva).not.toHaveBeenCalled();
  });

  it('solapamiento local SOLO_INAPP se omite sin reservas y luego admite otro tick', async () => {
    const s = setup();
    let liberar!: () => void;
    const barrera = new Promise<void>(resolve => { liberar = resolve; });
    s.tx.$queryRaw.mockImplementationOnce(async () => {
      await barrera;
      return [{ id: s.candidato.id }];
    });
    const primero = s.coordinator.ejecutar('SOLO_INAPP');
    expect(await s.coordinator.ejecutar('SOLO_INAPP')).toEqual({ omitido: true });
    liberar();
    await primero;
    expect(await s.coordinator.ejecutar('SOLO_INAPP')).toMatchObject({ generadas: 0 });
    expect(s.avisos).toHaveLength(1);
    expect(s.prohibido).not.toHaveBeenCalled();
    expect(reserva).not.toHaveBeenCalled();
  });

  it.each([0, 101, 1.5])('SOLO_INAPP rechaza límite %s antes del escaneo', async limite => {
    const s = setup();
    await expect(s.detector.ejecutar(ahora, limite, undefined, 'SOLO_INAPP')).rejects.toThrow(RangeError);
    expect(s.tx.tarea.findMany).not.toHaveBeenCalled();
    expect(s.transaction).not.toHaveBeenCalled();
    expect(s.prohibido).not.toHaveBeenCalled();
  });

  it('modo inválido falla cerrado en las tres entradas, antes de almacenamiento/dispatcher', async () => {
    const s = setup();
    const invalido = 'solo_inapp' as ModoRecordatorios;
    await expect(s.coordinator.ejecutar(invalido)).rejects.toThrow(RangeError);
    await expect(s.detector.ejecutar(ahora, 100, undefined, invalido)).rejects.toThrow(RangeError);
    await expect(s.repo.encolarVigente(s.candidato, ahora, invalido)).rejects.toThrow(RangeError);
    expect(s.tx.tarea.findMany).not.toHaveBeenCalled();
    expect(s.transaction).not.toHaveBeenCalled();
    expect(s.prohibido).not.toHaveBeenCalled();
  });
});
