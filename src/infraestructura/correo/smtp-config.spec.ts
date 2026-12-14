import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import nodemailer from 'nodemailer';
import { smtpConfig, type SmtpVariables } from './smtp-config';
import { configuracionCorreo, Rf21Smtp } from './rf21-smtp';
import { SmtpMailer } from './smtp-mailer';
import { CorreoModule } from './correo.module';
import { CorreoDispatcher } from '../../aplicacion/correo/correo-dispatcher';
import { PrismaCorreoDispatchRepository } from './prisma-correo-dispatch.repository';
import type { PrismaService } from '../prisma/prisma.service';

const env = { SMTP_HOST: 'smtp.example.invalid', SMTP_PORT: '587', SMTP_SECURE: 'false',
  SMTP_USER: 'USUARIO_SINTETICO', SMTP_PASS: 'CLAVE_SINTETICA', SMTP_FROM: 'qa@example.invalid',
  RF03_CORREO_ENABLED: 'true', RF21_CORREO_ENABLED: 'true' };
const mensaje = { para: 'recipient@example.invalid', asunto: 'Reset sintético', texto: 'Solo QA offline', html: '<p>Solo QA offline</p>' };
function config(variables: SmtpVariables) {
  const servicio = new ConfigService(variables);
  jest.spyOn(servicio, 'get').mockImplementation((key: string) => variables[key]);
  return servicio;
}

