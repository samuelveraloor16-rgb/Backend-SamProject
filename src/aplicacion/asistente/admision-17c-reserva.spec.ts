import { AdmisionAsistente17C } from './admision-17c';
import type { ReservaLocalPort } from '../../dominio/puertos/cuota-reserva-local.port';

test('17C usa reserva local opt-in y libera resultado fallido sin tocar caminos legacy', async () => {
  const cuota: jest.Mocked<ReservaLocalPort> = { modoReserva: 'LOCAL_CON_LEASE',
    reservar: jest.fn().mockResolvedValue('RESERVADA'), finalizar: jest.fn().mockResolvedValue('LIBERADA') };
  const verificar = jest.fn().mockResolvedValue({ usuarioId: 'actor' });
  const resultado = { ok: false, error: { tipo: 'INTERNO' } };
  await expect(new AdmisionAsistente17C({ verificarActual: verificar }, cuota).ejecutar(async () => resultado))
    .resolves.toEqual(resultado);
  expect(verificar).toHaveBeenCalledTimes(1);
  expect(cuota.finalizar).toHaveBeenCalledWith('actor', cuota.reservar.mock.calls[0]![1], false);
});

test('17C no devuelve éxito si falla la confirmación', async () => {
  const cuota: jest.Mocked<ReservaLocalPort> = { modoReserva: 'LOCAL_CON_LEASE',
    reservar: jest.fn().mockResolvedValue('RESERVADA'), finalizar: jest.fn().mockRejectedValue(new Error('commit')) };
  await expect(new AdmisionAsistente17C({ verificarActual: async () => ({ usuarioId: 'actor' }) }, cuota)
    .ejecutar(async () => ({ ok: true }))).rejects.toThrow('commit');
  expect(cuota.finalizar).toHaveBeenCalledTimes(1);
  expect(cuota.finalizar.mock.calls[0]![2]).toBe(true);
});
