import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Mailer, CorreoMensaje } from '../../dominio/puertos/mailer.port';
import { smtpConfig, smtpVariablesFrom } from './smtp-config';

// Puerto existente RF03 (también usado por invitaciones legacy): OFF por defecto.
@Injectable()
export class SmtpMailer implements Mailer {
  private readonly logger = new Logger(SmtpMailer.name);
  constructor(private readonly config: ConfigService) {}

  async enviar(mensaje: CorreoMensaje): Promise<boolean> {
    try {
      if (this.config.get<string>('RF03_CORREO_ENABLED') !== 'true') return false;
      const opciones = smtpConfig(smtpVariablesFrom(k => this.config.get<string>(k)));
      if (!opciones) return false;
      await nodemailer.createTransport(opciones).sendMail({
        from: opciones.from,
        to: mensaje.para,
        subject: mensaje.asunto,
        html: mensaje.html,
        text: mensaje.texto,
      });
      return true;
    } catch (error) {
      // Respuestas SMTP pueden contener destinatarios, enlaces o credenciales.
      // Solo registrar una clase acotada; nunca message/response/stack/asunto.
      const codigo = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
      const clase = typeof codigo === 'string' && ['ECONNREFUSED', 'ETIMEDOUT', 'ECONNECTION', 'ESOCKET', 'EAUTH', 'EENVELOPE', 'EMESSAGE', 'EDNS', 'ETLS'].includes(codigo) ? codigo : 'SMTP_ERROR';
      this.logger.error(`No se pudo confirmar el envío SMTP (${clase})`);
      return false;
    }
  }
}