describe('Configuración única SMTP RF03/RF21 sin red', () => {
  it('factory Nest RF21 lee ConfigService inyectado, no una segunda fuente de entorno', async () => {
    const providers = Reflect.getMetadata('providers', CorreoModule) as { provide?: unknown; useFactory?: (db: PrismaService, c: ConfigService) => CorreoDispatcher }[];
    const factory = providers.find(p => p.provide === CorreoDispatcher)!.useFactory!;
    const c = config(env);
    const recuperar = jest.spyOn(PrismaCorreoDispatchRepository.prototype, 'recuperar').mockResolvedValue(undefined);
    const candidatos = jest.spyOn(PrismaCorreoDispatchRepository.prototype, 'candidatos').mockResolvedValue([]);
    try {
      await factory({} as PrismaService, c).ejecutar();
      expect(c.get).toHaveBeenCalledWith('SMTP_HOST');
      expect(c.get).toHaveBeenCalledWith('RF21_CORREO_ENABLED');
      expect(recuperar).toHaveBeenCalledTimes(1);
      expect(candidatos).toHaveBeenCalledTimes(1);
    } finally { recuperar.mockRestore(); candidatos.mockRestore(); }
  });
  it.each(['465', '587'])('ambos adaptadores usan idéntica configuración TLS %s; captura stream real sin credenciales', async port => {
    const variables = { ...env, SMTP_PORT: port, SMTP_SECURE: port === '465' ? 'true' : 'false' };
    const opciones: unknown[] = []; const capturas: string[] = [];
    const original = nodemailer.createTransport;
    const crear = (op: NonNullable<ReturnType<typeof smtpConfig>>) => {
      opciones.push(op);
      const stream = original({ streamTransport: true, buffer: true, newline: 'unix' });
      return { sendMail: async (mail: nodemailer.SendMailOptions) => {
        const resultado = await stream.sendMail(mail);
        capturas.push(resultado.message.toString());
        // streamTransport no confirma SMTP; aceptación simulada SOLO para ejercer contrato del adaptador.
        return { accepted: ['recipient@example.invalid'] };
      } };
    };
    const spy = jest.spyOn(nodemailer, 'createTransport').mockImplementation((op: unknown) => crear(op as NonNullable<ReturnType<typeof smtpConfig>>) as nodemailer.Transporter);
    try {
      expect(await new SmtpMailer(config(variables)).enviar(mensaje)).toBe(true);
      expect(await new Rf21Smtp(() => variables, crear).enviar(mensaje.para)).toEqual({ estado: 'ACEPTADO' });
      expect(opciones).toEqual([smtpConfig(variables), smtpConfig(variables)]);
      expect(opciones[0]).toMatchObject({ secure: port === '465', requireTLS: true, tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' } });
      expect(capturas).toHaveLength(2);
      expect(capturas[0]).toContain('Solo QA offline');
      expect(capturas[1]).toContain('Consulta SamProject');
      expect(capturas.join('')).not.toMatch(/USUARIO_SINTETICO|CLAVE_SINTETICA/);
    } finally { spy.mockRestore(); }
  });
  it.each([undefined, 'false', 'TRUE', '1', ' true'])('gates independientes OFF %s sin construir transporte', async flag => {
    const crear = jest.spyOn(nodemailer, 'createTransport');
    try {
      expect(await new SmtpMailer(config({ ...env, RF03_CORREO_ENABLED: flag })).enviar(mensaje)).toBe(false);
      expect(configuracionCorreo({ ...env, RF21_CORREO_ENABLED: flag })).toBeNull();
      expect(configuracionCorreo({ ...env, RF03_CORREO_ENABLED: flag })).not.toBeNull();
      expect(await new Rf21Smtp(() => ({ ...env, RF21_CORREO_ENABLED: flag })).enviar(mensaje.para)).toEqual({ estado: 'INCIERTO' });
      expect(crear).not.toHaveBeenCalled();
    } finally { crear.mockRestore(); }
  });
  it.each([
    { SMTP_HOST: '' }, { SMTP_PORT: '1025' }, { SMTP_PORT: '465' }, { SMTP_SECURE: 'true' },
    { SMTP_SECURE: 'FALSE' }, { SMTP_USER: '' }, { SMTP_PASS: '' }, { SMTP_FROM: 'bad\r\n@example.invalid' },
    { RF21_SMTP_HOST: 'other.example.invalid' }, { SMTP_CONFIG_SOURCE: 'unknown' },
  ])('config inválida falla cerrada en ambos sin I/O ni errores con valores: %j', async delta => {
    const crear = jest.spyOn(nodemailer, 'createTransport');
    try {
      const variables = { ...env, ...delta };
      expect(smtpConfig(variables)).toBeNull();
      expect(await new SmtpMailer(config(variables)).enviar(mensaje)).toBe(false);
      expect(await new Rf21Smtp(() => variables).enviar(mensaje.para)).toEqual({ estado: 'INCIERTO' });
      expect(crear).not.toHaveBeenCalled();
    } finally { crear.mockRestore(); }
  });
  it('legacy completo solo se acepta por selección explícita, nunca mezcla ni fallback', () => {
    const legacy = { RF21_SMTP_HOST: env.SMTP_HOST, RF21_SMTP_PORT: '2525', RF21_SMTP_TLS: 'STARTTLS',
      RF21_SMTP_USER: env.SMTP_USER, RF21_SMTP_PASS: env.SMTP_PASS, RF21_SMTP_FROM: env.SMTP_FROM };
    expect(smtpConfig(legacy)).toBeNull();
    expect(smtpConfig({ ...legacy, SMTP_CONFIG_SOURCE: 'RF21_LEGACY' })).toMatchObject({ port: 2525, secure: false, requireTLS: true });
    expect(smtpConfig({ ...legacy, SMTP_CONFIG_SOURCE: 'RF21_LEGACY', SMTP_HOST: env.SMTP_HOST })).toBeNull();
    expect(smtpConfig({ ...legacy, SMTP_CONFIG_SOURCE: 'RF21_LEGACY', RF21_SMTP_PASS: '' })).toBeNull();
  });
  it('constructor Nodemailer que lanza no filtra secretos ni cambia falso/INCIERTO', async () => {
    const crear = jest.spyOn(nodemailer, 'createTransport').mockImplementation(() => { throw new Error(env.SMTP_PASS); });
    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      expect(await new SmtpMailer(config(env)).enviar(mensaje)).toBe(false);
      expect(await new Rf21Smtp(() => env).enviar(mensaje.para)).toEqual({ estado: 'INCIERTO' });
      expect(log).toHaveBeenCalledWith('No se pudo confirmar el envío SMTP (SMTP_ERROR)');
      expect(JSON.stringify(log.mock.calls)).not.toContain(env.SMTP_PASS);
    } finally { crear.mockRestore(); log.mockRestore(); }
  });
});
