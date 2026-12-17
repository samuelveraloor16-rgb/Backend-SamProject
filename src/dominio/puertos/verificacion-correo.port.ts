export interface EstadoVerificacionCorreo {
  email: string;
  verificado: boolean;
  verificadoEn: Date | null;
}

export interface DestinoVerificacionCorreo { email: string; nombre: string }

export interface VerificacionCorreoRepository {
  estado(usuarioId: string): Promise<EstadoVerificacionCorreo | null>;
  reemplazarToken(usuarioId: string, tokenHash: string, ttlMinutos: number): Promise<DestinoVerificacionCorreo | null>;
  consumir(tokenHash: string): Promise<boolean>;
  cambiarCorreoYRevocar(usuarioId: string, email: string): Promise<void>;
}

export interface MensajeVerificacionCorreo { para: string; nombre: string; enlace: string; ttlMinutos: number }
export interface CorreoVerificacionSender { enviar(mensaje: MensajeVerificacionCorreo): Promise<boolean> }

export const VERIFICACION_CORREO_REPOSITORY = Symbol('VERIFICACION_CORREO_REPOSITORY');
export const CORREO_VERIFICACION_SENDER = Symbol('CORREO_VERIFICACION_SENDER');
export const VERIFICACION_CORREO_GATE = Symbol('VERIFICACION_CORREO_GATE');

export interface VerificacionCorreoGate {
  habilitada(): boolean;
}
