import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { CORREO_VERIFICACION_SENDER } from '../../dominio/puertos/verificacion-correo.port';
import { VerificacionSmtp, VERIFICACION_SMTP_PROVIDER } from './verificacion-smtp';

const compartida = { SMTP_CONFIG_SOURCE: 'SHARED', SMTP_HOST: 'smtp.example.org', SMTP_PORT: '587', SMTP_SECURE: 'false',
  SMTP_USER: 'usuario', SMTP_PASS: 'secreto-fixture', SMTP_FROM: 'noreply@example.org' };
const mensaje = { para: 'ana@example.com', nombre: 'Ana', enlace: 'samproject://verify-email?token=fixture', ttlMinutos: 30 };

describe('VerificacionSmtp', () => {
  it('se compone con Nest sin pedir una dependencia Function', async () => {
    const modulo = await Test.createTestingModule({ providers: [
      { provide: ConfigService, useValue: new ConfigService(compartida) },
      VERIFICACION_SMTP_PROVIDER,
    ] }).compile();
    expect(modulo.get(CORREO_VERIFICACION_SENDER)).toBeInstanceOf(VerificacionSmtp);
    await modulo.close();
  });

  it('queda OFF por defecto sin crear transporte ni egress', async () => {
    const crear = jest.fn();
    const smtp = new VerificacionSmtp(new ConfigService(compartida), crear);
    await expect(smtp.enviar(mensaje)).resolves.toBe(false);
    expect(crear).not.toHaveBeenCalled();
  });

  it('gate propio usa SMTP compartido con TLS estricto y transporte inyectable', async () => {
    const sendMail = jest.fn().mockResolvedValue({ accepted: ['ana@example.com'] });
    const crear = jest.fn((opciones: Record<string, unknown>) => { void opciones; return { sendMail }; });
    const smtp = new VerificacionSmtp(new ConfigService({ ...compartida, VERIFICACION_CORREO_ENABLED: 'true' }), crear);
    await expect(smtp.enviar(mensaje)).resolves.toBe(true);
    expect(crear.mock.calls[0]![0]).toMatchObject({ requireTLS: true, tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' } });
    expect(sendMail).toHaveBeenCalledTimes(1);
  });
});
