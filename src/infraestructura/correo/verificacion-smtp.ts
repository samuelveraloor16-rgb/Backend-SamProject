import { Injectable, Logger, type Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer from 'nodemailer';
import { CORREO_VERIFICACION_SENDER, type CorreoVerificacionSender, type MensajeVerificacionCorreo } from '../../dominio/puertos/verificacion-correo.port';
import { smtpConfig, smtpVariablesFrom } from './smtp-config';

type Transporte = { sendMail: (mensaje: Record<string, string>) => Promise<unknown> };
const escapar = (valor: string) => valor.replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]!));

/** Gate exclusivo, OFF por defecto. Comparte solo configuración SMTP/TLS de Brevo. */
@Injectable()
export class VerificacionSmtp implements CorreoVerificacionSender {
  private readonly logger = new Logger(VerificacionSmtp.name);
  constructor(
    private readonly config: ConfigService,
    private readonly crear: (opciones: NonNullable<ReturnType<typeof smtpConfig>>) => Transporte =
      opciones => nodemailer.createTransport(opciones),
  ) {}

  async enviar(mensaje: MensajeVerificacionCorreo): Promise<boolean> {
    if (this.config.get<string>('VERIFICACION_CORREO_ENABLED') !== 'true') return false;
    const opciones = smtpConfig(smtpVariablesFrom(k => this.config.get<string>(k)));
    if (!opciones) return false;
    try {
      await this.crear(opciones).sendMail({
        from: opciones.from,
        to: mensaje.para,
        subject: 'SamProject - Verifica tu correo',
        html: `<p>Hola ${escapar(mensaje.nombre)}:</p><p>Abre este enlace para verificar tu correo (válido ${mensaje.ttlMinutos} minutos):</p><p><a href="${escapar(mensaje.enlace)}">Verificar correo</a></p><p>Si no lo solicitaste, ignora este mensaje.</p>`,
        text: `Verifica tu correo abriendo este enlace (válido ${mensaje.ttlMinutos} minutos): ${mensaje.enlace}`,
      });
      return true;
    } catch (error) {
      const codigo = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
      const permitidos = ['ECONNREFUSED', 'ETIMEDOUT', 'ECONNECTION', 'ESOCKET', 'EAUTH', 'EENVELOPE', 'EMESSAGE', 'EDNS', 'ETLS'];
      this.logger.error(`No se pudo confirmar el envío SMTP de verificación (${typeof codigo === 'string' && permitidos.includes(codigo) ? codigo : 'SMTP_ERROR'})`);
      return false;
    }
  }
}

export const VERIFICACION_SMTP_PROVIDER: Provider = {
  provide: CORREO_VERIFICACION_SENDER,
  useFactory: (config: ConfigService) => new VerificacionSmtp(config),
  inject: [ConfigService],
};
