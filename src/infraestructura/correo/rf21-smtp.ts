import nodemailer from 'nodemailer';
import type { CorreoEventosProvider, ResultadoCorreo } from '../../dominio/puertos/correo-eventos';
import { smtpConfig, type SmtpVariables } from './smtp-config';

type Variables = SmtpVariables;
export function configuracionCorreo(env: Variables) {
  if (env.RF21_CORREO_ENABLED !== 'true') return null;
  return smtpConfig(env);
}

/** Clasificación conservadora. Solo respuestas estructuradas de comandos anteriores
 * a DATA o fallo inequívoco de conexión pueden demostrar rechazo previo. */
export function clasificarErrorCorreo(error: unknown): ResultadoCorreo {
  if (!error || typeof error !== 'object') return { estado: 'INCIERTO' };
  const e = error as { code?: unknown; command?: unknown; responseCode?: unknown };
  if (e.command === 'CONN' && ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(String(e.code))) {
    return { estado: 'RECHAZADO_PREVIO', transitorio: true };
  }
  if (['AUTH', 'MAIL FROM', 'RCPT TO', 'EHLO', 'HELO', 'STARTTLS'].includes(String(e.command))
    && typeof e.responseCode === 'number' && Number.isInteger(e.responseCode)
    && e.responseCode >= 400 && e.responseCode <= 599) {
    return { estado: 'RECHAZADO_PREVIO', transitorio: e.responseCode < 500 };
  }
  return { estado: 'INCIERTO' };
}

type Transporte = { sendMail: (mail: { from: string; to: string; subject: string; text: string }) => Promise<{ accepted?: unknown[] }> };
export type CorreoCapturado = { destino: string; capturadoEn: Date };

/** Transporte exclusivo para pruebas: captura en memoria, no lee credenciales ni
 * crea sockets. Se inyecta como provider del dispatcher, nunca en el módulo Nest. */
export class TransporteCorreoPrueba implements CorreoEventosProvider {
  readonly capturas: CorreoCapturado[] = [];
  constructor(private readonly reloj: () => Date = () => new Date()) {}
  habilitado(): boolean { return true; }
  enviar(destino: string): Promise<ResultadoCorreo> {
    this.capturas.push({ destino, capturadoEn: this.reloj() });
    return Promise.resolve({ estado: 'ACEPTADO' });
  }
}

export class Rf21Smtp implements CorreoEventosProvider {
  constructor(private readonly variables: () => Variables = () => process.env,
    private readonly crear: (opciones: NonNullable<ReturnType<typeof configuracionCorreo>>) => Transporte = opciones => nodemailer.createTransport(opciones)) {}
  habilitado(): boolean { return configuracionCorreo(this.variables()) !== null; }
  async enviar(destino: string): Promise<ResultadoCorreo> {
    const config = configuracionCorreo(this.variables());
    // Si cambia configuración entre preparar y enviar no hubo I/O. No se
    // presenta como rechazo SMTP ni se reintenta automáticamente esa fase.
    if (!config || !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(destino)) return { estado: 'INCIERTO' };
    try {
      const respuesta = await this.crear(config).sendMail({ from: config.from, to: destino,
        subject: 'Notificación de SamProject', text: 'Tienes un aviso. Consulta SamProject para ver los detalles.' });
      return respuesta.accepted?.length === 1 ? { estado: 'ACEPTADO' } : { estado: 'INCIERTO' };
    } catch (error) { return clasificarErrorCorreo(error); }
  }
}
