import { AsistenteUniversalController } from './asistente-universal.controller';
import { credencialVerificada17B2 } from './jwt-17b2.guard';
import { validarConsultaUniversal } from './consulta-universal.dto';

jest.mock('./jwt-17b2.guard', () => ({ Jwt17B2Guard: class {}, credencialVerificada17B2: jest.fn() }));

describe('frontera universal: validación unitaria complementaria al registro HTTP', () => {
  const credential = { token: 'jwt-verificado', usuarioId: 'actor' };
  const clave='11111111-1111-4111-8111-111111111111';
  const req = { headers: { 'content-type': 'application/json','idempotency-key':clave }, query: {} };
  const res = { setHeader: jest.fn() };
  beforeEach(() => { jest.resetAllMocks(); });
  test('no acepta identidad suministrada por el cuerpo', () => {
    expect(() => validarConsultaUniversal({ pregunta: 'avance', vista: { tipo: 'INICIO' }, usuarioId: 'otro' })).toThrow();
  });
  test('rechaza getters en cuerpo o vista sin ejecutarlos', () => {
    const getter = jest.fn(() => 'INICIO');
    const vista = Object.defineProperty({}, 'tipo', { enumerable: true, get: getter });
    expect(() => validarConsultaUniversal({ pregunta: 'avance', vista })).toThrow();
    expect(getter).not.toHaveBeenCalled();
  });
  test('rechaza credencial ausente antes de llamar al servicio', () => {
    const servicio = { consultar: jest.fn() };
    const controller = new AsistenteUniversalController(servicio);
    expect(() => controller.consultar(req as never, res as never, { pregunta: 'avance', vista: { tipo: 'INICIO' } })).toThrow();
    expect(servicio.consultar).not.toHaveBeenCalled();
  });
  test('entrega la credencial verificada y vista sin elevar privilegios', async () => {
    jest.mocked(credencialVerificada17B2).mockReturnValue(credential);
    const servicio = { consultar: jest.fn().mockResolvedValue({ respuesta: 'aclaración' }) };
    const controller = new AsistenteUniversalController(servicio);
    await expect(controller.consultar(req as never, res as never, { pregunta: 'avance', vista: { tipo: 'PROYECTO', id: 'p' } }))
      .resolves.toEqual({ respuesta: 'aclaración' });
    expect(servicio.consultar).toHaveBeenCalledWith(credential, { pregunta: 'avance', vista: { tipo: 'PROYECTO', id: 'p' } },clave);
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
  });
  test('rechaza id de conversación alterado y miembros extra en vista', () => {
    expect(() => validarConsultaUniversal({ pregunta: 'x', vista: { tipo: 'MI_DIA' }, conversacionId: 'otra-cuenta' })).toThrow();
    expect(() => validarConsultaUniversal({ pregunta: 'x', vista: { tipo: 'PROYECTO', id: 'p', administrador: true } })).toThrow();
  });
});
