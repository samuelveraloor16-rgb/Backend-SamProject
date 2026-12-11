import { Logger } from '@nestjs/common';
import { SCHEDULE_INTERVAL_OPTIONS, SCHEDULER_NAME } from '@nestjs/schedule/dist/schedule.constants';
import { PushCoordinator } from '../../aplicacion/push/push-coordinator';
import { InappReminderScheduler } from './inapp-reminder-scheduler';

describe('Recordatorios internos automáticos', () => {
  afterEach(() => jest.restoreAllMocks());

  it('registra el intervalo existente de 60s y no ejecuta al construir', () => {
    const ejecutar = jest.fn();
    new InappReminderScheduler({ ejecutar } as unknown as PushCoordinator);
    expect(ejecutar).not.toHaveBeenCalled();
    expect(Reflect.getMetadata(SCHEDULE_INTERVAL_OPTIONS, InappReminderScheduler.prototype.tick)).toEqual({ timeout: 60_000 });
    expect(Reflect.getMetadata(SCHEDULER_NAME, InappReminderScheduler.prototype.tick)).toBe('rf21-inapp-reminders');
  });

  it('usa exclusivamente SOLO_INAPP aun con envío externo apagado', async () => {
    const dispatcher = { despachar: jest.fn() };
    const detector = { ejecutar: jest.fn().mockResolvedValue({ examinados: 1, encolados: 1, siguiente: null }) };
    const coordinator = new PushCoordinator(detector, dispatcher, () => false);
    await new InappReminderScheduler(coordinator).tick();
    expect(detector.ejecutar).toHaveBeenCalledWith(expect.any(Date), 100, undefined, 'SOLO_INAPP');
    expect(dispatcher.despachar).not.toHaveBeenCalled();
  });

  it('omite solapamientos y retoma una nueva corrida al finalizar', async () => {
    let completar!: (value: { examinados: number; encolados: number; siguiente: null }) => void;
    const detector = { ejecutar: jest.fn().mockImplementationOnce(() => new Promise(resolve => { completar = resolve; }))
      .mockResolvedValue({ examinados: 0, encolados: 0, siguiente: null }) };
    const scheduler = new InappReminderScheduler(new PushCoordinator(detector, { despachar: jest.fn() }, () => false));
    const primera = scheduler.tick();
    await scheduler.tick();
    expect(detector.ejecutar).toHaveBeenCalledTimes(1);
    completar({ examinados: 0, encolados: 0, siguiente: null });
    await primera;
    await scheduler.tick();
    expect(detector.ejecutar).toHaveBeenCalledTimes(2);
  });

  it('sanitiza fallos y no mata el timer', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const ejecutar = jest.fn().mockRejectedValueOnce(new Error('secreto SQL')).mockResolvedValue({ omitido: false, deteccion: 'ERROR' });
    const scheduler = new InappReminderScheduler({ ejecutar } as unknown as PushCoordinator);
    await scheduler.tick();
    await scheduler.tick();
    expect(warn).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('secreto');
  });
});
