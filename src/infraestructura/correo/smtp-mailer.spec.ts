import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import { SmtpMailer } from './smtp-mailer';

jest.mock('nodemailer', () => ({ createTransport: jest.fn() }));
describe('RF03 SMTP: configuración y errores sin red ni datos sensibles', () => {
  const sendMail = jest.fn();
  const env = { RF03_CORREO_ENABLED: 'true', SMTP_HOST: 'smtp.example.invalid', SMTP_PORT: '587', SMTP_SECURE: 'false', SMTP_USER: 'synthetic', SMTP_PASS: 'synthetic', SMTP_FROM: 'qa@example.invalid' };
  const mensaje = { para: 'qa@example.invalid', asunto: 'ASUNTO_PRIVADO', html: '<p>TOKEN_PRIVADO</p>', texto: 'TOKEN_PRIVADO' };
  let log: jest.SpyInstance;
  const config = (variables: Record<string, string>) => { const c = new ConfigService(variables); jest.spyOn(c, 'get').mockImplementation((key: string) => variables[key]); return c; };
  beforeEach(() => { jest.clearAllMocks(); (nodemailer.createTransport as jest.Mock).mockReturnValue({ sendMail }); log = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined); });
  afterEach(() => { log.mockRestore(); });
  it('sin configuración permanece OFF y no construye transporte', async () => {
    expect(await new SmtpMailer(config({})).enviar(mensaje)).toBe(false);
    expect(nodemailer.createTransport).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
  });
  it('resolución del transporte es aceptación, no evidencia de entrega a buzón', async () => {
    sendMail.mockResolvedValue({ accepted: ['qa@example.invalid'] });
    expect(await new SmtpMailer(config(env)).enviar(mensaje)).toBe(true);
  });
  it.each(['ECONNREFUSED', 'EAUTH', 'ETIMEDOUT'])('fallo %s devuelve false y registra solo clase permitida', async code => {
    sendMail.mockRejectedValue(Object.assign(new Error('USUARIO_PRIVADO CLAVE_PRIVADA TOKEN_PRIVADO'), { code, response: 'DESTINATARIO_PRIVADO' }));
    expect(await new SmtpMailer(config(env)).enviar(mensaje)).toBe(false);
    expect(log).toHaveBeenCalledWith(`No se pudo confirmar el envío SMTP (${code})`);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/PRIVADO/);
  });
  it('código no confiable y excepción no Error jamás se copian al diagnóstico', async () => {
    sendMail.mockRejectedValue({ code: 'TOKEN_PRIVADO', response: 'CLAVE_PRIVADA' });
    expect(await new SmtpMailer(config(env)).enviar(mensaje)).toBe(false);
    expect(log).toHaveBeenCalledWith('No se pudo confirmar el envío SMTP (SMTP_ERROR)');
  });
});
