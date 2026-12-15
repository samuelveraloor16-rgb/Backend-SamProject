import { AdmisionReservaLocal, type ReservaLocalPort } from './admision-reserva-local';
import { CuotaIndisponible17C } from '../../dominio/puertos/cuota-asistente-17c.port';

describe('admisión local con reserva', () => {
  const crear = () => {
    const cuota: jest.Mocked<ReservaLocalPort> = { modoReserva: 'LOCAL_CON_LEASE', reservar: jest.fn().mockResolvedValue('RESERVADA'),
      finalizar: jest.fn().mockImplementation(async (_u, _id, ok) => ok ? 'CONFIRMADA' : 'LIBERADA') };
    const pre = { verificarActual: jest.fn().mockResolvedValue({ usuarioId: 'actor' }) };
    return { cuota, pre, admision: new AdmisionReservaLocal(pre, cuota) };
  };
  test('confirma durablemente antes de entregar éxito y mantiene identidad de operación', async () => {
    const { cuota, admision } = crear();
    await expect(admision.ejecutar(async () => ({ ok: true }), x => x.ok, () => undefined)).resolves.toEqual({ ok: true });
    const [usuario, id] = cuota.reservar.mock.calls[0]!;
    expect(usuario).toBe('actor'); expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(cuota.finalizar).toHaveBeenCalledWith(usuario, id, true);
  });
  test('fallo técnico libera una vez y conserva error sin presentar datos', async () => {
    const { cuota, admision } = crear(); const error = new Error('fallo de trabajo');
    await expect(admision.ejecutar(async () => { throw error; }, () => true, () => undefined)).rejects.toBe(error);
    expect(cuota.finalizar).toHaveBeenCalledTimes(1);
    expect(cuota.finalizar).toHaveBeenCalledWith('actor', cuota.reservar.mock.calls[0]![1], false);
  });
  test('resultado de fallo controlado también libera', async () => {
    const { cuota, admision } = crear();
    await expect(admision.ejecutar(async () => ({ ok: false }), x => x.ok, () => undefined)).resolves.toEqual({ ok: false });
    expect(cuota.finalizar.mock.calls[0]![2]).toBe(false);
  });
  test('vencimiento posterior al trabajo libera y no entrega datos', async () => {
    const { cuota, admision } = crear(); let chequeos = 0;
    await expect(admision.ejecutar(async () => 'dato', () => true, () => { if (++chequeos === 3) throw new Error('timeout'); })).rejects.toThrow('timeout');
    expect(cuota.finalizar.mock.calls[0]![2]).toBe(false);
  });
  test('commit incierto no provoca liberación especulativa', async () => {
    const { cuota, admision } = crear(); cuota.finalizar.mockRejectedValue(new CuotaIndisponible17C());
    await expect(admision.ejecutar(async () => true, x => x, () => undefined)).rejects.toBeInstanceOf(CuotaIndisponible17C);
    expect(cuota.finalizar).toHaveBeenCalledTimes(1); expect(cuota.finalizar.mock.calls[0]![2]).toBe(true);
  });
});
