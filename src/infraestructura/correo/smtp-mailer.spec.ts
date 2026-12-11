import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import { SmtpMailer } from './smtp-mailer';

jest.mock('nodemailer', () => ({ createTransport: jest.fn() }));
describe('RF03 SMTP: configuración y errores sin red ni datos sensibles', () => {
  const sendMail = jest.fn();
  const mensaje = { para: 'qa@example.invalid', asunto: 'ASUNTO_PRIVADO', html: '<p>TOKEN_PRIVADO</p>', texto: 'TOKEN_PRIVADO' };
  let log: jest.SpyInstance;
  beforeEach(() => { jest.clearAllMocks(); (nodemailer.createTransport as jest.Mock).mockReturnValue({ sendMail }); log = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined); });
  afterEach(() => { log.mockRestore(); });
  it('sin configuración usa SMTP loopback dev sin autenticación; no mock de entrega', () => {
    new SmtpMailer(new ConfigService({}));
    expect(nodemailer.createTransport).toHaveBeenCalledWith({ host: '127.0.0.1', port: 1025, secure: false, auth: undefined });
    expect(sendMail).not.toHaveBeenCalled();
  });
  it('resolución del transporte es aceptación, no evidencia de entrega a buzón', async () => {
    sendMail.mockResolvedValue({ accepted: ['qa@example.invalid'] });
    expect(await new SmtpMailer(new ConfigService({})).enviar(mensaje)).toBe(true);
  });
  it.each(['ECONNREFUSED', 'EAUTH', 'ETIMEDOUT'])('fallo %s devuelve false y registra solo clase permitida', async code => {
    sendMail.mockRejectedValue(Object.assign(new Error('USUARIO_PRIVADO CLAVE_PRIVADA TOKEN_PRIVADO'), { code, response: 'DESTINATARIO_PRIVADO' }));
    expect(await new SmtpMailer(new ConfigService({})).enviar(mensaje)).toBe(false);
    expect(log).toHaveBeenCalledWith(`No se pudo confirmar el envío SMTP (${code})`);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/PRIVADO/);
  });
  it('código no confiable y excepción no Error jamás se copian al diagnóstico', async () => {
    sendMail.mockRejectedValue({ code: 'TOKEN_PRIVADO', response: 'CLAVE_PRIVADA' });
    expect(await new SmtpMailer(new ConfigService({})).enviar(mensaje)).toBe(false);
    expect(log).toHaveBeenCalledWith('No se pudo confirmar el envío SMTP (SMTP_ERROR)');
  });
});
